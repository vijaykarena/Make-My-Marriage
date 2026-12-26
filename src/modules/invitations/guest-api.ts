import { cookies } from "next/headers";
import { connect, limited } from "../auth/db";
import { clientAddress } from "../auth/client-address";
import { privateRequest, readInput } from "../wedding/http";
import { WeddingError } from "../wedding/service";
import { hash, reference, guestCookie, readCookie } from "./links";
import { parse, exchange, submit, empty } from "./schema";
import { guestView, readGuest, submitGuest } from "./service";

async function context(req: Request) {
  const ref = req.headers.get("X-Guest-Reference") ?? "";
  if (!/^[a-f0-9]{24}$/.test(ref))
    throw new WeddingError(410, "INVITATION_UNAVAILABLE");
  const store = await cookies();
  const name = "mmm-guest-" + ref;
  return {
    store,
    name,
    tokenHash: readCookie(store.get(name)?.value ?? "", ref),
  };
}
export function exchangeToken(req: Request) {
  return privateRequest(async () => {
    const { body } = await readInput(req, false);
    const tokenHash = hash(parse(exchange, body).token);
    const address = clientAddress(req.headers);
    if (!address) throw new WeddingError(503, "UNAVAILABLE");
    await connect();
    if (await limited("guest-exchange", address, 120))
      throw new WeddingError(429, "RATE_LIMITED");
    const { pair, wedding } = await readGuest(tokenHash);
    const data = await guestView(pair, wedding);
    const cookie = guestCookie(tokenHash, wedding.expiresAt);
    const store = await cookies();
    store.set(cookie.name, cookie.value, cookie.options);
    return { ...data, reference: reference(tokenHash) };
  });
}
export function invitation(req: Request) {
  return privateRequest(async () => {
    const { tokenHash } = await context(req);
    const { pair, wedding } = await readGuest(tokenHash);
    return guestView(pair, wedding);
  });
}
export function rsvp(req: Request) {
  return privateRequest(async () => {
    const { body } = await readInput(req);
    const { tokenHash } = await context(req);
    return submitGuest(tokenHash, parse(submit, body));
  });
}
export function logout(req: Request) {
  return privateRequest(async () => {
    parse(empty, (await readInput(req, false)).body);
    const { store, name } = await context(req);
    store.set(name, "", { path: "/api/v1/guest", maxAge: 0 });
  }, 204);
}
