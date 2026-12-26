import { access, readFile, writeFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const mailbox = process.env.WEDDING_TEST_MAILBOX;
const email = "new-partner@example.test";
test.skip(
  !mailbox || !process.env.WEDDING_TEST_URL,
  "Run the isolated email browser suite",
);

async function waitForLink(path: string, index = 0) {
  let link = "";
  await expect
    .poll(
      async () => {
        const contents = await readFile(mailbox!, "utf8").catch(() => "");
        const messages = contents
          .trim()
          .split("\n")
          .filter(Boolean)
          .map(
            (line) =>
              JSON.parse(line) as {
                to: { email: string }[];
                textContent: string;
              },
          );
        const links = messages
          .filter((message) => message.to.some((to) => to.email === email))
          .flatMap((message) => message.textContent.split(/\s+/))
          .filter((value) => {
            if (!value.startsWith(process.env.WEDDING_TEST_URL + path))
              return false;
            const url = new URL(value);
            return url.pathname === path && url.hash.startsWith("#token=");
          });
        link = links[index] ?? "";
        return Boolean(link);
      },
      { timeout: 60000 },
    )
    .toBe(true);
  return link;
}

test("the first guest email exposes link controls after the dialog closes", async ({
  page,
}) => {
  test.setTimeout(360000);
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill("priya@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.WEDDING_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Dev and Priya’s wedding" }),
  ).toBeVisible({ timeout: 120000 });
  const { data: me } = await (
    await page.request.get("/api/v1/users/me")
  ).json();
  const url = "/api/v1/weddings/" + me.membership.weddingId;
  const post = (path: string, data: object) =>
    page.request.post(url + path, {
      headers: {
        origin: process.env.WEDDING_TEST_URL!,
        "X-Expected-Account-Id": me.id,
        "Idempotency-Key": crypto.randomUUID(),
      },
      data,
    });
  const event = await post("/events", {
    name: "Reception",
    type: "RECEPTION",
    localDate: "2099-02-14",
    startAt: "2099-02-14T19:00:00+05:30",
    venueName: "Garden",
    address: "Surat",
    expectedLifecycleVersion: 0,
  });
  expect(event.status()).toBe(201);
  const guest = await post("/guests", {
    name: "Anaya",
    kind: "INDIVIDUAL",
    email: "anaya@example.test",
    invitedCount: 1,
    eventIds: [(await event.json()).data.id],
  });
  expect(guest.status()).toBe(201);
  await page.goto("/dashboard?section=invitations");
  const entry = page.getByRole("button", { name: /Anaya/ });
  const dialog = page.getByRole("dialog");
  await entry.click();
  await dialog.getByRole("button", { name: "Send email" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entry).toContainText(/Email (queued|sending|accepted)/);
  await entry.click();
  await expect(
    dialog.getByRole("button", { name: "Replace link" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Revoke link" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Resend email" }),
  ).toBeVisible();
});

