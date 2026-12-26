import { currentUser } from "@/modules/auth/session";
import { WeddingError } from "./service";

type Actor = NonNullable<Awaited<ReturnType<typeof currentUser>>>;
export function checkId(value?: string) {
  if (!value || !/^[a-f0-9]{24}$/.test(value))
    throw new WeddingError(400, "INVALID_ID");
  return value;
}
export class WeddingAccepted {
  constructor(readonly resourceId: string) {}
}
export class WeddingPage {
  constructor(
    readonly data: unknown[],
    readonly page: {
      limit: number;
      nextCursor: string | null;
      hasMore: boolean;
    },
  ) {}
}
export async function weddingRequest(
  run: (actor: Actor) => Promise<unknown>,
  status = 200,
) {
  return privateRequest(async () => {
    const user = await currentUser();
    if (!user) throw new WeddingError(401, "UNAUTHENTICATED");
    return run(user);
  }, status);
}

export async function privateRequest(
  run: () => Promise<unknown>,
  status = 200,
) {
  const requestId = crypto.randomUUID();
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Request-Id": requestId,
  };
  try {
    const data = await run();
    if (data instanceof Response) {
      data.headers.set("X-Request-Id", requestId);
      return data;
    }
    if (data instanceof WeddingAccepted)
      return Response.json(
        {
          data: { state: "DELETING", resourceId: data.resourceId },
          meta: { requestId },
        },
        { status: 202, headers },
      );
    if (status === 204) return new Response(null, { status, headers });
    if (data instanceof WeddingPage)
      return Response.json(
        { data: data.data, meta: { requestId, page: data.page } },
        { headers },
      );
    return Response.json({ data, meta: { requestId } }, { status, headers });
  } catch (error) {
    const failure =
      error instanceof WeddingError
        ? error
        : new WeddingError(503, "UNAVAILABLE");
    if (failure.status === 503)
      console.error(
        "Wedding request failed",
        requestId,
        error instanceof Error ? error.name : "Unknown",
      );
    return Response.json(
      { error: { code: failure.message, requestId, details: failure.details } },
      { status: failure.status, headers },
    );
  }
}

export function checkOrigin(req: Request) {
  if (
    !process.env.APP_BASE_URL ||
    req.headers.get("origin") !== new URL(process.env.APP_BASE_URL).origin
  )
    throw new WeddingError(403, "FORBIDDEN");
  if (new URL(req.url).search) throw new WeddingError(422, "INVALID_INPUT");
}

export async function readInput(
  req: Request,
  requireKey = true,
  maxBytes = 8192,
) {
  checkOrigin(req);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new WeddingError(415, "UNSUPPORTED_MEDIA_TYPE");
  const key = req.headers.get("idempotency-key") ?? "";
  if (requireKey && !/^\S{16,128}$/.test(key))
    throw new WeddingError(422, "INVALID_KEY");
  const bytes = await readBytes(req, maxBytes);
  try {
    return { key, body: JSON.parse(bytes.toString()) as unknown };
  } catch {
    throw new WeddingError(400, "INVALID_JSON");
  }
}

export async function readBytes(req: Request, maxBytes: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new WeddingError(400, "INVALID_JSON");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new WeddingError(413, "TOO_LARGE");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
