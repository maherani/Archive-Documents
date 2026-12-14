/**
 * Pure zero-DOM frontend password-policy & Persian auth-error helpers (Slice 8, T030).
 *
 * Mirrors backend `backend/app/domain/password_policy.py` (`data-model.md` §2.2, `research.md` R-02):
 * - Pre-NFKC DoS ceiling: `<= 128` characters (checked before NFKC & before network submission).
 * - Unicode `NFKC` normalization preserving leading/trailing spaces and exact letter case.
 * - Length `12..128`, non-whitespace-only, zero ASCII control chars (`< 0x20` or `0x7F`).
 * - Complexity `>= 3` of 4 classes (`[A-Z]`, `[a-z]`, `[0-9]`, `[^A-Za-z0-9\s]`).
 * - Username non-similarity (case-insensitive equality or `len >= 3` substring).
 * - Rotation distinctness from `current_password` (post-NFKC comparison).
 */

import { toPersianDigits } from "./persian";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_USERNAME_LENGTH = 150;

export const UNIFORM_LOGIN_FAILED_MESSAGE = "نام کاربری یا رمز عبور نادرست است.";
export const PASSWORD_CHANGE_REQUIRED_MESSAGE =
  "تغییر رمز عبور پیش از دسترسی به سامانه الزامی است.";
export const INVALID_CURRENT_PASSWORD_MESSAGE = "رمز عبور فعلی نادرست است.";
export const PASSWORD_POLICY_VIOLATION_MESSAGE =
  "رمز عبور جدید با سیاست‌های امنیتی سامانه مطابقت ندارد.";
export const AUDIT_UNAVAILABLE_AUTH_MESSAGE =
  "سرویس ثبت ممیزی در دسترس نیست؛ عملیات به‌صورت امن (Fail-Closed) متوقف شد.";
export const SESSION_EXPIRED_MESSAGE =
  "احراز هویت نامعتبر یا منقضی است. لطفاً مجدداً وارد شوید.";
export const DEFAULT_AUTH_NETWORK_ERROR_MESSAGE = "خطا در برقراری نشست احراز هویت.";

export interface PasswordPolicyRuleState {
  length: boolean;
  complexity3Of4: boolean;
  noControlOrWhitespaceOnly: boolean;
  notSimilarToUsername: boolean;
  distinctFromCurrent: boolean;
}

export interface PasswordPolicyEvaluation {
  valid: boolean;
  normalized: string;
  rules: PasswordPolicyRuleState;
  firstError: string | null;
}

export interface EvaluatePasswordPolicyOptions {
  username: string;
  currentPassword?: string | null;
}

export type LoginValidationResult =
  | { ok: true; username: string; password: string }
  | { ok: false; error: string };

export interface AuthErrorLike {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  persianMessage?: string;
}

export type AuthErrorContext =
  | "login"
  | "change_password"
  | "admin_set_password"
  | "logout"
  | "session";

/**
 * Normalize password using Unicode NFKC without trimming leading/trailing spaces
 * and without folding letter case.
 */
export function normalizePasswordNfkc(rawPassword: string): string {
  return rawPassword.normalize("NFKC");
}

function hasAsciiControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function countPasswordClasses(normalized: string): number {
  let classes = 0;
  if (/[A-Z]/.test(normalized)) classes += 1;
  if (/[a-z]/.test(normalized)) classes += 1;
  if (/[0-9]/.test(normalized)) classes += 1;
  if (/[^A-Za-z0-9\s]/.test(normalized)) classes += 1;
  return classes;
}

/**
 * Evaluate a candidate new password against the canonical Slice 8 password policy.
 * Never echoes the raw password in returned error strings.
 */
export function evaluatePasswordPolicy(
  rawPassword: string,
  options: EvaluatePasswordPolicyOptions,
): PasswordPolicyEvaluation {
  const withinRawCeiling = rawPassword.length <= MAX_PASSWORD_LENGTH;
  const normalized = withinRawCeiling ? normalizePasswordNfkc(rawPassword) : "";

  const noControlOrWhitespaceOnly =
    withinRawCeiling &&
    normalized.length > 0 &&
    normalized.trim().length > 0 &&
    !hasAsciiControlChar(normalized);

  const length =
    withinRawCeiling &&
    normalized.length >= MIN_PASSWORD_LENGTH &&
    normalized.length <= MAX_PASSWORD_LENGTH;

  const complexity3Of4 = withinRawCeiling && countPasswordClasses(normalized) >= 3;

  const canonicalUser = options.username.normalize("NFKC").trim().toLowerCase();
  const foldedPassword = normalized.toLowerCase();
  const isSimilarToUsername =
    canonicalUser.length > 0 &&
    normalized.length > 0 &&
    (foldedPassword === canonicalUser ||
      (canonicalUser.length >= 3 && foldedPassword.includes(canonicalUser)));
  const notSimilarToUsername = !isSimilarToUsername;

  const hasCurrent =
    options.currentPassword !== undefined &&
    options.currentPassword !== null &&
    options.currentPassword.length > 0;
  const distinctFromCurrent =
    !hasCurrent ||
    !withinRawCeiling ||
    normalized !== normalizePasswordNfkc(options.currentPassword as string);

  let firstError: string | null = null;
  if (!withinRawCeiling) {
    firstError = "طول رمز عبور نمی‌تواند بیشتر از ۱۲۸ کاراکتر باشد.";
  } else if (normalized.length === 0 || normalized.trim().length === 0) {
    firstError = "لطفاً رمز عبور جدید را وارد کنید (رمز عبور نمی‌تواند خالی یا فقط فاصله باشد).";
  } else if (hasAsciiControlChar(normalized)) {
    firstError = "رمز عبور نمی‌تواند شامل کاراکترهای کنترلی باشد.";
  } else if (!length) {
    firstError = "طول رمز عبور باید بین ۱۲ تا ۱۲۸ کاراکتر باشد.";
  } else if (!complexity3Of4) {
    firstError =
      "رمز عبور باید شامل حداقل ۳ مورد از ۴ دسته (حروف بزرگ لاتین، حروف کوچک لاتین، ارقام و نمادها) باشد.";
  } else if (!notSimilarToUsername) {
    firstError = "رمز عبور نباید برابر با نام کاربری یا شامل آن باشد.";
  } else if (!distinctFromCurrent) {
    firstError = "رمز عبور جدید باید با رمز عبور فعلی متفاوت باشد.";
  }

  return {
    valid: firstError === null,
    normalized,
    rules: {
      length,
      complexity3Of4,
      noControlOrWhitespaceOnly,
      notSimilarToUsername,
      distinctFromCurrent,
    },
    firstError,
  };
}

