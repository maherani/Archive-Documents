import {
  ApiClientError,
  type ClassificationLevel,
  type DocumentMetadataUpdateInput,
  type DocumentUploadInput,
} from "../api/client";
import { parseJalaliDate } from "./jalali";

/**
 * Pure client-side validation constants and helpers for Slice 4 document modals.
 *
 * Mirrors real `v0.1.0` backend constraints (`extra="forbid"`, `_require_non_blank`,
 * strict Jalali leap-year parsing) while keeping authoritative size (`413`),
 * content-type (`415`), RBAC (`403`/`404`), concurrency (`409`), and fail-closed
 * audit (`503 AUDIT_UNAVAILABLE`) enforcement strictly server-side.
 */

export const DOCUMENT_NUMBER_MAX_LENGTH = 150;
export const DOCUMENT_SOURCE_MAX_LENGTH = 255;
export const DESCRIPTION_MAX_LENGTH = 4000;
/** Default 50 MB server ceiling exposed as a non-blocking client advisory hint. */
export const DEFAULT_MAX_UPLOAD_BYTES = 52_428_800;
/** Valid initial Solar Hijri date preserving unmodified Slice 2 upload test continuity. */
export const DEFAULT_UPLOAD_JALALI_DATE = "1403/01/01";
export const JALALI_DATE_CALENDAR = "jalali" as const;

const VALID_CLASSIFICATION_LEVELS: ReadonlySet<ClassificationLevel> = new Set([
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
]);

export type ModalValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export interface UploadFormDraft {
  folder_id: string;
  file: File | null;
  document_number: string;
  document_date: string;
  document_source: string;
  classification_level: ClassificationLevel;
  description: string;
}

export interface MetadataEditFormDraft {
  document_number: string;
  document_date: string;
  document_source: string;
  classification_level: ClassificationLevel;
  description: string;
}

export interface FileClientAdvisory {
  severity: "warning" | "info";
  message: string;
}

/**
 * Validates `UploadDocumentModal` inputs and projects a strict 1:1 `DocumentUploadInput`.
 */
export function validateUploadForm(
  draft: UploadFormDraft,
): ModalValidationResult<DocumentUploadInput> {
  const folderId = draft.folder_id.trim();
  if (!folderId) {
    return { ok: false, error: "انتخاب پوشه مقصد مجاز الزامی است." };
  }
  if (!draft.file) {
    return { ok: false, error: "انتخاب فایل الزامی است." };
  }

  const documentNumber = draft.document_number.trim();
  if (!documentNumber) {
    return { ok: false, error: "وارد کردن شماره سند الزامی است." };
  }
  if (documentNumber.length > DOCUMENT_NUMBER_MAX_LENGTH) {
    return { ok: false, error: "شماره سند نمی‌تواند بیش از ۱۵۰ کاراکتر باشد." };
  }

  const documentSource = draft.document_source.trim();
  if (!documentSource) {
    return { ok: false, error: "وارد کردن مرجع / مبدا سند الزامی است." };
  }
  if (documentSource.length > DOCUMENT_SOURCE_MAX_LENGTH) {
    return { ok: false, error: "مرجع / مبدا سند نمی‌تواند بیش از ۲۵۵ کاراکتر باشد." };
  }

  const parsedDate = parseJalaliDate(draft.document_date);
  if (!parsedDate) {
    return {
      ok: false,
      error: "تاریخ سند شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه).",
    };
  }

  if (!VALID_CLASSIFICATION_LEVELS.has(draft.classification_level)) {
    return { ok: false, error: "سطح طبقه‌بندی انتخاب‌شده نامعتبر است." };
  }

  const trimmedDescription = draft.description.trim();
  if (trimmedDescription.length > DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: "توضیحات نمی‌تواند بیش از ۴۰۰۰ کاراکتر باشد." };
  }

  return {
    ok: true,
    value: {
      folder_id: folderId,
      file: draft.file,
      document_number: documentNumber,
      document_date: parsedDate.formatted,
      document_date_calendar: JALALI_DATE_CALENDAR,
      document_source: documentSource,
      classification_level: draft.classification_level,
      description: trimmedDescription || undefined,
    },
  };
}

