import { test, expect, type Cookie, type Page } from "@playwright/test";
test.skip(
  !process.env.WEDDING_TEST_URL || !process.env.WEDDING_TEST_PASSWORD,
  "Run via npm run test:wedding",
);
async function login(page: Page, person: string) {
  await page.goto("/sign-in");
  await submitLogin(page, person);
}
async function submitLogin(page: Page, person: string) {
  await page.getByLabel("Email address").fill(person + "@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.WEDDING_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(welcome|dashboard)$/);
}
test("focus clears a private draft when the session is gone", async ({
  page,
  context,
}) => {
  await login(page, "maya");
  await page.goto("/onboarding/wedding-details");
  const city = page.locator('[name="city"]');
  await city.fill("Private draft");
  // Lose the session without a logout broadcast or visibility change.
  await context.clearCookies();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(city).toHaveCount(0);
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("create once, reopen privately and enforce membership", async ({
  browser,
  extraHTTPHeaders,
  page,
  context,
  request,
}) => {
  test.setTimeout(150000);
  const origin = process.env.WEDDING_TEST_URL!;
  const endpoint = "/api/v1/weddings";
  let expectedAccount = "";
  const create = (body: unknown, key: string) =>
    context.request.post(endpoint, {
      headers: {
        Origin: origin,
        "Idempotency-Key": key,
        "X-Expected-Account-Id": expectedAccount,
      },
      data: body,
    });
  const capture = async (name: string) => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "test-results/" + name + ".jpg",
      fullPage: true,
    });
  };
  await page.goto("/onboarding/wedding-details");
  await expect(page).toHaveURL(/sign-in$/);
  expect((await request.get("/api/v1/users/me")).status()).toBe(401);
  await login(page, "riya");
  await capture("welcome");
  await page.getByRole("link", { name: "Create Our Wedding" }).click();
  await page.getByLabel("Bride", { exact: true }).check();
  await capture("prefill");
  const bride = page.locator('[name="bride.name"]');
  const groom = page.locator('[name="groom.name"]');
  await expect(bride).toHaveValue("Riya Patel");
  await bride.fill("Riya Mehta");
  await page.getByLabel("Groom", { exact: true }).check();
  await expect(bride).toHaveValue("Riya Mehta");
  await groom.fill("Aarav Shah");
  await page.getByLabel("Bride", { exact: true }).check();
  const title = page.locator("#title");
  await expect(title).toHaveValue("Riya & Aarav’s Wedding");
  await title.fill("Our celebration");
  await groom.fill("Aarav Patel");
  await expect(title).toHaveValue("Our celebration");
  await page.getByText("Use suggested title").click();
  await page.locator('[name="city"]').fill("Ahmedabad, Gujarat");
  await page.locator('[name="primaryDate"]').fill("2030-02-14");
  await capture("details");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture("mobile");
  const button = page.getByRole("button", {
    name: "Create Wedding & Continue",
  });
  await page.route(
    "**/api/v1/weddings",
    (route) =>
      route.fulfill({ status: 503, json: { error: { code: "UNAVAILABLE" } } }),
    { times: 1 },
  );
  await button.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "try again" }),
  ).toBeVisible();
  await expect(title).toHaveValue("Riya & Aarav’s Wedding");
  const pending = page.waitForResponse((r) => r.url().endsWith(endpoint));
  await button.click();
  const result = await pending;
  expect(result.status()).toBe(201);
  const body = result.request().postDataJSON(),
    key = result.request().headers()["idempotency-key"];

  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByText("Ahmedabad, Gujarat")).toBeVisible();
  await capture("dashboard-mobile");
  await page.getByRole("link", { name: "Make My Marriage" }).click();
  const header = page.getByRole("banner");
  const dashboard = header.getByRole("link", { name: "Dashboard" });
  await expect(dashboard).toBeVisible();
  await header.getByRole("button", { name: "Open navigation" }).click();
  await expect(
    header.locator('a[href="/sign-in"], a[href="/register"]'),
  ).toHaveCount(0);
  await header.getByRole("button", { name: "Close navigation" }).click();
  await page.setViewportSize({ width: 1380, height: 880 });
  await page.reload();
  await expect(dashboard).toBeVisible();
  await expect(header.getByText("Sign In")).toHaveCount(0);
  await expect(header.getByText("Get Started")).toHaveCount(0);
  await dashboard.click();
  await expect(page).toHaveURL(/dashboard$/);
  await expect(page.getByText("Ahmedabad, Gujarat")).toBeVisible();
  await capture("dashboard");
  expectedAccount = result.request().headers()["x-expected-account-id"];
  const replay = await create(body, key);
  expect(replay.status()).toBe(201);
  const { data } = await replay.json();
  expect(data.myRole).toBe("ADMIN");
  expect((await create({ ...body, city: "Delhi" }, key)).status()).toBe(409);
  expect((await create(body, crypto.randomUUID())).status()).toBe(409);
  expect(
    (await create({ ...body, role: "ADMIN" }, crypto.randomUUID())).status(),
  ).toBe(422);
  expect((await context.request.get(endpoint + "/" + data.id)).status()).toBe(
    200,
  );
  const me = await (await context.request.get("/api/v1/users/me")).json();
  expect(me.data.membership.weddingId).toBe(data.id);
  expect(me.data).not.toHaveProperty("version");
  const weddingUrl = endpoint + "/" + data.id;
  const invites = weddingUrl + "/partner-invitations";
  expect((await request.get(invites)).status()).toBe(401);
  const members = await context.request.get(weddingUrl + "/members?role=ADMIN");
  expect((await members.json()).data[0].userId).toBe(me.data.id);
  const card = page.getByRole("region", { name: "Plan together" });
  await card
    .getByLabel("Partner’s email (required)")
    .fill("aarav@example.test");
  await card.getByRole("button", { name: "Create invitation link" }).click();
  const pendingCard = page.getByRole("region", { name: "Partner invitation" });
  await expect(pendingCard.getByText("aarav@example.test")).toBeVisible();
  const linkInput = pendingCard.getByLabel("Invitation link");
  await expect(linkInput).toHaveValue(/#token=/);
  const initialLink = await linkInput.inputValue();
  const planning = page.getByRole("navigation", { name: "Wedding planning" });
  await planning.getByRole("link", { name: "Events", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Events" })).toBeVisible();
  await expect(linkInput).toHaveCount(0);
  await planning.getByRole("link", { name: "Dashboard" }).click();
  await expect(linkInput).toHaveValue(initialLink);
  const guest = await browser.newContext({ baseURL: origin, extraHTTPHeaders });
  let continuation: Cookie | undefined;
  try {
    const invited = await guest.newPage();
    await invited.goto(initialLink);
    await expect(
      invited.getByRole("heading", { name: /wedding/i }),
    ).toBeVisible();
    await expect(invited).toHaveURL(
      /\/partner-invitation\?invite=[a-f0-9]{64}$/,
    );
    await expect(invited.getByText("aarav@example.test")).toHaveCount(0);
    await expect(invited.getByText("Ahmedabad, Gujarat")).toHaveCount(0);
    continuation = (await guest.cookies()).find((cookie) =>
      cookie.name.startsWith("mmm-partner-invitation-"),
    );
    expect(continuation).toMatchObject({ httpOnly: true });
    await invited.getByRole("link", { name: "Create account" }).click();
    await expect(invited).toHaveURL(/\/register\?invite=[a-f0-9]{64}$/);
    await invited.getByRole("link", { name: "Sign in", exact: true }).click();
    await invited.getByLabel("Email address").fill("maya@example.test");
    await invited
      .getByLabel("Password", { exact: true })
      .fill(process.env.WEDDING_TEST_PASSWORD!);
    await invited.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      invited.getByRole("heading", { name: "Use your invited account" }),
    ).toBeVisible();
    await expect(invited.getByText("aarav@example.test")).toHaveCount(0);
    await invited.getByRole("button", { name: "Switch account" }).click();
    await expect(invited).toHaveURL(/\/sign-in\?invite=[a-f0-9]{64}$/);
    await invited.getByLabel("Email address").fill("aarav@example.test");
    await invited
      .getByLabel("Password", { exact: true })
      .fill(process.env.WEDDING_TEST_PASSWORD!);
    await invited.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      invited.getByRole("button", { name: "Accept invitation" }),
    ).toBeVisible();
    const account = await (await guest.request.get("/api/v1/users/me")).json();
    expect(account.data.membership).toBeNull();
  } finally {
    await guest.close();
  }
  if (!continuation) throw Error("Missing invitation continuation");
  const ordinary = await browser.newContext({
    baseURL: origin,
    extraHTTPHeaders,
  });
  try {
    await ordinary.addCookies([continuation]);
    const signIn = await ordinary.newPage();
    await login(signIn, "maya");
    await expect(signIn).toHaveURL(/\/welcome$/);
  } finally {
    await ordinary.close();
  }
  await pendingCard.getByRole("button", { name: "Copy new link" }).click();
  await expect(
    pendingCard.getByText(
      "Creating a new link will immediately disable the previous link.",
    ),
  ).toBeVisible();
  await pendingCard.getByRole("button", { name: "Cancel" }).click();
  await expect(linkInput).toHaveValue(initialLink);
  await pendingCard.getByRole("button", { name: "Copy new link" }).click();
  await pendingCard.getByRole("button", { name: "Create and copy" }).click();
  await expect(linkInput).not.toHaveValue(initialLink);
  const replacement = await linkInput.inputValue();
  await page.getByRole("link", { name: "View sample wedding" }).click();
  await expect(
    page.getByRole("heading", { name: "Sample dashboard" }),
  ).toBeVisible();
  await expect(linkInput).toHaveCount(0);
  await page.getByRole("link", { name: "Back to my wedding" }).click();
  await expect(linkInput).toHaveValue(replacement);
  const stale = await browser.newContext({ baseURL: origin, extraHTTPHeaders });
  try {
    await stale.addCookies([continuation]);
    const signIn = await stale.newPage();
    await login(signIn, "maya");
    await expect(signIn).toHaveURL(/\/welcome$/);
    await expect(
      signIn.getByText("Open the invitation link you received", {
        exact: false,
      }),
    ).toBeVisible();
    const preview = await stale.request.get(
      "/api/v1/workspace-invitations/preview",
    );
    expect(preview.status()).toBe(404);
    // A failed preview cannot safely clear a cookie shared across tabs.
    expect(preview.headers()["set-cookie"]).toBeUndefined();
  } finally {
    await stale.close();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    pendingCard.getByRole("button", { name: "Revoke invitation" }),
  ).toBeVisible();
  await capture("partner-invitation-mobile");
  const pendingList = await (
    await context.request.get(invites + "?state=PENDING")
  ).json();
  const activeInviteId = pendingList.data[0].id;
  const rotatedElsewhere = await context.request.post(
    invites + "/" + activeInviteId + "/copy-link",
    {
      headers: {
        Origin: origin,
        "X-Expected-Account-Id": me.data.id,
        "Idempotency-Key": crypto.randomUUID(),
      },
      data: { confirmRotation: true },
    },
  );
  expect(rotatedElsewhere.status()).toBe(200);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(linkInput).toHaveCount(0);
  await pendingCard.getByRole("button", { name: "Revoke invitation" }).click();
  await pendingCard.getByRole("button", { name: "Confirm revocation" }).click();
  await expect(card).toBeVisible();
  const revokedPreview = await context.newPage();
  await revokedPreview.goto(initialLink);
  await expect(
    revokedPreview.getByRole("heading", {
      name: "This invitation is unavailable",
    }),
  ).toBeVisible();
  await revokedPreview.close();
  await card
    .getByLabel("Partner’s email (required)")
    .fill("partner@example.test");
  await card.getByRole("button", { name: "Create invitation link" }).click();
  await expect(linkInput).toHaveValue(/#token=/);
  const recipient = await browser.newContext({
    baseURL: origin,
    extraHTTPHeaders,
  });
  try {
    const partner = await recipient.newPage();
    await partner.goto("/sign-in");
    await expect(
      partner.getByText(
        "Use the email address that received your partner invitation.",
      ),
    ).toHaveCount(0);
    const preview = await recipient.newPage();
    await preview.goto(await linkInput.inputValue());
    await expect(
      preview.getByRole("link", { name: "Sign in to continue" }),
    ).toBeVisible();
    // Apply the earlier exchange cookie after the newer one, as an out-of-order response would.
    await recipient.addCookies([continuation]);
    await preview.close();
    await partner.getByLabel("Email address").fill("partner@example.test");
    await partner
      .getByLabel("Password", { exact: true })
      .fill(process.env.WEDDING_TEST_PASSWORD!);
    await partner.getByRole("button", { name: "Sign in", exact: true }).click();
    await partner.getByRole("button", { name: "Accept invitation" }).click();
    await expect(partner).toHaveURL(/\/dashboard$/);
    const summary = await (
      await recipient.request.get("/api/v1/users/me")
    ).json();
    expect(summary.data.membership).toEqual({
      weddingId: data.id,
      role: "ADMIN",
    });
    await expect(
      partner
        .getByRole("region", { name: "Wedding administrators" })
        .getByText("Administrator", { exact: true }),
    ).toHaveCount(2);
    await page.reload();
    await expect(
      page
        .getByRole("region", { name: "Wedding administrators" })
        .getByText("Administrator", { exact: true }),
    ).toHaveCount(2);
  } finally {
    await recipient.close();
  }
  await page.goto("/onboarding/wedding-details");
  await expect(page).toHaveURL(/dashboard$/);
  const other = await context.newPage();
  await other.goto("/dashboard");
  const home = await context.newPage();
  await home.goto("/");
  await expect(home.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(home.getByRole("link", { name: "Sign In" })).toBeVisible();
  await expect(home.getByRole("link", { name: "Get Started" })).toBeVisible();
  await home.close();
  await expect(other).toHaveURL(/sign-in$/);
  await expect(page).toHaveURL(/sign-in$/);
  await other.close();
  const switchTab = await context.newPage();
  await switchTab.goto("/sign-in");
  await login(page, "riya");
  await expect(page.getByText("Ahmedabad, Gujarat")).toBeVisible();
  await switchTab.bringToFront();
  await submitLogin(switchTab, "aarav");
  await page.bringToFront();
  await expect(page).toHaveURL(/welcome$/);
  await expect(page.getByText("Ahmedabad, Gujarat")).toHaveCount(0);
  await expect(page.getByText("Welcome, Aarav")).toBeVisible();
  await switchTab.close();
  expect((await create(body, crypto.randomUUID())).status()).toBe(409);
  const switched = await (await context.request.get("/api/v1/users/me")).json();
  expect(switched.data.membership).toBeNull();
  expectedAccount = switched.data.id;
  expect((await context.request.get(endpoint + "/" + data.id)).status()).toBe(
    404,
  );
  expect(
    (
      await create({ ...body, primaryDate: "2000-01-01" }, crypto.randomUUID())
    ).status(),
  ).toBe(422);
  const results = await Promise.all([
    create(body, crypto.randomUUID()),
    create(body, crypto.randomUUID()),
  ]);
  expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
});

test("switching accounts clears an open draft and rejects a delayed submission", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto("/sign-in");
  await login(page, "maya");
  await page.goto("/onboarding/wedding-details");
  await page.getByLabel("Bride", { exact: true }).check();
  await page.locator('[name="groom.name"]').fill("Private draft");
  await page.locator('[name="city"]').fill("Mumbai");
  await page.locator('[name="primaryDate"]').fill("2030-02-14");
  const oldAccount = await (
    await context.request.get("/api/v1/users/me")
  ).json();
  const body = {
    partner: "bride",
    bride: { name: "Maya" },
    groom: { name: "Private draft" },
    title: "Private wedding",
    primaryDate: "2030-02-14",
    city: "Mumbai",
  };
  const headers = {
    Origin: process.env.WEDDING_TEST_URL!,
    "Idempotency-Key": crypto.randomUUID(),
  };
  await other.bringToFront();
  await submitLogin(other, "anil");
  await page.bringToFront();
  await expect(page.locator('[name="groom.name"]')).toHaveValue("");
  await expect(page.locator('[name="city"]')).toHaveValue("");
  for (const expected of ["", oldAccount.data.id]) {
    const res = await context.request.post("/api/v1/weddings", {
      headers: { ...headers, "X-Expected-Account-Id": expected },
      data: body,
    });
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe("ACCOUNT_CHANGED");
  }
  const current = await (await context.request.get("/api/v1/users/me")).json();
  expect(current.data.id).not.toBe(oldAccount.data.id);
  expect(current.data.membership).toBeNull();
});

