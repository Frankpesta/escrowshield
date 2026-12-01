import { describe, expect, it } from "vitest";
import { generateNumericCode, generateToken, hashToken, safeEqual } from "../../convex/lib/crypto";
import { validateEmail, validatePassword, validateUsername } from "../../convex/lib/validation";

describe("crypto helpers", () => {
  it("generates 6-digit numeric codes", () => {
    for (let i = 0; i < 200; i++) expect(generateNumericCode()).toMatch(/^\d{6}$/);
  });
  it("generates unique high-entropy tokens", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(50); // 32 bytes base32
  });
  it("hashes deterministically and compares in constant time", () => {
    expect(hashToken("abc")).toEqual(hashToken("abc"));
    expect(hashToken("abc")).toMatch(/^[a-f0-9]{64}$/);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("validation", () => {
  it("validates emails", () => {
    expect(validateEmail("a@b.co")).toBeNull();
    expect(validateEmail("nope")).not.toBeNull();
  });
  it("validates usernames", () => {
    expect(validateUsername("good_name1")).toBeNull();
    expect(validateUsername("ab")).not.toBeNull();
    expect(validateUsername("Has-Caps")).not.toBeNull();
  });
  it("enforces password rules (§16)", () => {
    expect(validatePassword("short")).toMatch(/at least 10/);
    expect(validatePassword("x".repeat(129))).toMatch(/at most 128/);
    expect(validatePassword("johnsmith-long-pass", { email: "johnsmith@x.com" })).toMatch(/email/);
    expect(validatePassword("pass-with-trader_9-in", { username: "trader_9" })).toMatch(/username/);
    expect(validatePassword("a-perfectly-fine-passphrase")).toBeNull();
  });
});
