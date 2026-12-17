import { test, expect, type Page } from "@playwright/test";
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
test("create once, reopen privately and enforce membership", async ({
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