test("dashboard keeps sample planning details separate from the shared wedding", async ({
  page,
}) => {
  await login(page, "priya");
  await expect(
    page.getByRole("heading", { name: "Dev and Priya’s wedding" }),
  ).toBeVisible();
  await expect(page.getByText("₹4,85,000")).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Wedding planning" });
  await nav.getByRole("link", { name: "Events" }).click();
  await expect(page.getByRole("heading", { name: "Events" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add event", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View sample events" }).click();
  await expect(
    page.getByText("Sample wedding · 28 December 2026"),
  ).toBeVisible();
  await expect(page.getByText("Mehendi")).toBeVisible();
  await expect(page.getByText("Dev and Priya’s wedding")).toHaveCount(0);
  await page.getByRole("link", { name: "Back to overview" }).click();
  await expect(page.getByText("₹4,85,000")).toBeVisible();
  await expect(page.getByText("28 of 40")).toBeVisible();
  await expect(page.getByText("90 of 120")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Wedding administrators" }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByText("All features").click();
  await nav.getByRole("link", { name: "Family & team" }).click();
  await expect(page.getByText("6 members")).toBeVisible();
  await page.getByRole("link", { name: "Back to my wedding" }).click();
  await expect(
    page.getByRole("region", { name: "Wedding administrators" }),
  ).toBeVisible();
  await expect(page.getByText("6 members")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("both partners see a rescheduled ceremony on the dashboard, timeline and calendar", async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({
    baseURL: process.env.WEDDING_TEST_URL,
    extraHTTPHeaders: { "x-test-client-ip": "192.0.2.2" },
  });
  try {
    const partner = await other.newPage();
    await login(page, "priya");
    await login(partner, "dev");
    await page.getByRole("link", { name: "Add event" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Ceremony type").selectOption("HALDI");
    await dialog.getByLabel("Start time (IST)").fill("10:00");
    await dialog.getByLabel("Venue name").fill("Garden");
    await dialog.getByLabel("Venue address").fill("Surat");
    await dialog.getByRole("button", { name: "Create event" }).click();
    await expect(page.getByText("10:00 AM IST")).toBeVisible();
    await partner.reload();
    await expect(partner.getByText("Next · Haldi")).toContainText(
      "10:00 AM IST",
    );
    await page.getByRole("button", { name: "View details" }).click();
    await dialog.getByRole("button", { name: "Edit event" }).click();
    await dialog.getByLabel("End date").clear();
    await dialog.getByLabel("Event date").fill("2099-02-13");
    await expect(dialog.getByLabel("End date")).toHaveValue("2099-02-13");
    await dialog.getByLabel("Start time (IST)").fill("12:30");
    await dialog.getByLabel("Notes (optional)").fill("Meet by the gate");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.getByRole("button", { name: "Go back" }).click();
    await expect(dialog.getByLabel("Event date")).toHaveValue("2099-02-13");
    await expect(dialog.getByLabel("Start time (IST)")).toHaveValue("12:30");
    await expect(dialog.getByLabel("Notes (optional)")).toHaveValue(
      "Meet by the gate",
    );
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.getByRole("button", { name: "Confirm reschedule" }).click();
    await expect(page.getByText("12:30 PM IST")).toBeVisible();
    await partner.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(partner.getByText("Next · Haldi")).toContainText(
      "12:30 PM IST",
    );
    await partner
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Events" })
      .click();
    await expect(partner.getByText("12:30 PM IST")).toBeVisible();
    await partner
      .getByRole("button", { name: "Calendar", exact: true })
      .click();
    await partner
      .getByRole("button", { name: "13 February 2099, 1 events" })
      .click();
    await expect(partner.getByText("12:30 PM IST")).toBeVisible();
    await partner.setViewportSize({ width: 375, height: 812 });
    expect(
      await partner.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await partner.getByRole("button", { name: "View details" }).click();
    const details = partner.getByRole("dialog");
    await details.getByRole("button", { name: "Cancel event" }).click();
    await details.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(partner.getByText("12:30 PM IST")).toHaveCount(0);
    await partner
      .getByRole("button", { name: "Cancelled", exact: true })
      .click();
    await partner.getByRole("button", { name: "View details" }).click();
    await details.getByRole("button", { name: "Delete event" }).click();
    await details.getByRole("button", { name: "Confirm deletion" }).click();
    await expect(partner.getByRole("dialog")).toHaveCount(0);
    await expect(partner.getByText("12:30 PM IST")).toHaveCount(0);
  } finally {
    await other.close();
  }
});
test("going back from the expiry warning restores a new event draft", async ({
  page,
}) => {
  await login(page, "priya");
  await page.getByRole("link", { name: "Add event" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Ceremony type").selectOption("CUSTOM");
  await dialog.getByLabel("Event name").fill("Family dinner");
  await dialog.getByLabel("Event date").fill("2000-01-01");
  await dialog.getByLabel("Start time (IST)").fill("19:30");
  await dialog.getByLabel("Venue name").fill("Garden");
  await dialog.getByLabel("Venue address").fill("Surat");
  await dialog.getByRole("button", { name: "Create event" }).click();
  await expect(dialog.getByRole("alert")).toContainText("lose access");
  await dialog.getByRole("button", { name: "Go back" }).click();
  await expect(dialog.getByLabel("Event name")).toHaveValue("Family dinner");
  await expect(dialog.getByLabel("Event date")).toHaveValue("2000-01-01");
  await expect(dialog.getByLabel("Start time (IST)")).toHaveValue("19:30");
  await expect(dialog.getByLabel("Venue name")).toHaveValue("Garden");
  await expect(
    dialog.getByRole("button", { name: "Create event" }),
  ).toBeVisible();
});
test("partners share task claims, subtasks and dashboard progress", async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({
    baseURL: process.env.WEDDING_TEST_URL,
    extraHTTPHeaders: { "x-test-client-ip": "192.0.2.3" },
  });
  try {
    const partner = await other.newPage();
    await login(page, "priya");
    await login(partner, "dev");
    await page.getByRole("link", { name: "Add task" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Task title").fill("Confirm décor");
    await dialog.getByLabel("Due date").fill("2000-02-01");
    await dialog.getByRole("button", { name: "Add subtask" }).click();
    await dialog.getByLabel("Subtask 1").fill("Call florist");
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(
      page.getByRole("button", { name: /Confirm décor/ }),
    ).toContainText("Overdue");
    await partner.reload();
    await expect(partner.getByText("Completed · 1 overdue")).toBeVisible();
    await partner
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Tasks" })
      .click();
    await partner.getByRole("button", { name: "Kanban" }).click();
    await partner.getByRole("button", { name: /Confirm décor/ }).click();
    await partner.getByRole("button", { name: "Claim task" }).click();
    await partner.getByRole("button", { name: "My tasks" }).click();
    await expect(
      partner.getByRole("button", { name: /Confirm décor/ }),
    ).toContainText("Dev Mehta");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      page.getByRole("button", { name: /Confirm décor/ }),
    ).toContainText("Dev Mehta");
    await partner.setViewportSize({ width: 375, height: 812 });
    await partner.getByRole("button", { name: /Confirm décor/ }).click();
    const details = partner.getByRole("dialog");
    const newSubtask = details.getByLabel("New subtask");
    await newSubtask.fill("Check venue");
    await details.getByRole("button", { name: "Add subtask" }).click();
    const titles = details.getByLabel("Subtask title");
    await expect(titles).toHaveCount(2);
    await expect(newSubtask).toHaveValue("");
    await titles.first().fill("Call florist about roses");
    await newSubtask.fill("Draft for later");
    await details
      .getByRole("checkbox", { name: "Complete Call florist" })
      .click();
    await expect(
      details.getByRole("checkbox", { name: "Complete Call florist" }),
    ).toBeChecked();
    await expect(titles.first()).toHaveValue("Call florist about roses");
    await titles.last().fill("  Check venue lighting  ");
    await details
      .getByRole("button", { name: "Save", exact: true })
      .last()
      .click();
    await expect(titles.last()).toHaveValue("Check venue lighting");
    await expect(titles.first()).toHaveValue("Call florist about roses");
    await expect(newSubtask).toHaveValue("Draft for later");
    const second = details.getByRole("checkbox", {
      name: "Complete Check venue lighting",
    });
    await second.click();
    await expect(second).toBeChecked();
    expect(
      await partner.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await details.getByRole("button", { name: "Complete task" }).click();
    await expect(
      partner.getByRole("button", { name: /Confirm décor/ }),
    ).toContainText("Completed");
    await page.getByRole("link", { name: "Back to overview" }).click();
    await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();
    await expect(page.getByText("Completed · 0 overdue")).toBeVisible();
    await page
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Tasks" })
      .click();
    const importChecklist = async () => {
      await page.getByRole("button", { name: "Wedding checklist" }).click();
      await dialog.getByRole("button", { name: "Import checklist" }).click();
    };
    await importChecklist();
    await expect(page.getByRole("status")).toContainText("15 added");
    await importChecklist();
    await expect(page.getByRole("status")).toContainText(
      "0 added · 15 already",
    );
  } finally {
    await other.close();
  }
});
test("partners share expenses, payments and dashboard totals", async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({
    baseURL: process.env.WEDDING_TEST_URL,
    extraHTTPHeaders: { "x-test-client-ip": "192.0.2.4" },
  });
  try {
    const partner = await other.newPage();
    await login(page, "priya");
    await login(partner, "dev");
    await page.getByRole("link", { name: "Add expense" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Expense title").fill("Venue booking");
    await dialog.getByLabel("Amount (₹)").fill("80000");
    await dialog.getByLabel("Category").fill("Venue");
    await dialog.getByLabel("New vendor name").fill("Lotus Hall");
    await dialog.getByRole("button", { name: "Add vendor" }).click();
    await expect(
      dialog
        .getByRole("combobox", { name: "Vendor", exact: true })
        .locator("option:checked"),
    ).toHaveText("Lotus Hall");
    await dialog.getByRole("button", { name: "Create expense" }).click();
    const expense = page.getByRole("button", { name: /Venue booking/ });
    await expect(expense).toContainText("₹80,000");
    for (const amount of ["20000", "30000"]) {
      await expense.click();
      await dialog.getByRole("button", { name: "Add payment" }).click();
      await dialog.getByLabel("Amount (₹)").fill(amount);
      await dialog.getByRole("button", { name: "Record payment" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(expense).toContainText(
        amount === "20000" ? "₹60,000" : "₹30,000",
      );
    }
    await partner.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(partner.getByText(/₹50,000 paid/)).toContainText(
      "₹30,000 outstanding",
    );
    await partner
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Expenses" })
      .click();
    await partner.getByLabel("Payment status").selectOption("PARTIAL");
    await partner.getByRole("button", { name: "Apply filters" }).click();
    await expect(partner).toHaveURL(/paymentStatus=PARTIAL/);
    await partner
      .getByText("Breakdown by category, ceremony or vendor")
      .click();
    await partner.getByLabel("Breakdown").selectOption("byVendor");
    await expect(
      partner.getByRole("group").getByText("Lotus Hall"),
    ).toBeVisible();
    await partner.setViewportSize({ width: 375, height: 812 });
    expect(
      await partner.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await partner.getByRole("button", { name: /Venue booking/ }).click();
    const detail = partner.getByRole("dialog");
    await detail.getByRole("button", { name: "Edit payment" }).last().click();
    await detail.getByLabel("Amount (₹)").fill("25000.50");
    await detail.getByRole("button", { name: "Save payment" }).click();
    await expect(
      partner.getByRole("button", { name: /Venue booking/ }),
    ).toContainText("₹34,999.5");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(expense).toContainText("₹45,000.5");
  } finally {
    await other.close();
  }
});
test("editing an expense preserves its deadline unless the due date changes", async ({
  page,
}) => {
  await login(page, "priya");
  const { data: me } = await (
    await page.request.get("/api/v1/users/me")
  ).json();
  const url = "/api/v1/weddings/" + me.membership.weddingId + "/expenses";
  const created = await page.request.post(url, {
    headers: {
      origin: process.env.WEDDING_TEST_URL!,
      "X-Expected-Account-Id": me.id,
      "Idempotency-Key": crypto.randomUUID(),
    },
    data: {
      title: "Florist",
      category: "Décor",
      amountPaise: 10000,
      expenseDate: "2099-02-01",
      dueAt: "2099-02-12T10:00:00+05:30",
    },
  });
  expect(created.status()).toBe(201);
  await page.goto("/dashboard?section=expenses");
  const dialog = page.getByRole("dialog");
  const due = dialog.getByLabel("Due date");
  async function edit(title: string) {
    await page.getByRole("button", { name: new RegExp(title) }).click();
    await dialog.getByRole("button", { name: "Edit expense" }).click();
  }
  async function save() {
    const response = page.waitForResponse(
      (res) => res.request().method() === "PATCH" && res.url().includes(url),
    );
    await dialog.getByRole("button", { name: "Save changes" }).click();
    const saved = await response;
    expect(saved.status()).toBe(200);
    return {
      body: saved.request().postDataJSON(),
      data: (await saved.json()).data,
    };
  }
  await edit("Florist");
  await expect(due).toHaveValue("2099-02-12");
  await dialog.getByLabel("Expense title").fill("Flower delivery");
  const renamed = await save();
  expect(renamed.body).not.toHaveProperty("dueAt");
  expect(renamed.data.dueAt).toBe("2099-02-12T04:30:00.000Z");
  await page.reload();
  await edit("Flower delivery");
  await due.fill("2099-02-13");
  expect((await save()).data.dueAt).toBe("2099-02-13T18:29:59.999Z");
  await page.reload();
  await edit("Flower delivery");
  await expect(due).toHaveValue("2099-02-13");
  await due.clear();
  const cleared = await save();
  expect(cleared.body.dueAt).toBeNull();
  expect(cleared.data).not.toHaveProperty("dueAt");
});
test("partners manage households and review a guest CSV", async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({
    baseURL: process.env.WEDDING_TEST_URL,
    extraHTTPHeaders: { "x-test-client-ip": "192.0.2.5" },
  });
  try {
    const partner = await other.newPage();
    await login(page, "priya");
    await login(partner, "dev");
    const { data: me } = await (
      await page.request.get("/api/v1/users/me")
    ).json();
    const url = "/api/v1/weddings/" + me.membership.weddingId + "/events";
    const wedding = await (
      await page.request.get(url.replace("/events", ""))
    ).json();
    const event = await page.request.post(url, {
      headers: {
        origin: process.env.WEDDING_TEST_URL!,
        "X-Expected-Account-Id": me.id,
        "Idempotency-Key": crypto.randomUUID(),
      },
      data: {
        name: "Reception",
        type: "RECEPTION",
        localDate: "2099-02-14",
        startAt: "2099-02-14T19:00:00+05:30",
        venueName: "Garden",
        address: "Surat",
        expectedLifecycleVersion: wedding.data.lifecycleVersion,
      },
    });
    expect(event.status()).toBe(201);
    const { data: ceremony } = await event.json();
    await page.getByRole("link", { name: "Add guest" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Guest type").selectOption("FAMILY");
    await dialog.getByLabel("Family name").fill("Mehta family");
    await dialog.getByLabel("People invited").fill("4");
    await dialog.getByLabel("Side").selectOption("BRIDE");
    await dialog.getByRole("button", { name: "Create guest" }).click();
    await expect(
      page.getByRole("button", { name: /Mehta family/ }),
    ).toContainText("4 invited");
    await partner.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(partner.getByText("4 guests", { exact: true })).toBeVisible();
    await partner
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Guests" })
      .click();
    await partner.getByText("Counts by side and ceremony").click();
    await expect(partner.getByText("1 entry · 4 invited")).toBeVisible();
    await partner.setViewportSize({ width: 375, height: 812 });
    expect(
      await partner.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await partner.getByRole("button", { name: "Import CSV" }).click();
    const modal = partner.getByRole("dialog");
    const rows = [
      "kind,name,contactName,email,phone,side,category,invitedCount,eventIds,notes",
      "INDIVIDUAL,Neha,,,,MUTUAL,Friends,1," + ceremony.id + ",",
      "FAMILY,Mehta family,,,,BRIDE,,4," + ceremony.id + ",",
      "INDIVIDUAL,Invalid,,,,BRIDE,,2," + ceremony.id + ",",
    ];
    await modal.getByLabel("Guest CSV").setInputFiles({
      name: "guests.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(rows.join("\n")),
    });
    await expect(modal.getByText("2 valid · 1 invalid")).toBeVisible();
    await expect(
      modal.getByText(/Import despite possible match/),
    ).toBeVisible();
    await modal.getByRole("button", { name: "Import 1 entry" }).click();
    await expect(partner.getByRole("button", { name: /Neha/ })).toBeVisible();
    await partner.getByLabel("Guest type filter").selectOption("INDIVIDUAL");
    await partner.getByRole("button", { name: "Apply filters" }).click();
    await expect(
      partner.getByRole("button", { name: /Mehta family/ }),
    ).toHaveCount(0);
    await partner.getByLabel("Select Neha").check();
    await partner.getByRole("button", { name: "Remove selected (1)" }).click();
    await modal.getByRole("button", { name: "Confirm removal" }).click();
    await expect(partner.getByRole("button", { name: /Neha/ })).toHaveCount(0);
  } finally {
    await other.close();
  }
});
test("a guest can respond once and the host can correct attendance", async ({
  page,
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: process.env.WEDDING_TEST_URL,
    extraHTTPHeaders: { "x-test-client-ip": "192.0.2.6" },
  });
  try {
    await login(page, "priya");
    await page
      .getByRole("navigation", { name: "Wedding planning" })
      .getByRole("link", { name: "Invitations & RSVP" })
      .click();
    const entry = page.getByRole("button", { name: /Mehta family/ });
    await entry.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Copy link" }).click();
    const field = dialog.getByLabel("Private link");
    await expect(field).toHaveValue(/guest-invitation#token=/);
    const link = await field.inputValue();
    const guest = await context.newPage();
    await guest.goto(link);
    await expect(guest).toHaveURL(/guest-invitation\?invite=/);
    await expect(
      guest.getByText("Mehta family · 4 people invited"),
    ).toBeVisible();
    await expect(
      guest.getByRole("heading", { name: "Reception" }),
    ).toBeVisible();
    await guest.getByLabel("Attending", { exact: true }).check();
    await guest.getByLabel("People attending").fill("3");
    const refresh = "**/api/v1/guest/invitation";
    await guest.route(
      refresh,
      (route) =>
        route.fulfill({
          status: 503,
          json: { error: { code: "UNAVAILABLE" } },
        }),
      { times: 1 },
    );
    await guest.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(guest.getByText(/Your answers are still here/)).toBeVisible();
    await expect(guest.getByLabel("People attending")).toHaveValue("3");
    await guest.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(guest.getByText(/Your answers are still here/)).toHaveCount(0);
    await expect(guest.getByLabel("People attending")).toHaveValue("3");
    await guest.getByRole("button", { name: "Review RSVP" }).click();
    await guest.getByRole("button", { name: "Confirm RSVP" }).click();
    await expect(guest.getByText(/Your RSVP has been recorded/)).toBeVisible();
    await guest.reload();
    await expect(guest.getByText("3 attending")).toBeVisible();
    await expect(
      guest.getByRole("button", { name: "Review RSVP" }),
    ).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(entry).toContainText("RSVP submitted");
    await page.getByText("Attendance by ceremony").click();
    await expect(page.getByText(/3 attending · 4 invited/)).toBeVisible();
    await entry.click();
    await dialog.getByRole("button", { name: "Correct RSVP" }).click();
    await dialog.getByLabel("People attending").fill("2");
    await dialog.getByLabel("Reason").fill("Family called");
    await dialog.getByRole("button", { name: "Review RSVP" }).click();
    await dialog.getByRole("button", { name: "Confirm response" }).click();
    await expect(page.getByText(/2 attending · 4 invited/)).toBeVisible();
    await guest.reload();
    await expect(guest.getByText("2 attending")).toBeVisible();
    await entry.click();
    await dialog.getByRole("button", { name: "Revoke link" }).click();
    await dialog.getByRole("button", { name: "Confirm revoke" }).click();
    await expect(
      dialog.getByText("Link revoked.", { exact: true }),
    ).toBeVisible();
    await guest.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(guest.getByText(/invitation is unavailable/)).toBeVisible();
    await expect(guest.getByText("2 attending")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
test("both partners see equal administrator roles", async ({ page }) => {
  await login(page, "priya");
  const card = page.getByRole("region", { name: "Wedding administrators" });
  await expect(card.getByText("Priya Shah (you)")).toBeVisible();
  await expect(card.getByText("Dev Mehta")).toBeVisible();
  await expect(card.getByText("Administrator", { exact: true })).toHaveCount(2);
});

for (const person of ["expired", "deleting"]) {
  test(`account stays available when the wedding is ${person}`, async ({
    page,
  }) => {
    await login(page, person);
    const me = await page.request.get("/api/v1/users/me");
    expect(me.status()).toBe(200);
    expect((await me.json()).data).toMatchObject({
      email: person + "@example.test",
      membership: null,
    });
    const id = process.env["TEST_" + person.toUpperCase() + "_ID"];
    const wedding = await page.request.get("/api/v1/weddings/" + id);
    expect(wedding.status()).toBe(410);
  });
}
