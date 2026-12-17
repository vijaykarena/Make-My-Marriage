import { test, expect } from "vitest";
import { login, requests } from "@/modules/auth/schema";

const token = "a".repeat(43);
test("passwords reject whitespace alone and preserve meaningful spaces", () => {
  const email = "tester@example.org";
  for (const password of ["", "      ", "\t \u00a0    "]) {
    expect(login.safeParse({ email, password }).success).toBe(false);
    expect(requests.verify.safeParse({ token, password }).success).toBe(false);
    expect(
      requests["reset-password"].safeParse({ token, newPassword: password })
        .success,
    ).toBe(false);
  }
  const password = "  test  ";
  expect(login.parse({ email, password }).password).toBe(password);
});
test("registration rejects passwords and unexpected fields", () => {
  const input = { name: "  Test  ", email: "me@example.org " };
  expect(requests.register.parse(input)).toEqual({
    name: "Test",
    email: "me@example.org",
  });
  for (const extra of [
    { status: "ACTIVE" },
    { password: "previous-secret" },
    { email: { $ne: null } },
    { name: "  " },
  ]) {
    expect(requests.register.safeParse({ ...input, ...extra }).success).toBe(
      false,
    );
  }
});
test("verification requires a token and the owner’s password", () => {
  const password = "    this is a password   ";
  expect(requests.verify.parse({ token, password }).password).toBe(password);
  for (const input of [
    { token },
    { token: "bad", password },
    { token, newPassword: password },
  ]) {
    expect(requests.verify.safeParse(input).success).toBe(false);
  }
  expect(
    requests["reset-password"].safeParse({ token, password }).success,
  ).toBe(false);
});
test("verification and reset accept passwords from 6 through 128 characters", () => {
  for (const length of [5, 6, 128, 129]) {
    const password = "x".repeat(length);
    const valid = length >= 6 && length <= 128;
    expect(requests.verify.safeParse({ token, password }).success).toBe(valid);
    expect(
      requests["reset-password"].safeParse({ token, newPassword: password })
        .success,
    ).toBe(valid);
  }
});
