import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { WeddingError } from "../wedding/service";

export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function config() {
  const key = Buffer.from(
    process.env.INVITATION_ENCRYPTION_KEY ?? "",
    "base64",
  );
  const version = process.env.INVITATION_KEY_VERSION;
  if (key.length !== 32 || !version || !/^[\w-]{1,32}$/.test(version))
    throw new WeddingError(503, "INVITATION_KEY_REQUIRED");
  return { key, version };
}
export function issueToken(id: string) {
  const { key, version } = config();
  const token = randomBytes(32).toString("base64url");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([cipher.update(token), cipher.final()]);
  return {
    tokenHash: hash(token),
    tokenCiphertext: [
      version,
      iv.toString("base64url"),
      data.toString("base64url"),
      cipher.getAuthTag().toString("base64url"),
    ].join("."),
  };
}
export function link(id: string, envelope: string) {
  const { key, version } = config();
  const [v, iv, data, tag] = envelope.split(".");
  if (v !== version) throw new WeddingError(503, "INVITATION_KEY_REQUIRED");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url"),
  );
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(Buffer.from(tag, "base64url"));
  const token = Buffer.concat([
    cipher.update(Buffer.from(data, "base64url")),
    cipher.final(),
  ]).toString();
  const url = new URL("/guest-invitation", process.env.APP_BASE_URL);
  url.hash = "token=" + token;
  return url.toString();
}
export function reference(tokenHash: string) {
  return tokenHash.slice(0, 24);
}
function sign(value: string) {
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update("guest:" + value)
    .digest("hex");
}
export function guestCookie(tokenHash: string, expiry: Date) {
  const expires = new Date(Math.min(expiry.getTime(), Date.now() + 86400000));
  const value = tokenHash + "." + expires.getTime();
  return {
    name: "mmm-guest-" + reference(tokenHash),
    value: value + "." + sign(value),
    options: {
      expires,
      path: "/api/v1/guest",
      httpOnly: true,
      sameSite: "strict" as const,
      secure: new URL(process.env.APP_BASE_URL!).protocol === "https:",
    },
  };
}
export function readCookie(value: string, ref: string) {
  const [tokenHash, expires, mac] = value.split(".");
  if (
    value.split(".").length !== 3 ||
    !/^[a-f0-9]{64}$/.test(tokenHash) ||
    reference(tokenHash) !== ref ||
    !/^\d{13}$/.test(expires) ||
    Number(expires) <= Date.now() ||
    !/^[a-f0-9]{64}$/.test(mac) ||
    !timingSafeEqual(
      Buffer.from(mac),
      Buffer.from(sign(tokenHash + "." + expires)),
    )
  )
    throw new WeddingError(410, "INVITATION_UNAVAILABLE");
  return tokenHash;
}
