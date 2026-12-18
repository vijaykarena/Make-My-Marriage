import { z } from "zod";

function brevoConfig() {
  const { APP_BASE_URL, BREVO_API_KEY, BREVO_SENDER_EMAIL, EMAIL_ENABLED } =
    process.env;
  if (
    EMAIL_ENABLED !== "true" ||
    !BREVO_API_KEY?.trim() ||
    !z.email().safeParse(BREVO_SENDER_EMAIL).success ||
    !APP_BASE_URL ||
    !URL.canParse(APP_BASE_URL)
  )
    return null;
  const url = new URL(APP_BASE_URL);
  const development =
    process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(development && url.protocol === "http:"))
    return null;
  return { key: BREVO_API_KEY, sender: BREVO_SENDER_EMAIL };
}

export function mailEnabled() {
  return Boolean(brevoConfig());
}

type Message = { email: string; subject: string; textContent: string };

export class BrevoRejection extends Error {}

export async function sendTransactionalEmail({
  email,
  subject,
  textContent,
}: Message) {
  const config = brevoConfig();
  if (!config) throw Error("Brevo is not configured");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-key": config.key },
    body: JSON.stringify({
      sender: { name: "Make My Marriage", email: config.sender },
      to: [{ email }],
      subject,
      textContent,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    if (response.status >= 500 || response.status === 408)
      throw Error("Brevo did not confirm acceptance");
    throw new BrevoRejection("Brevo rejected the email");
  }
  const receipt = await response.json();
  if (!receipt.messageId) throw Error("Brevo did not confirm acceptance");
}

export const sendAccountEmail = sendTransactionalEmail;
