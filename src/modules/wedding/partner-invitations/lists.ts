import { createHmac } from "node:crypto";
import { z } from "zod";
import { Membership } from "@/models/membership";
import { Task } from "@/models/task";
import { WorkspaceInvitation } from "@/models/workspace-invitation";
import { User } from "@/modules/auth/db";
import { WeddingPage, weddingRequest } from "../http";
import { WeddingError } from "../service";
import { requireMember, summary } from "./service";
import { checkId } from "../http";

const paging = {
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z.string().optional(),
};
const invitations = z.strictObject({
  ...paging,
  state: z.enum(["PENDING", "EXPIRED", "ACCEPTED", "REVOKED"]).optional(),
});
const members = z.strictObject({
  ...paging,
  role: z.enum(["ADMIN", "MANAGER"]).optional(),
});

function parameters(req: Request) {
  const params = new URL(req.url).searchParams;
  if (new Set(params.keys()).size !== params.size)
    throw new WeddingError(422, "INVALID_INPUT");
  return Object.fromEntries(params);
}

// Sort by immutable ObjectId descending and bind the cursor to this list.
function paginate(scope: string, limit: number, cursor?: string) {
  function sign(id: string) {
    return (
      id +
      "." +
      createHmac("sha256", process.env.AUTH_SECRET!)
        .update(scope + ":" + id)
        .digest("base64url")
    );
  }
  const last = cursor?.slice(0, 24);
  if (
    cursor !== undefined &&
    (!last || !/^[a-f0-9]{24}$/.test(last) || sign(last) !== cursor)
  )
    throw new WeddingError(400, "INVALID_CURSOR");
  return {
    filter: last ? { _id: { $lt: last } } : {},
    page<T extends { id: string }>(rows: T[]) {
      const hasMore = rows.length > limit;
      return new WeddingPage(rows.slice(0, limit), {
        limit,
        hasMore,
        nextCursor: hasMore ? sign(rows[limit - 1].id) : null,
      });
    },
  };
}

type Context = { params: Promise<{ weddingId: string }> };

export function listInvitations(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = checkId((await context.params).weddingId);
    if ((await requireMember(actor, weddingId)) !== "ADMIN")
      throw new WeddingError(403, "FORBIDDEN");
    const parsed = invitations.safeParse(parameters(req));
    if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
    const { limit, cursor, state } = parsed.data;
    const { filter, page } = paginate(
      "partners:" + weddingId + ":" + state,
      limit,
      cursor,
    );
    const now = new Date();
    const states = {
      PENDING: { revokedAt: null, consumedAt: null, expiresAt: { $gt: now } },
      EXPIRED: { revokedAt: null, consumedAt: null, expiresAt: { $lte: now } },
      REVOKED: { revokedAt: { $ne: null } },
      ACCEPTED: { consumedAt: { $ne: null } },
    };
    const rows = await WorkspaceInvitation.find({
      weddingId,
      purpose: "PARTNER",
      ...filter,
      ...(state ? states[state] : {}),
    })
      .sort({ _id: -1 })
      .limit(limit + 1);
    return page(rows.map(summary));
  });
}

export function listMembers(req: Request, context: Context) {
  return weddingRequest(async (actor) => {
    const weddingId = checkId((await context.params).weddingId);
    await requireMember(actor, weddingId);
    const parsed = members.safeParse(parameters(req));
    if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
    const { limit, cursor, role } = parsed.data;
    const { filter, page } = paginate(
      "members:" + weddingId + ":" + role,
      limit,
      cursor,
    );
    const rows = await Membership.find({
      weddingId,
      ...filter,
      ...(role ? { role } : {}),
    })
      .sort({ _id: -1 })
      .limit(limit + 1);
    const users = await User.find({
      _id: { $in: rows.map((row) => row.userId) },
    }).select("name email");
    const people = new Map(users.map((user) => [String(user._id), user]));
    const claims = await Task.find({
      weddingId,
      claimedBy: { $in: rows.map((row) => row.userId) },
    })
      .select("status claimedBy")
      .lean();
    const counts = new Map<string, { inProgress: number; completed: number }>();
    for (const task of claims) {
      const id = String(task.claimedBy);
      const count = counts.get(id) ?? { inProgress: 0, completed: 0 };
      if (task.status === "IN_PROGRESS") count.inProgress++;
      if (task.status === "COMPLETED") count.completed++;
      counts.set(id, count);
    }
    return page(
      rows.map((row) => {
        const userId = String(row.userId);
        const user = people.get(userId);
        if (!user) throw new WeddingError(503, "UNAVAILABLE");
        return {
          id: String(row._id),
          userId,
          name: user.name,
          email: user.email,
          role: row.role,
          joinedAt: row.joinedAt,
          taskCounts: counts.get(userId) ?? { inProgress: 0, completed: 0 },
        };
      }),
    );
  });
}
