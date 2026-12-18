import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clientAddress } from "@/modules/auth/client-address";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "");
});
afterEach(() => vi.unstubAllEnvs());

test("self-hosting uses separate addresses from the configured ingress header", () => {
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "X-Real-IP");
  expect(
    clientAddress(
      new Headers({
        "X-Real-IP": "192.0.2.10",
        "X-Forwarded-For": "203.0.113.5",
      }),
    ),
  ).toBe("192.0.2.10");
  expect(clientAddress(new Headers({ "X-Real-IP": "192.0.2.11" }))).toBe(
    "192.0.2.11",
  );
  expect(
    clientAddress(
      new Headers({ "X-Real-IP": "2001:0db8:0000:0000:0000:0000:0000:0001" }),
    ),
  ).toBe("2001:db8::1");
});

test("production rejects unconfigured sources, missing headers and address chains", () => {
  expect(
    clientAddress(new Headers({ "x-forwarded-for": "192.0.2.10" })),
  ).toBeNull();
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "X-Real-IP");
  expect(clientAddress(new Headers())).toBeNull();
  for (const address of ["bad", "192.0.2.10, 192.0.2.11", "192.0.2.10:8080"])
    expect(clientAddress(new Headers({ "X-Real-IP": address }))).toBeNull();
});

test("Vercel uses its managed header and local development allows a shared bucket", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "x-real-ip");
  expect(
    clientAddress(
      new Headers({
        "x-vercel-forwarded-for": "192.0.2.12",
        "x-real-ip": "192.0.2.13",
      }),
    ),
  ).toBe("192.0.2.12");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("TRUSTED_CLIENT_IP_HEADER", "");
  vi.stubEnv("NODE_ENV", "development");
  expect(clientAddress(new Headers())).toBe("local");
});
