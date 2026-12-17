import { weddingRequest } from "@/modules/wedding/http";
import {
  findWorkspace,
  publicWedding,
  WeddingError,
} from "@/modules/wedding/service";
export function GET(
  req: Request,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  return weddingRequest(async (user) => {
    const { weddingId } = await params;
    if (!/^[0-9a-f]{24}$/i.test(weddingId) || new URL(req.url).search)
      throw new WeddingError(422, "INVALID_INPUT");
    const workspace = await findWorkspace(user.id, weddingId);
    if (!workspace) throw new WeddingError(404, "NOT_FOUND");
    return publicWedding(workspace);
  });
}