test("invites by email, verifies a new account, and joins the same dashboard", async ({
  page,
  browser,
  extraHTTPHeaders,
}) => {
  test.setTimeout(360000);
  await page.clock.install();
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill("riya@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.WEDDING_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/welcome");
  const owner = (await (await page.request.get("/api/v1/users/me")).json())
    .data;
  const wedding = await page.request.post("/api/v1/weddings", {
    headers: {
      origin: process.env.WEDDING_TEST_URL!,
      "Idempotency-Key": crypto.randomUUID(),
      "X-Expected-Account-Id": owner.id,
    },
    data: {
      partner: "bride",
      bride: { name: "Riya" },
      groom: { name: "Dev" },
      title: "Our shared wedding",
      city: "Surat",
      primaryDate: "2099-02-12",
    },
  });
  expect(wedding.status()).toBe(201);
  const weddingId = (await wedding.json()).data.id;
  await page.goto("/dashboard");
  await page.getByLabel("Partner’s email (required)").fill(email);
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/partner-invitations"),
  );
  await page.getByRole("button", { name: "Send invitation" }).click();
  expect((await created).status()).toBe(201);
  const first = await waitForLink("/partner-invitation");
  await expect(
    page.getByText("Brevo accepted the email for delivery."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Copy new link" }).click();
  await page.getByRole("button", { name: "Create and copy" }).click();
  const manualLink = page.getByLabel("Invitation link");
  await expect(manualLink).toHaveValue(/#token=/);
  const previousLink = await manualLink.inputValue();
  await writeFile(mailbox! + ".reject-next", "");
  await page.getByRole("button", { name: "Resend email" }).click();
  await expect(
    page.getByText("Email could not be sent.", { exact: false }),
  ).toBeVisible();
  await expect(manualLink).toHaveValue(previousLink);
  await writeFile(mailbox! + ".hold-next", "older");
  await page.getByRole("button", { name: "Resend email" }).click();
  await expect(page.getByText("Sending email…")).toBeVisible();
  await expect
    .poll(() =>
      access(mailbox! + ".hold-next").then(
        () => true,
        () => false,
      ),
    )
    .toBe(false);
  await page.clock.fastForward(16000);
  await writeFile(mailbox! + ".hold-next", "replacement");
  const resend = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/resend"),
  );
  await page.getByRole("button", { name: "Resend email" }).click();
  expect((await resend).status()).toBe(200);
  await expect
    .poll(() =>
      access(mailbox! + ".hold-next").then(
        () => true,
        () => false,
      ),
    )
    .toBe(false);
  await expect(
    page.getByRole("button", { name: "Resend email" }),
  ).toBeEnabled();
  await expect(page.getByText("Sending email…")).toBeVisible();
  await writeFile(mailbox! + ".release-older", "");
  await writeFile(mailbox! + ".release-replacement", "");
  const replacement = await waitForLink("/partner-invitation", 1);
  expect(replacement).not.toBe(first);
  await expect(
    page.getByText("Brevo accepted the email for delivery."),
  ).toBeVisible();
  await expect(manualLink).toHaveCount(0);
  const guest = await browser.newContext({
    extraHTTPHeaders,
    baseURL: process.env.WEDDING_TEST_URL,
    viewport: { width: 390, height: 844 },
  });
  try {
    // Compile the handlers before the forms mount on the isolated dev server.
    // A cold compile can reload a page while its form request is in flight.
    for (const action of ["register", "verify"]) {
      expect((await guest.request.get("/api/v1/auth/" + action)).status()).toBe(
        405,
      );
    }
    expect(
      (
        await guest.request.get("/api/v1/workspace-invitations/accept")
      ).status(),
    ).toBe(405);
    const invite = await guest.newPage();
    await invite.goto(first);
    await expect(
      invite.getByRole("heading", { name: "This invitation is unavailable" }),
    ).toBeVisible();
    await invite.goto(replacement);
    await expect(
      invite.getByRole("link", { name: "Create account" }),
    ).toBeVisible();
    const obsolete = await guest.newPage();
    await obsolete.goto(first);
    await expect(
      obsolete.getByRole("heading", { name: "This invitation is unavailable" }),
    ).toBeVisible();
    await obsolete.close();
    const otherOwner = await browser.newContext({
      baseURL: process.env.WEDDING_TEST_URL,
      extraHTTPHeaders,
    });
    try {
      const other = await otherOwner.newPage();
      await other.goto("/sign-in");
      await other.getByLabel("Email address").fill("maya@example.test");
      await other
        .getByLabel("Password", { exact: true })
        .fill(process.env.WEDDING_TEST_PASSWORD!);
      await other.getByRole("button", { name: "Sign in", exact: true }).click();
      await other.waitForURL("**/welcome");
      const otherAccount = (
        await (await otherOwner.request.get("/api/v1/users/me")).json()
      ).data;
      const headers = {
        Origin: process.env.WEDDING_TEST_URL!,
        "X-Expected-Account-Id": otherAccount.id,
      };
      const otherWedding = await otherOwner.request.post("/api/v1/weddings", {
        headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
        data: {
          partner: "bride",
          bride: { name: "Maya" },
          groom: { name: "Dev" },
          title: "Another wedding invitation",
          city: "Surat",
          primaryDate: "2099-02-12",
        },
      });
      expect(otherWedding.status()).toBe(201);
      const { data } = await otherWedding.json();
      const otherInvite = await otherOwner.request.post(
        "/api/v1/weddings/" + data.id + "/partner-invitations",
        {
          headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
          data: { targetEmail: email, sendEmail: false },
        },
      );
      expect(otherInvite.status()).toBe(201);
      const anotherTab = await guest.newPage();
      await anotherTab.goto((await otherInvite.json()).data.link);
      await expect(
        anotherTab.getByRole("heading", { name: "Another wedding invitation" }),
      ).toBeVisible();
      await expect(anotherTab).toHaveURL(
        /\/partner-invitation\?invite=[a-f0-9]{64}$/,
      );
      const originalPreview = invite.url();
      expect(originalPreview).toMatch(
        /\/partner-invitation\?invite=[a-f0-9]{64}$/,
      );
      expect(anotherTab.url()).not.toBe(originalPreview);
      await invite.reload();
      await expect(invite).toHaveURL(originalPreview);
      await expect(
        invite.getByRole("heading", { name: "Our shared wedding" }),
      ).toBeVisible();
      await anotherTab.close();
    } finally {
      await otherOwner.close();
    }
    await invite.getByRole("link", { name: "Create account" }).click();
    await expect(invite).toHaveURL(/\/register\?invite=[a-f0-9]{64}$/);
    const selected = new URL(invite.url()).searchParams.get("invite");
    await expect(
      invite.getByText(
        "Use the email address that received your partner invitation.",
      ),
    ).toBeVisible();
    await invite.getByLabel("Full name").fill("New Partner");
    await invite.getByLabel("Email address").fill(email);
    const registered = invite.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith("/api/v1/auth/register"),
      { timeout: 60000 },
    );
    await invite
      .getByRole("button", { name: "Send verification link", exact: true })
      .click();
    expect((await registered).status()).toBe(202);
    const verificationLink = await waitForLink("/verify-email");
    expect(new URL(verificationLink).searchParams.get("invite")).toBe(selected);
    const verify = await guest.newPage();
    await verify.goto(verificationLink);
    const password = process.env.WEDDING_TEST_PASSWORD!;
    await verify.getByLabel("Password", { exact: true }).fill(password);
    await verify.getByLabel("Confirm password", { exact: true }).fill(password);
    const verified = verify.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        response.url().endsWith("/api/v1/auth/verify"),
      { timeout: 60000 },
    );
    await verify.locator('form button[type="submit"]').click();
    expect((await verified).status()).toBe(200);
    await verify.getByRole("link", { name: "Continue to sign in" }).click();
    await verify.getByLabel("Email address").fill(email);
    await verify.getByLabel("Password", { exact: true }).fill(password);
    await verify.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      verify.getByRole("heading", { name: "Our shared wedding" }),
    ).toBeVisible();
    await verify.getByRole("button", { name: "Accept invitation" }).click();
    await expect(verify).toHaveURL(/\/dashboard$/);
    await expect(
      verify.getByRole("heading", { name: "Our shared wedding" }),
    ).toBeVisible();
    const me = (await (await guest.request.get("/api/v1/users/me")).json())
      .data;
    expect(me.membership).toEqual({ weddingId, role: "ADMIN" });
    await page.reload();
    await expect(
      page
        .getByRole("region", { name: "Wedding administrators" })
        .getByText("New Partner"),
    ).toBeVisible();
  } finally {
    await guest.close();
  }
});