/**
 * Validates `MetadataEditModal` inputs against the strict 5-field `PATCH .../metadata`
 * allowlist (`extra="forbid"`), omitting any system-tag or non-metadata keys.
 */
export function validateMetadataEditForm(
  draft: MetadataEditFormDraft,
): ModalValidationResult<DocumentMetadataUpdateInput> {
  const documentNumber = draft.document_number.trim();
  if (!documentNumber) {
    return { ok: false, error: "وارد کردن شماره سند الزامی است." };
  }
  if (documentNumber.length > DOCUMENT_NUMBER_MAX_LENGTH) {
    return { ok: false, error: "شماره سند نمی‌تواند بیش از ۱۵۰ کاراکتر باشد." };
  }

  const documentSource = draft.document_source.trim();
  if (!documentSource) {
    return { ok: false, error: "وارد کردن مرجع / مبدا سند الزامی است." };
  }
  if (documentSource.length > DOCUMENT_SOURCE_MAX_LENGTH) {
    return { ok: false, error: "مرجع / مبدا سند نمی‌تواند بیش از ۲۵۵ کاراکتر باشد." };
  }

  const parsedDate = parseJalaliDate(draft.document_date);
  if (!parsedDate) {
    return {
      ok: false,
      error: "تاریخ سند شمسی نامعتبر است (قالب صحیح: YYYY/MM/DD و رعایت سال کبیسه).",
    };
  }

  if (!VALID_CLASSIFICATION_LEVELS.has(draft.classification_level)) {
    return { ok: false, error: "سطح طبقه‌بندی انتخاب‌شده نامعتبر است." };
  }

  const trimmedDescription = draft.description.trim();
  if (trimmedDescription.length > DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: "توضیحات نمی‌تواند بیش از ۴۰۰۰ کاراکتر باشد." };
  }

  return {
    ok: true,
    value: {
      document_number: documentNumber,
      document_date: parsedDate.formatted,
      document_date_calendar: JALALI_DATE_CALENDAR,
      document_source: documentSource,
      classification_level: draft.classification_level,
      description: trimmedDescription || null,
    },
  };
}

/**
 * Produces non-blocking client guidance for 0-byte, >50 MB, or browser-untyped files
 * without usurping server-side `MAX_UPLOAD_SIZE_BYTES` (`413`) and real content (`415`) checks.
 */
export function inspectFileClientAdvisory(file: File): FileClientAdvisory | null {
  if (file.size === 0) {
    return {
      severity: "warning",
      message: "فایل انتخاب‌شده خالی (۰ بایت) است؛ سرور فایل‌های خالی یا نامعتبر را رد می‌کند.",
    };
  }
  if (file.size > DEFAULT_MAX_UPLOAD_BYTES) {
    return {
      severity: "warning",
      message: "حجم این فایل بیش از سقف پیش‌فرض ۵۰ مگابایت است و ممکن است با خطای ۴۱۳ رد شود.",
    };
  }
  if (!file.type.trim()) {
    return {
      severity: "info",
      message: "نوع فایل توسط مرورگر شناسایی نشد؛ نوع واقعی محتوا در سمت سرور بازرسی می‌شود.",
    };
  }
  return null;
}

export function isUnauthorizedError(err: unknown): err is ApiClientError {
  return err instanceof ApiClientError && err.status === 401;
}

export function isVersionConflictError(err: unknown): err is ApiClientError {
  return err instanceof ApiClientError && err.status === 409 && err.code === "VERSION_CONFLICT";
}

export function isFileRelatedServerError(err: unknown): boolean {
  return err instanceof ApiClientError && (err.status === 413 || err.status === 415);
}

/**
 * Resolves any API or network rejection into a safe Persian message without echoing
 * sensitive tokens or raw non-localized exception strings.
 */
export function resolveModalErrorMessage(err: unknown, fallbackMessage: string): string {
  if (err instanceof ApiClientError) {
    return err.persianMessage;
  }
  return fallbackMessage;
}