/**
 * Validate new password confirmation matching without echoing any password text.
 */
export function validatePasswordConfirmation(
  newPassword: string,
  confirmPassword: string,
): string | null {
  if (!confirmPassword) {
    return "لطفاً تکرار رمز عبور جدید را وارد کنید.";
  }
  if (normalizePasswordNfkc(newPassword) !== normalizePasswordNfkc(confirmPassword)) {
    return "رمز عبور جدید و تکرار آن مطابقت ندارند.";
  }
  return null;
}

/**
 * Validate login form inputs strictly on presence and pre-KDF ceiling (never leaking policy bounds).
 * Trims username while keeping password verbatim (no trim, no case-fold).
 */
export function validateLoginCredentials(
  username: string,
  password: string,
): LoginValidationResult {
  const cleanedUsername = username.trim();
  if (!cleanedUsername) {
    return { ok: false, error: "لطفاً نام کاربری را وارد کنید." };
  }
  if (cleanedUsername.length > MAX_USERNAME_LENGTH) {
    return { ok: false, error: "طول نام کاربری بیش از حد مجاز است." };
  }
  if (!password || password.trim().length === 0) {
    return { ok: false, error: "لطفاً رمز عبور را وارد کنید." };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: "طول رمز عبور نمی‌تواند بیشتر از ۱۲۸ کاراکتر باشد." };
  }
  return {
    ok: true,
    username: cleanedUsername,
    password,
  };
}

/**
 * Format Persian rate-limit message optionally embedding server `Retry-After` seconds.
 */
export function formatRateLimitMessage(retryAfterSeconds?: number): string {
  if (
    typeof retryAfterSeconds === "number" &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    return `تعداد تلاش‌های ورود از حد مجاز فراتر رفته است. لطفاً پس از ${toPersianDigits(Math.ceil(retryAfterSeconds))} ثانیه دوباره تلاش کنید.`;
  }
  return "تعداد تلاش‌های ورود از حد مجاز فراتر رفته است. لطفاً دقایقی دیگر دوباره تلاش کنید.";
}

/**
 * Map authentication/password lifecycle errors to non-leaking Persian messages.
 */
export function formatAuthErrorMessage(
  err: unknown,
  context: AuthErrorContext = "login",
): string {
  const candidate =
    typeof err === "object" && err !== null ? (err as AuthErrorLike) : undefined;

  if (candidate?.status === 503 && candidate.code === "AUDIT_UNAVAILABLE") {
    return AUDIT_UNAVAILABLE_AUTH_MESSAGE;
  }
  if (candidate?.status === 429 || candidate?.code === "TOO_MANY_REQUESTS") {
    return formatRateLimitMessage(candidate?.retryAfterSeconds);
  }
  if (candidate?.status === 403 && candidate.code === "PASSWORD_CHANGE_REQUIRED") {
    return PASSWORD_CHANGE_REQUIRED_MESSAGE;
  }
  if (context === "login" && candidate?.status === 401) {
    return UNIFORM_LOGIN_FAILED_MESSAGE;
  }
  if (candidate?.status === 422 && candidate.code === "INVALID_CURRENT_PASSWORD") {
    return INVALID_CURRENT_PASSWORD_MESSAGE;
  }
  if (candidate?.status === 422 && candidate.code === "PASSWORD_POLICY_VIOLATION") {
    return PASSWORD_POLICY_VIOLATION_MESSAGE;
  }
  if (candidate?.status === 401) {
    return SESSION_EXPIRED_MESSAGE;
  }
  if (typeof candidate?.persianMessage === "string" && candidate.persianMessage.trim().length > 0) {
    return candidate.persianMessage;
  }

  switch (context) {
    case "change_password":
      return "خطا در تغییر رمز عبور. لطفاً مجدداً تلاش کنید.";
    case "admin_set_password":
      return "خطا در تنظیم یا بازنشانی رمز عبور کاربر.";
    case "logout":
      return "خطا در ثبت خروج امن نشست.";
    default:
      return DEFAULT_AUTH_NETWORK_ERROR_MESSAGE;
  }
}
