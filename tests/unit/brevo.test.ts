import { afterEach, expect, test, vi } from "vitest";
import { mailEnabled, sendAccountEmail } from "@/integrations/brevo";
const message = {
  email: "recipient@example.org",
  subject: "Verify",
  textContent: "Verification link",
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function configure() {
  vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
  vi.stubEnv("EMAIL_ENABLED", "true");
  vi.stubEnv("BREVO_API_KEY", "test-only");
  vi.stubEnv("BREVO_SENDER_EMAIL", "sender@example.org");
}
test("missing credentials block dispatch", async () => {
  configure();
  vi.stubEnv("BREVO_API_KEY", "");
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  expect(mailEnabled()).toBe(false);
  await expect(sendAccountEmail(message)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
test("Brevo gets the configured sender and the registering address", async () => {
  configure();
  const send = vi
    .fn()
    .mockResolvedValue(
      Response.json({ messageId: "test-id" }, { status: 201 }),
    );
  vi.stubGlobal("fetch", send);
  await sendAccountEmail(message);
  const [url, options] = send.mock.calls[0];
  expect(url).toBe("https://api.brevo.com/v3/smtp/email");
  expect(options.headers["api-key"]).toBe("test-only");
  expect(JSON.parse(options.body)).toMatchObject({
    sender: { email: "sender@example.org" },
    to: [{ email: message.email }],
    textContent: message.textContent,
  });
});
test("a provider rejection is not a successful dispatch", async () => {
  configure();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
  );
  await expect(sendAccountEmail(message)).rejects.toThrow("rejected");
});
