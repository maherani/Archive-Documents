import { describe, expect, it } from "vitest";

import type { MeResponse } from "../api/client";
import {
  canManageDocumentLifecycle,
  doesDocumentNumberMatchExact,
  isPurgeConfirmationSatisfied,
  MAX_LIFECYCLE_REASON_LENGTH,
  RESTORE_WARNING_MESSAGES,
  validateLifecycleReason,
  validateRestoreNote,
} from "../utils/documentLifecycle";

function makeMe(overrides?: {
  is_super_admin?: boolean;
  administered_group_ids?: string[];
  groups?: MeResponse["groups"];
}): MeResponse {
  return {
    user: {
      id: "user-1",
      external_subject: "oidc-user-1",
      username: "user1",
      display_name: "کاربر آزمایشی",
      email: "user1@archive.local",
      is_super_admin: overrides?.is_super_admin ?? false,
      is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    },
    groups: overrides?.groups ?? [],
    administered_group_ids: overrides?.administered_group_ids ?? [],
  };
}

describe("Slice 7 — Pure Document Lifecycle Helpers (documentLifecycle.ts)", () => {
  it("exports canonical max reason length (500) and enforces strict SUPER_ADMIN-only role gating", () => {
    expect(MAX_LIFECYCLE_REASON_LENGTH).toBe(500);

    // Regular READ / WRITE user (non-Super-Admin) -> false
    expect(canManageDocumentLifecycle(makeMe({ is_super_admin: false }))).toBe(false);

    // Regular member in multiple groups -> false
    expect(
      canManageDocumentLifecycle(
        makeMe({
          is_super_admin: false,
          groups: [
            { id: "grp-1", name: "گروه مالی", is_group_admin: false },
            { id: "grp-2", name: "گروه حقوقی", is_group_admin: false },
          ],
        }),
      ),
    ).toBe(false);

    // GROUP_ADMIN -> false
    expect(
      canManageDocumentLifecycle(
        makeMe({
          is_super_admin: false,
          groups: [{ id: "grp-1", name: "گروه مالی", is_group_admin: true }],
          administered_group_ids: ["grp-1"],
        }),
      ),
    ).toBe(false);

    // SUPER_ADMIN -> true
    expect(canManageDocumentLifecycle(makeMe({ is_super_admin: true }))).toBe(true);

    // Dual-role SUPER_ADMIN + GROUP_ADMIN -> true
    expect(
      canManageDocumentLifecycle(
        makeMe({
          is_super_admin: true,
          groups: [{ id: "grp-1", name: "گروه مالی", is_group_admin: true }],
          administered_group_ids: ["grp-1"],
        }),
      ),
    ).toBe(true);

    // Null / undefined guards -> false
    expect(canManageDocumentLifecycle(null)).toBe(false);
    expect(canManageDocumentLifecycle(undefined)).toBe(false);
  });

  it("validates mandatory deletion/purge reasons strictly (blank, whitespace, trim, 500 vs 501)", () => {
    expect(validateLifecycleReason("")).toEqual({
      ok: false,
      error: "وارد کردن دلیل این عملیات الزامی است.",
    });
    expect(validateLifecycleReason("   \t\n  ")).toEqual({
      ok: false,
      error: "وارد کردن دلیل این عملیات الزامی است.",
    });

    expect(validateLifecycleReason("  سند تکراری ثبت شده است  ")).toEqual({
      ok: true,
      value: "سند تکراری ثبت شده است",
    });

    const exactMax = "ا".repeat(500);
    expect(validateLifecycleReason(`  ${exactMax}  `)).toEqual({
      ok: true,
      value: exactMax,
    });

    const overLimit = "ا".repeat(501);
    expect(validateLifecycleReason(overLimit)).toEqual({
      ok: false,
      error: "دلیل عملیات نمی‌تواند بیش از ۵۰۰ کاراکتر باشد.",
    });
  });

  it("validates optional restore notes (blank collapses to null, 500 ok, 501 rejected)", () => {
    expect(validateRestoreNote("")).toEqual({ ok: true, value: null });
    expect(validateRestoreNote("   \n\t ")).toEqual({ ok: true, value: null });
    expect(validateRestoreNote("  بازیابی به درخواست واحد حقوقی  ")).toEqual({
      ok: true,
      value: "بازیابی به درخواست واحد حقوقی",
    });
    expect(validateRestoreNote("ب".repeat(500))).toEqual({
      ok: true,
      value: "ب".repeat(500),
    });
    expect(validateRestoreNote("ب".repeat(501))).toEqual({
      ok: false,
      error: "یادداشت بازیابی نمی‌تواند بیش از ۵۰۰ کاراکتر باشد.",
    });
  });

  it("enforces exact trimmed document_number matching with no case-folding or substring acceptance", () => {
    expect(doesDocumentNumberMatchExact("DOC-1404-01", "DOC-1404-01")).toBe(true);
    expect(doesDocumentNumberMatchExact("  DOC-1404-01  ", "DOC-1404-01")).toBe(true);

    // Case-folding MUST be rejected
    expect(doesDocumentNumberMatchExact("doc-1404-01", "DOC-1404-01")).toBe(false);
    expect(doesDocumentNumberMatchExact("Doc-1404-01", "DOC-1404-01")).toBe(false);

    // Substring / superset MUST be rejected
    expect(doesDocumentNumberMatchExact("DOC-1404", "DOC-1404-01")).toBe(false);
    expect(doesDocumentNumberMatchExact("DOC-1404-01-X", "DOC-1404-01")).toBe(false);

    // Blank strings MUST be rejected
    expect(doesDocumentNumberMatchExact("", "")).toBe(false);
    expect(doesDocumentNumberMatchExact("   ", "   ")).toBe(false);
  });

  it("requires exact document number + acknowledgement checkbox + valid reason for Stage 2 purge", () => {
    const base = {
      typedNumber: "  ARC-1404-99  ",
      expectedNumber: "ARC-1404-99",
      acknowledged: true,
      reason: "امحای مصوب کمیته بایگانی",
    };

    expect(isPurgeConfirmationSatisfied(base)).toBe(true);

    // Case mismatch
    expect(
      isPurgeConfirmationSatisfied({ ...base, typedNumber: "arc-1404-99" }),
    ).toBe(false);

    // Substring mismatch
    expect(
      isPurgeConfirmationSatisfied({ ...base, typedNumber: "ARC-1404" }),
    ).toBe(false);

    // Checkbox unchecked
    expect(
      isPurgeConfirmationSatisfied({ ...base, acknowledged: false }),
    ).toBe(false);

    // Blank reason
    expect(
      isPurgeConfirmationSatisfied({ ...base, reason: "   " }),
    ).toBe(false);

    // Over-length reason (501 chars)
    expect(
      isPurgeConfirmationSatisfied({ ...base, reason: "ر".repeat(501) }),
    ).toBe(false);
  });

  it("provides clear Persian non-blocking messages for both Restore warning codes", () => {
    expect(RESTORE_WARNING_MESSAGES.FOLDER_PATH_CHANGED).toContain("پوشه مبدأ");
    expect(RESTORE_WARNING_MESSAGES.FOLDER_PATH_CHANGED).toContain("برچسب‌های سیستمی");
    expect(RESTORE_WARNING_MESSAGES.FOLDER_HAS_NO_GROUP_PERMISSIONS).toContain("مجوز گروهی");
    expect(RESTORE_WARNING_MESSAGES.FOLDER_HAS_NO_GROUP_PERMISSIONS).toContain("مدیر ارشد");
  });
});
