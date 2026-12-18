import { test, expect } from "@playwright/test";

test("sign-in rejects whitespace before contacting NextAuth", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/auth/")) requests.push(request.url());
  });
  await page.getByLabel("Email address").fill("tester@example.org");
  await page.getByLabel("Password", { exact: true }).fill("      ");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("Enter a password that isn’t just spaces."),
  ).toBeVisible();
  expect(requests).toEqual([]);
});

test("account links navigate without reloading the document", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    performance.mark("homepage");
  });
  await page.getByRole("link", { name: "Get Started" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(
    await page.evaluate(() => performance.getEntriesByName("homepage").length),
  ).toBe(1);
});
test("verification and recovery have distinct routes", async ({ page }) => {
  await page.goto("/verify-email");
  await page.getByRole("link", { name: "Request a verification link" }).click();
  await expect(page).toHaveURL(/\/resend-verification$/);
  await expect(page.getByLabel("Email address")).toBeVisible();
  await page.goto("/reset-password");
  await page.getByRole("link", { name: "Request a new reset link" }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("password setup is required only after opening the email link", async ({
  page,
}) => {
  await page.goto("/register");
  await expect(page.getByLabel("Full name")).toBeVisible();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  await page.goto("/verify-email#token=" + "a".repeat(43));
  await page.getByLabel("Password", { exact: true }).fill("abcdef");
  await page.getByLabel("Confirm password", { exact: true }).fill("abcdeg");
  await page.getByRole("button", { name: "Verify and create account" }).click();
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
  await page.route("**/api/v1/auth/verify", (route) =>
    route.fulfill({ json: { data: { verified: true } } }),
  );
  await page.getByLabel("Confirm password", { exact: true }).fill("abcdef");
  const request = page.waitForRequest("**/api/v1/auth/verify");
  await page.getByRole("button", { name: "Verify and create account" }).click();
  expect((await request).postDataJSON()).toEqual({
    password: "abcdef",
    token: "a".repeat(43),
  });
  await expect(page.getByText("Continue to sign in")).toBeVisible();
});

for (const entry of ["sign-in", "verify-email"]) {
  test(`verification recovery from ${entry} keeps the selected invitation`, async ({
    page,
  }) => {
    const reference = "a".repeat(64);
    await page.route("**/api/auth/callback/credentials", (route) =>
      route.fulfill({
        status: 401,
        json: {
          url: new URL(
            "/sign-in?error=CredentialsSignin",
            route.request().url(),
          ).href,
        },
      }),
    );
    await page.route("**/api/v1/auth/resend-verification", (route) =>
      route.fulfill({ status: 202, json: { data: { state: "ACCEPTED" } } }),
    );
    await page.goto(`/${entry}?invite=${reference}`);
    if (entry === "sign-in") {
      await page.getByLabel("Email address").fill("partner@example.test");
      await page.getByLabel("Password", { exact: true }).fill("incorrect");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    }
    await page
      .getByRole("link", { name: "Request a verification link" })
      .click();
    await expect(page).toHaveURL(
      new RegExp("/resend-verification\\?invite=" + reference + "$"),
    );
    await page.getByLabel("Email address").fill("partner@example.test");
    const request = page.waitForRequest("**/api/v1/auth/resend-verification");
    await page
      .getByRole("button", { name: "Resend verification email" })
      .click();
    expect((await request).headers()["x-invitation-reference"]).toBe(reference);
  });
}
