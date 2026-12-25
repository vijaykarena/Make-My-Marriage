import type { ClientSession } from "mongoose";
import { connect } from "@/lib/db";
import { User } from "@/modules/auth/db";
import { Wedding } from "@/models/wedding";
import { Membership } from "@/models/membership";
import { findWorkspace, WeddingError } from "./service";
export type Actor = { id: string; version: number };
function sessionFilter(actor: Actor) {
  return {
    _id: actor.id,
    status: "ACTIVE",
    verifiedAt: { $ne: null },
    sessionVersion: actor.version,
  } as const;
}

export async function verifiedUser(actor: Actor, session: ClientSession) {
  const user = await User.findOneAndUpdate(
    sessionFilter(actor),
    { $inc: { writeFence: 1 } },
    { session, timestamps: false },
  );
  if (!user) throw new WeddingError(401, "UNAUTHENTICATED");
  return user;
}

// Every workspace mutation writes the same wedding, so competing requests
// recheck their conditions after the winning transaction commits.
export async function lockWedding(weddingId: string, session: ClientSession) {
  const wedding = await Wedding.findOneAndUpdate(
    { _id: weddingId, status: "ACTIVE", expiresAt: { $gt: new Date() } },
    { $inc: { writeFence: 1 } },
    { session, timestamps: false },
  );
  if (!wedding) throw new WeddingError(410, "WORKSPACE_UNAVAILABLE");
  return wedding;
}
export async function lockMember(
  actor: Actor,
  weddingId: string,
  session: ClientSession,
) {
  const user = await verifiedUser(actor, session);
  const member = await Membership.findOne({
    weddingId,
    userId: user._id,
  }).session(session);
  if (!member) throw new WeddingError(404, "NOT_FOUND");
  const wedding = await lockWedding(weddingId, session);
  return { user, member, wedding };
}
export async function requireMember(actor: Actor, weddingId: string) {
  await connect();
  if (!(await User.exists(sessionFilter(actor))))
    throw new WeddingError(401, "UNAUTHENTICATED");
  const workspace = await findWorkspace(actor.id, weddingId);
  if (!workspace) throw new WeddingError(404, "NOT_FOUND");
  return workspace.role;
}
