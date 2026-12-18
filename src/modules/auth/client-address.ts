import { isIP, SocketAddress } from "node:net";

export function clientAddress(headers: Headers) {
  const header =
    process.env.VERCEL === "1"
      ? "x-vercel-forwarded-for"
      : process.env.TRUSTED_CLIENT_IP_HEADER?.trim();
  if (!header)
    return process.env.NODE_ENV === "development" ||
      process.env.NODE_ENV === "test"
      ? "local"
      : null;
  if (!/^[a-z0-9-]+$/i.test(header)) return null;

  // A trusted ingress supplies a single bare IP address and replaces any input.
  const address = headers.get(header)?.trim();
  if (!address || address.includes("%")) return null;
  const family = isIP(address);
  if (family === 4) return address;
  if (family === 6)
    return new SocketAddress({ address, family: "ipv6" }).address;
  return null;
}
