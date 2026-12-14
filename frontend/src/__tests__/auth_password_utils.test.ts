import { describe, expect, it } from "vitest";

import {
  AUDIT_UNAVAILABLE_AUTH_MESSAGE,
  evaluatePasswordPolicy,
  formatAuthErrorMessage,
  formatRateLimitMessage,
  INVALID_CURRENT_PASSWORD_MESSAGE,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizePasswordNfkc,
  PASSWORD_CHANGE_REQUIRED_MESSAGE,
  PASSWORD_POLICY_VIOLATION_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
  UNIFORM_LOGIN_FAILED_MESSAGE,
  validateLoginCredentials,
  validatePasswordConfirmation,
} from "../utils/authPassword";

describe("Slice 8 — Pure authPassword policy & error formatter utilities (T039)", () => {
  it("normalizes Unicode NFKC while preserving leading/trailing spaces and exact letter case", () => {
    const raw = "  \uff21bcdefgh123!  ";
    const normalized = normalizePasswordNfkc(raw);
    expect(normalized).toBe("  Abcdefgh123!  ");
    expect(normalized.startsWith("  ")).toBe(true);
    expect(normalized.endsWith("  ")).toBe(true);
  });

  it("enforces 12..128 length bounds and rejects pre-NFKC oversized passwords", () => {
    const exactMin = evaluatePasswordPolicy("Abcdefgh1234", { username: "alice" });
    expect(exactMin.valid).toBe(true);
    expect(exactMin.rules.length).toBe(true);
    expect(exactMin.normalized.length).toBe(MIN_PASSWORD_LENGTH);

    const tooShort = evaluatePasswordPolicy("Ab1!5678901", { username: "alice" });
    expect(tooShort.valid).toBe(false);
    expect(tooShort.rules.length).toBe(false);

    const exactMax = evaluatePasswordPolicy("Ab1!" + "x".repeat(MAX_PASSWORD_LENGTH - 4), {
      username: "alice",
    });
    expect(exactMax.valid).toBe(true);

    const overMax = evaluatePasswordPolicy("Ab1!" + "x".repeat(MAX_PASSWORD_LENGTH), {
      username: "alice",
    });
    expect(overMax.valid).toBe(false);
    expect(overMax.rules.length).toBe(false);
    expect(overMax.firstError).toContain("۱۲۸");
  });

  it("rejects whitespace-only strings and ASCII control characters", () => {
    const spacesOnly = evaluatePasswordPolicy(" ".repeat(16), { username: "alice" });
    expect(spacesOnly.valid).toBe(false);
    expect(spacesOnly.rules.noControlOrWhitespaceOnly).toBe(false);

    const withNewline = evaluatePasswordPolicy("V@ult-Secure-2026!\n", { username: "alice" });
    expect(withNewline.valid).toBe(false);
    expect(withNewline.rules.noControlOrWhitespaceOnly).toBe(false);

    const withNull = evaluatePasswordPolicy("V@ult-Secure-2026!\x00", { username: "alice" });
    expect(withNull.valid).toBe(false);
    expect(withNull.rules.noControlOrWhitespaceOnly).toBe(false);

    // Printable passphrase with internal & outer spaces passes when 3-of-4 classes met
    const passphrase = evaluatePasswordPolicy("  Vault Pass 2026  ", { username: "alice" });
    expect(passphrase.valid).toBe(true);
  });

  it("enforces 3-of-4 character class complexity matrix", () => {
    // 2 classes (lower + digit) -> rejected
    expect(evaluatePasswordPolicy("abcdefgh123456", { username: "alice" }).rules.complexity3Of4).toBe(
      false,
    );
    // 2 classes (upper + lower) -> rejected
    expect(evaluatePasswordPolicy("AbCdEfGhIjKlMn", { username: "alice" }).rules.complexity3Of4).toBe(
      false,
    );
    // 3 classes (upper + lower + digit) -> accepted
    expect(evaluatePasswordPolicy("AbCdEfGh1234", { username: "alice" }).valid).toBe(true);
    // 3 classes (lower + digit + symbol) -> accepted
    expect(evaluatePasswordPolicy("abcdefgh123!", { username: "alice" }).valid).toBe(true);
    // 3 classes (upper + digit + symbol) -> accepted
    expect(evaluatePasswordPolicy("ABCDEFGH123!", { username: "alice" }).valid).toBe(true);
  });

  it("rejects username similarity (case-insensitive equality and >=3 substring) and same current password", () => {
    const containsUser = evaluatePasswordPolicy("MyAlice2026!Pass", { username: "Alice" });
    expect(containsUser.valid).toBe(false);
    expect(containsUser.rules.notSimilarToUsername).toBe(false);

    const sameAsCurrent = evaluatePasswordPolicy("V@ult-Rotate-2026!", {
      username: "alice",
      currentPassword: "V@ult-Rotate-2026!",
    });
    expect(sameAsCurrent.valid).toBe(false);
    expect(sameAsCurrent.rules.distinctFromCurrent).toBe(false);

    // NFKC-equivalent current password also rejected
    const nfkcSame = evaluatePasswordPolicy("\uff36@ult-Rotate-2026!", {
      username: "alice",
      currentPassword: "V@ult-Rotate-2026!",
    });
    expect(nfkcSame.valid).toBe(false);
    expect(nfkcSame.rules.distinctFromCurrent).toBe(false);
  });

  it("validates confirmation matching and login credential bounds without trimming password", () => {
    expect(validatePasswordConfirmation("V@ult-New-2026!", "")).toBeTruthy();
    expect(validatePasswordConfirmation("V@ult-New-2026!", "Different-2026!")).toBeTruthy();
    expect(validatePasswordConfirmation("V@ult-New-2026!", "V@ult-New-2026!")).toBeNull();

    expect(validateLoginCredentials("", "abc")).toEqual({
      ok: false,
      error: "لطفاً نام کاربری را وارد کنید.",
    });
    expect(validateLoginCredentials("   ", "abc")).toEqual({
      ok: false,
      error: "لطفاً نام کاربری را وارد کنید.",
    });
    expect(validateLoginCredentials("alice", "   ")).toEqual({
      ok: false,
      error: "لطفاً رمز عبور را وارد کنید.",
    });
    expect(validateLoginCredentials("alice", "a".repeat(MAX_PASSWORD_LENGTH + 1)).ok).toBe(false);

    const ok = validateLoginCredentials("  alice  ", "  My Pass  ");
    expect(ok).toEqual({
      ok: true,
      username: "alice",
      password: "  My Pass  ",
    });
  });

  it("formats Persian auth error messages for 401, 403, 422, 429 (+Retry-After), and 503", () => {
    expect(formatAuthErrorMessage({ status: 401, code: "UNAUTHORIZED" }, "login")).toBe(
      UNIFORM_LOGIN_FAILED_MESSAGE,
    );
    expect(formatAuthErrorMessage({ status: 401, code: "UNAUTHORIZED" }, "session")).toBe(
      SESSION_EXPIRED_MESSAGE,
    );
    expect(SESSION_EXPIRED_MESSAGE).toContain("احراز هویت نامعتبر یا منقضی است");

    expect(
      formatAuthErrorMessage({ status: 403, code: "PASSWORD_CHANGE_REQUIRED" }, "session"),
    ).toBe(PASSWORD_CHANGE_REQUIRED_MESSAGE);

    expect(
      formatAuthErrorMessage({ status: 422, code: "INVALID_CURRENT_PASSWORD" }, "change_password"),
    ).toBe(INVALID_CURRENT_PASSWORD_MESSAGE);

    expect(
      formatAuthErrorMessage({ status: 422, code: "PASSWORD_POLICY_VIOLATION" }, "change_password"),
    ).toBe(PASSWORD_POLICY_VIOLATION_MESSAGE);

    const rateMsg = formatRateLimitMessage(42);
    expect(rateMsg).toContain("۴۲");
    expect(
      formatAuthErrorMessage(
        { status: 429, code: "TOO_MANY_REQUESTS", retryAfterSeconds: 42 },
        "login",
      ),
    ).toBe(rateMsg);

    expect(formatAuthErrorMessage({ status: 503, code: "AUDIT_UNAVAILABLE" }, "login")).toBe(
      AUDIT_UNAVAILABLE_AUTH_MESSAGE,
    );
  });
});
