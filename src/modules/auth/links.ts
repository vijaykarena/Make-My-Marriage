import { createHash, randomBytes } from "node:crypto";
import { sendAccountEmail } from "@/integrations/brevo";
import mongoose from "mongoose";
import { Mail, Token, User } from "./db";
import { hash } from "./session";
import type { Action, Input } from "./schema";
import { invitationHref } from "@/modules/wedding/partner-invitations/navigation";

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export async function enqueue(
  action: Action,
  input: Extract<Input, { email: string }>,
  invitationReference?: string,
) {
  const emailNormalized = input.email.toLowerCase();
  const reset = action === "forgot-password";
  try {
    return await mongoose.connection.transaction(async (session) => {
      let user = await User.findOne({ emailNormalized }).session(session);
      // A repeat registration can request verification, but never edit the profile.
      if (!user && "name" in input) {
        user = await new User({
          emailNormalized,
          email: input.email,
          name: input.name,
        }).save({ session });
      }
      if (
        !user ||
        user.status !== "ACTIVE" ||
        Boolean(user.verifiedAt) !== reset
      )
        return;
      user.writeFence++;
      await user.save({ session });
      const purpose = reset ? "RESET_PASSWORD" : "VERIFY_EMAIL";
      await Mail.updateMany(
        { userId: user._id, purpose, state: "pending" },
        { state: "obsolete" },
        { session },
      );
      const job = await new Mail({
        userId: user._id,
        purpose,
        version: user.sessionVersion,
        invitationReference,
        expiresAt: new Date(Date.now() + 10 * 60000),
      }).save({ session });
      return job.id as string;
    });
  } catch (e) {
    if (e instanceof mongoose.mongo.MongoServerError && e.code === 11000)
      return;
    throw e;
  }
}

export async function dispatch(id: string) {
  const secret = randomBytes(32).toString("base64url");
  const message = await mongoose.connection.transaction(async (session) => {
    const job = await Mail.findOneAndUpdate(
      { _id: id, state: "pending", expiresAt: { $gt: new Date() } },
      { state: "sending" },
      { session },
    );
    if (!job) return;
    const reset = job.purpose === "RESET_PASSWORD";
    const user = await User.findOneAndUpdate(
      {
        _id: job.userId,
        status: "ACTIVE",
        sessionVersion: job.version,
        verifiedAt: reset ? { $ne: null } : null,
      },
      { $inc: { writeFence: 1 } },
      { session },
    );
    if (!user) {
      await Mail.updateOne({ _id: id }, { state: "obsolete" }, { session });
      return;
    }
    // A resend must leave earlier links usable, even if delivery fails or arrives late.
    await new Token({
      userId: user._id,
      purpose: job.purpose,
      tokenHash: digest(secret),
      targetEmail: user.emailNormalized,
      sessionVersionAtIssue: user.sessionVersion,
      expiresAt: new Date(Date.now() + (reset ? 30 : 1440) * 60000),
    }).save({ session });
    const url = new URL(
      reset
        ? "/reset-password"
        : invitationHref("/verify-email", job.invitationReference),
      process.env.APP_BASE_URL,
    );
    url.hash = "token=" + secret;
    const subject = reset ? "Reset your password" : "Verify your email";
    return {
      email: user.email,
      subject: subject + " | Make My Marriage",
      textContent:
        (reset ? subject : "Verify your email and set your password") +
        " using this link within " +
        (reset ? "30 minutes" : "24 hours") +
        ":\n\n" +
        url.href +
        "\n\nIf you did not request this, ignore this message.",
    };
  });
  if (!message) return;
  try {
    await sendAccountEmail(message);
    await Mail.updateOne({ _id: id }, { state: "accepted" });
  } catch {
    await Mail.updateOne({ _id: id }, { state: "unknown" });
    console.error("Account email delivery unconfirmed");
  }
}
export async function consume(input: Extract<Input, { token: string }>) {
  const reset = "newPassword" in input;
  const filter = {
    tokenHash: digest(input.token),
    purpose: reset ? "RESET_PASSWORD" : "VERIFY_EMAIL",
    consumedAt: null,
    revokedAt: null,
  } as const;
  if (!(await Token.exists({ ...filter, expiresAt: { $gt: new Date() } })))
    return false;
  const passwordHash = await hash(reset ? input.newPassword : input.password);
  return mongoose.connection.transaction(async (session) => {
    const now = new Date();
    const token = await Token.findOneAndUpdate(
      { ...filter, expiresAt: { $gt: now } },
      { consumedAt: now },
      { session },
    );
    if (!token) return false;
    const result = await User.updateOne(
      {
        _id: token.userId,
        status: "ACTIVE",
        emailNormalized: token.targetEmail,
        verifiedAt: reset ? { $ne: null } : null,
        sessionVersion: token.sessionVersionAtIssue,
      },
      {
        // Always replace any password left on a legacy pending account.
        $set: {
          passwordHash,
          passwordChangedAt: now,
          ...(reset ? {} : { verifiedAt: now }),
        },
        $inc: { sessionVersion: 1 },
      },
      { session },
    );
    if (result.modifiedCount !== 1) return false;

    // The claim, account update and sibling revocation commit together.
    await Token.updateMany(
      {
        userId: token.userId,
        purpose: filter.purpose,
        sessionVersionAtIssue: token.sessionVersionAtIssue,
        consumedAt: null,
        revokedAt: null,
      },
      { revokedAt: now },
      { session },
    );
    return true;
  });
}
