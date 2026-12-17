import { weddingRequest, readInput } from "@/modules/wedding/http";
import { weddingInput } from "@/modules/wedding/schema";
import { createWedding, WeddingError } from "@/modules/wedding/service";
import { limited } from "@/modules/auth/db";

export function POST(req: Request) {
  return weddingRequest(async (user) => {
    const { key, body } = await readInput(req);
    // The session is authoritative. This header only detects a form from an older account.
    if (req.headers.get("X-Expected-Account-Id") !== user.id)
      throw new WeddingError(409, "ACCOUNT_CHANGED");
    const parsed = weddingInput.safeParse(body);
    if (!parsed.success) throw new WeddingError(422, "INVALID_INPUT");
    if (await limited("create-wedding", user.id, 30))
      throw new WeddingError(429, "RATE_LIMITED");
    return createWedding(user, parsed.data, key);
  }, 201);
}
