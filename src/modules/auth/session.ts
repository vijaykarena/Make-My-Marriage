import {
  getServerSession,
  type DefaultSession,
  type NextAuthOptions,
} from "next-auth";
import Credentials from "next-auth/providers/credentials";
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { connect, User, limited } from "./db";
import { clientAddress } from "./client-address";
import { login } from "./schema";

declare module "next-auth" {
  interface Session {
    user: NonNullable<DefaultSession["user"]> & { id: string };
  }
}

export function hash(password: string) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}
let dummy: Promise<string> | undefined;
const lifetime = 7 * 86400;
export const options: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: lifetime },
  pages: { signIn: "/sign-in" },
  providers: [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(values, req) {
        const parsed = login.safeParse(values);
        if (!parsed.success) return null;
        const address = clientAddress(new Headers(req.headers));
        if (!address) return null;
        await connect();
        const emailNormalized = parsed.data.email.toLowerCase();
        if (
          (await limited("signin-ip", address, 60)) ||
          (await limited("signin", emailNormalized, 10))
        )
          return null;
        const user = await User.findOne({ emailNormalized }).select(
          "+passwordHash",
        );
        dummy ??= hash(randomBytes(32).toString("hex"));
        const valid = await argon2.verify(
          user?.passwordHash ?? (await dummy),
          parsed.data.password,
        );
        if (!valid || !user?.verifiedAt || user.status !== "ACTIVE")
          return null;
        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          version: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    session({ session, token }) {
      session.user.id = token.sub!;
      return session;
    },
    async jwt({ token, user }) {
      if (user) {
        token.version = (user as typeof user & { version: number }).version;
        token.deadline = Date.now() + lifetime * 1000;
      }
      if (
        !token.sub ||
        typeof token.deadline !== "number" ||
        token.deadline <= Date.now() ||
        typeof token.version !== "number"
      )
        throw Error("Expired session");
      await connect();
      const current = await User.findOne({
        _id: token.sub,
        status: "ACTIVE",
        verifiedAt: { $ne: null },
        sessionVersion: token.version,
      })
        .select("name email")
        .lean();
      if (!current) throw Error("Expired session");
      token.name = current.name;
      token.email = current.email;
      return token;
    },
  },
};
export async function currentUser() {
  // Keep the write guard server-side. The public session endpoint does not receive it.
  const session = await getServerSession({
    ...options,
    callbacks: {
      ...options.callbacks,
      session({ session, token }) {
        return {
          ...session,
          user: {
            ...session.user,
            id: token.sub!,
            version: token.version as number,
          },
        };
      },
    },
  });
  return session?.user;
}
