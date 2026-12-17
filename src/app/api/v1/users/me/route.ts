import { weddingRequest } from "@/modules/wedding/http";
import { findWorkspace, WeddingError } from "@/modules/wedding/service";
import { User } from "@/modules/auth/db";
export function GET(req: Request) {
  return weddingRequest(async (user) => {
    if (new URL(req.url).search) throw new WeddingError(422, "INVALID_INPUT");
    const profile = await User.findById(user.id)
      .select("name email verifiedAt createdAt updatedAt -_id")
      .lean();
    const workspace = await findWorkspace(user.id).catch((error: unknown) => {
      if (error instanceof WeddingError && error.status === 410) return null;
      throw error;
    });
    return {
      ...profile,
      id: user.id,
      membership: workspace
        ? { weddingId: String(workspace.wedding._id), role: workspace.role }
        : null,
    };
  });
}
