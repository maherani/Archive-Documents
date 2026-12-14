import type { DocumentLifecycleWarning, MeResponse } from "../api/client";

/**
 * Pure zero-DOM helpers for Slice 7 Super-Admin-only two-stage document deletion (T016).
 *
 * Keeps `computeInspectorCapabilities` in `vaultPermissions.ts` strictly untouched while
 * mirroring backend `app/domain/document_lifecycle.py` (`data-model.md` §5 & §6):
 * - Role gate strictly requires `me.user.is_super_admin === true` (`D1`, `FR-002`).
 * - Mandatory Stage 1 / Stage 2 reason trimmed to `1..500` chars (`FR-003`, `FR-007`).
 * - Optional Restore note trimmed to `0..500` chars, collapsing empty input to `null`.
 * - Stage 2 dual confirmation requires exact trimmed `document_number` match (no case-folding
 *   and no substring acceptance), irreversible-destruction acknowledgement, and valid reason.
 */

export const MAX_LIFECYCLE_REASON_LENGTH = 500;

export type LifecycleValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export interface PurgeConfirmationInput {
  typedNumber: string;
  expectedNumber: string;
  acknowledged: boolean;
  reason: string;
}

export const RESTORE_WARNING_MESSAGES: Record<DocumentLifecycleWarning, string> = {
  FOLDER_PATH_CHANGED:
    "مسیر یا نام پوشه مبدأ این سند هنگام قرارداشتن در سطل بازیافت تغییر کرده است؛ سند به پوشه مبدأ در موقعیت فعلی آن بازگردانده شد و برچسب‌های سیستمی به‌روزرسانی گردیدند.",
  FOLDER_HAS_NO_GROUP_PERMISSIONS:
    "پوشه مبدأ این سند در حال حاضر هیچ مجوز گروهی فعالی ندارد؛ سند بازیابی‌شده تا زمان ثبت مجوز گروهی فقط برای مدیر ارشد قابل مشاهده است.",
};

/**
 * Returns `true` strictly when the authenticated user is a `SUPER_ADMIN` (`D1`, `FR-002`).
 * All regular users (`READ` / `WRITE`, including original uploaders) and `GROUP_ADMIN` users
 * receive `false` and see zero lifecycle controls.
 */
export function canManageDocumentLifecycle(me: MeResponse | null | undefined): boolean {
  return me?.user?.is_super_admin === true;
}

/**
 * Validates a mandatory Stage 1 soft-delete or Stage 2 permanent-purge reason (`1..500` trimmed).
 */
export function validateLifecycleReason(raw: string): LifecycleValidationResult<string> {
  const cleaned = raw.trim();
  if (cleaned.length === 0) {
    return {
      ok: false,
      error: "وارد کردن دلیل این عملیات الزامی است.",
    };
  }
  if (cleaned.length > MAX_LIFECYCLE_REASON_LENGTH) {
    return {
      ok: false,
      error: "دلیل عملیات نمی‌تواند بیش از ۵۰۰ کاراکتر باشد.",
    };
  }
  return { ok: true, value: cleaned };
}

/**
 * Validates an optional Restore note (`0..500` trimmed; blank collapses to `null`).
 */
export function validateRestoreNote(raw: string): LifecycleValidationResult<string | null> {
  const cleaned = raw.trim();
  if (cleaned.length === 0) {
    return { ok: true, value: null };
  }
  if (cleaned.length > MAX_LIFECYCLE_REASON_LENGTH) {
    return {
      ok: false,
      error: "یادداشت بازیابی نمی‌تواند بیش از ۵۰۰ کاراکتر باشد.",
    };
  }
  return { ok: true, value: cleaned };
}

/**
 * Returns `true` iff `typedNumber` matches `expectedNumber` verbatim after trimming.
 * No case-folding and no partial/substring acceptance are allowed (`data-model.md` §5 & §6).
 */
export function doesDocumentNumberMatchExact(
  typedNumber: string,
  expectedNumber: string,
): boolean {
  const typedCleaned = typedNumber.trim();
  const expectedCleaned = expectedNumber.trim();
  return typedCleaned.length > 0 && typedCleaned === expectedCleaned;
}

/**
 * Evaluates all Stage 2 dual-confirmation requirements (`Q1 = A`, `FR-007`):
 * 1. Exact trimmed `document_number` match (case-sensitive, no substring).
 * 2. Explicit irreversible-destruction acknowledgement checkbox checked.
 * 3. Mandatory non-blank purge reason within `1..500` trimmed characters.
 */
export function isPurgeConfirmationSatisfied({
  typedNumber,
  expectedNumber,
  acknowledged,
  reason,
}: PurgeConfirmationInput): boolean {
  if (!acknowledged) {
    return false;
  }
  if (!doesDocumentNumberMatchExact(typedNumber, expectedNumber)) {
    return false;
  }
  return validateLifecycleReason(reason).ok;
}
