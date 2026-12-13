import React, { useRef, useState } from "react";

import type { DocumentResponse, RecycleBinItemResponse } from "../api/client";
import {
  doesDocumentNumberMatchExact,
  isPurgeConfirmationSatisfied,
  MAX_LIFECYCLE_REASON_LENGTH,
  validateLifecycleReason,
  validateRestoreNote,
} from "../utils/documentLifecycle";
import { formatJalaliDateTimeFromIso } from "../utils/jalali";
import { isUnauthorizedError, resolveModalErrorMessage } from "../utils/modalValidation";
import { toPersianDigits } from "../utils/persian";
import { ClassificationBadge } from "./ClassificationBadge";
import { DarkModalShell } from "./DarkModalShell";
import { ErrorAlertIcon, RestoreIcon, TrashBinIcon } from "./WorkspaceIcons";

const DARK_TEXTAREA_CLASS =
  "min-h-[88px] w-full min-w-0 resize-y rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2 text-[12px] font-medium leading-relaxed text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring";

const DARK_INPUT_CLASS =
  "h-[38px] w-full min-w-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] font-medium text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring";

const InlineModalErrorAlert: React.FC<{ message: string; testId?: string }> = ({
  message,
  testId,
}) => (
  <div
    role="alert"
    data-testid={testId}
    className="flex min-w-0 items-start gap-2 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--vault-error-text)]"
  >
    <ErrorAlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-danger)]" />
    <span className="min-w-0 break-words font-medium">{message}</span>
  </div>
);

export interface SoftDeleteDocumentModalProps {
  document: DocumentResponse;
  onClose: () => void;
  onSubmit: (documentId: string, reason: string) => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Stage 1 Super-Admin-only dark RTL confirmation modal («انتقال سند به سطل بازیافت»).
 *
 * Enforces mandatory non-blank reason (`1..500` trimmed chars) client-side before issuing any
 * network request, uses `submitVariant="danger"` (never `.vault-cta-orange`), and preserves
 * typed input on `503 AUDIT_UNAVAILABLE` or API errors (`data-model.md` §7.3).
 */
export const SoftDeleteDocumentModal: React.FC<SoftDeleteDocumentModalProps> = ({
  document: doc,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const trimmedLength = reason.trim().length;
  const isOverLimit = trimmedLength > MAX_LIFECYCLE_REASON_LENGTH;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError(null);

    const validation = validateLifecycleReason(reason);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(doc.id, validation.value);
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setError(resolveModalErrorMessage(err, "خطا در انتقال سند به سطل بازیافت."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="انتقال سند به سطل بازیافت"
      title="انتقال سند به سطل بازیافت"
      testId="soft-delete-document-modal"
      headerIcon={
        <TrashBinIcon className="h-[18px] w-[18px] text-[var(--vault-semantic-danger)]" />
      }
      subtitle={
        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
          <span dir="ltr" className="tabular-cell truncate font-semibold text-[var(--vault-workspace-text-primary)]">
            {doc.document_number}
          </span>
          <span aria-hidden="true">•</span>
          <span className="truncate">{doc.document_source}</span>
        </p>
      }
      busy={submitting}
      submitVariant="danger"
      submitLabel="تأیید انتقال به سطل"
      submittingLabel="در حال انتقال به سطل..."
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      {/* Document Summary Card */}
      <div className="min-w-0 space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">شماره سند</span>
          <span dir="ltr" className="tabular-cell break-all font-semibold text-[var(--vault-workspace-text-primary)]">
            {doc.document_number}
          </span>
        </div>
        <div className="h-px w-full bg-[var(--vault-border-divider)]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">مرجع / مبدأ سند</span>
          <span className="min-w-0 break-words font-medium text-[var(--vault-workspace-text-secondary)]">
            {doc.document_source}
          </span>
        </div>
        <div className="h-px w-full bg-[var(--vault-border-divider)]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
            نسخه فعلی و طبقه‌بندی
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              dir="ltr"
              className="tabular-cell rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)]"
            >
              v{toPersianDigits(doc.current_version_number)}
            </span>
            <ClassificationBadge level={doc.classification_level} variant="dark" />
          </div>
        </div>
      </div>

      {/* Non-Alert Stage 1 Reversible-Isolation Explanation */}
      <div className="min-w-0 rounded-[10px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--vault-semantic-warning)]">
        این سند بلافاصله از فهرست اسناد فعال، جست‌وجو، بازرس سند و دانلود برای تمام کاربران پنهان
        می‌شود؛ اما سوابق پایگاه‌داده، تمام نسخه‌های تغییرناپذیر و فایل‌های ذخیره‌شده تا زمان
        بازیابی یا امحای دائمی در سطل بازیافت نگهداری خواهند شد.
      </div>

      {error && <InlineModalErrorAlert message={error} testId="soft-delete-modal-error" />}

      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="soft-delete-reason"
            className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            دلیل انتقال به سطل بازیافت *
          </label>
          <span
            dir="ltr"
            data-testid="soft-delete-reason-counter"
            className={`tabular-cell text-[11px] font-medium ${
              isOverLimit
                ? "text-[var(--vault-semantic-danger)]"
                : "text-[var(--vault-workspace-text-muted)]"
            }`}
          >
            {toPersianDigits(trimmedLength)} / {toPersianDigits(MAX_LIFECYCLE_REASON_LENGTH)}
          </span>
        </div>
        <textarea
          id="soft-delete-reason"
          required
          rows={3}
          placeholder="علت انتقال این سند به سطل بازیافت را برای ثبت در گزارش ممیزی وارد کنید..."
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) {
              setError(null);
            }
          }}
          className={DARK_TEXTAREA_CLASS}
        />
      </div>
    </DarkModalShell>
  );
};

export interface RestoreDocumentModalProps {
  item: RecycleBinItemResponse;
  onClose: () => void;
  onSubmit: (documentId: string, note: string | null) => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Super-Admin-only dark RTL Restore confirmation modal (`Q3 = A`, `data-model.md` §7.3).
 *
 * Uses the modal-only orange submit CTA («تأیید بازیابی») and supports an optional `<= 500`
 * restore note while preserving user input on `409` or `503 AUDIT_UNAVAILABLE`.
 */
export const RestoreDocumentModal: React.FC<RestoreDocumentModalProps> = ({
  item,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const trimmedLength = note.trim().length;
  const isOverLimit = trimmedLength > MAX_LIFECYCLE_REASON_LENGTH;
  const formattedDeletedAt = formatJalaliDateTimeFromIso(item.deleted_at, {
    persianDigits: true,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError(null);

    const validation = validateRestoreNote(note);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(item.id, validation.value);
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setError(resolveModalErrorMessage(err, "خطا در بازیابی سند از سطل بازیافت."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="بازیابی سند از سطل بازیافت"
      title="بازیابی سند از سطل بازیافت"
      testId="restore-document-modal"
      headerIcon={
        <RestoreIcon className="h-[18px] w-[18px] text-[var(--vault-accent-orange-start)]" />
      }
      subtitle={
        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
          <span dir="ltr" className="tabular-cell truncate font-semibold text-[var(--vault-workspace-text-primary)]">
            {item.document_number}
          </span>
          <span aria-hidden="true">•</span>
          <span className="truncate">پوشه مبدأ: {item.folder_name}</span>
        </p>
      }
      busy={submitting}
      submitVariant="orange"
      submitLabel="تأیید بازیابی"
      submittingLabel="در حال بازیابی..."
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      {/* Recycle Bin Item Summary */}
      <div className="min-w-0 space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">شماره سند</span>
          <span dir="ltr" className="tabular-cell break-all font-semibold text-[var(--vault-workspace-text-primary)]">
            {item.document_number}
          </span>
        </div>
        <div className="h-px w-full bg-[var(--vault-border-divider)]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">پوشه مبدأ</span>
          <span className="min-w-0 break-words font-medium text-[var(--vault-workspace-text-primary)]">
            {item.folder_name}
          </span>
        </div>
        {item.folder_path && (
          <div className="text-[11px] break-words text-[var(--vault-workspace-text-muted)]">
            مسیر زمان انتقال: {item.folder_path}
          </div>
        )}
        <div className="h-px w-full bg-[var(--vault-border-divider)]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
            تعداد نسخه‌ها و زمان انتقال
          </span>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--vault-workspace-text-secondary)]">
            <span className="tabular-cell font-semibold text-[var(--vault-workspace-text-primary)]">
              {toPersianDigits(item.version_count)} نسخه
            </span>
            <span aria-hidden="true">•</span>
            <span dir="ltr" className="tabular-cell">
              {formattedDeletedAt}
            </span>
          </div>
        </div>
      </div>

      {/* Non-Alert Q3 = A Info Note */}
      <div className="min-w-0 rounded-[10px] border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--vault-semantic-info)]">
        سند به‌صورت مستقیم به پوشه مبدأ بازگردانده می‌شود و برچسب‌های سیستمی نیاکان بر اساس
        موقعیت فعلی پوشه به‌صورت تراکنشی بازمحاسبه خواهند شد.
      </div>

      {error && <InlineModalErrorAlert message={error} testId="restore-modal-error" />}

      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="restore-note"
            className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            یادداشت بازیابی (اختیاری)
          </label>
          <span
            dir="ltr"
            data-testid="restore-note-counter"
            className={`tabular-cell text-[11px] font-medium ${
              isOverLimit
                ? "text-[var(--vault-semantic-danger)]"
                : "text-[var(--vault-workspace-text-muted)]"
            }`}
          >
            {toPersianDigits(trimmedLength)} / {toPersianDigits(MAX_LIFECYCLE_REASON_LENGTH)}
          </span>
        </div>
        <textarea
          id="restore-note"
          rows={3}
          placeholder="توضیح اختیاری جهت ثبت در گزارش ممیزی بازیابی..."
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (error) {
              setError(null);
            }
          }}
          className={DARK_TEXTAREA_CLASS}
        />
      </div>
    </DarkModalShell>
  );
};

export interface PermanentPurgeDocumentModalProps {
  item: RecycleBinItemResponse;
  onClose: () => void;
  onSubmit: (
    documentId: string,
    payload: { reason: string; confirm_document_number: string },
  ) => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Stage 2 Super-Admin-only dark RTL permanent-purge confirmation modal (`Q1 = A`, `data-model.md` §7.3).
 *
 * Immediately eligible after Stage 1, strictly gated by dual confirmation + mandatory reason:
 * 1. Exact trimmed `document_number` input (no case-folding, no substring acceptance).
 * 2. Irreversible-destruction acknowledgement checkbox.
 * 3. Non-blank purge reason (`1..500` trimmed characters).
 * Keeps submit disabled via `DarkModalShell` `submitDisabled` until all 3 conditions hold,
 * uses `submitVariant="danger"` (zero `.vault-cta-orange`), and preserves all user inputs on errors.
 */
export const PermanentPurgeDocumentModal: React.FC<PermanentPurgeDocumentModalProps> = ({
  item,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const [typedNumber, setTypedNumber] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const trimmedReasonLength = reason.trim().length;
  const isReasonOverLimit = trimmedReasonLength > MAX_LIFECYCLE_REASON_LENGTH;
  const isExactNumberMatch = doesDocumentNumberMatchExact(typedNumber, item.document_number);
  const canSubmit = isPurgeConfirmationSatisfied({
    typedNumber,
    expectedNumber: item.document_number,
    acknowledged,
    reason,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setError(null);

    if (!isExactNumberMatch) {
      setError("شماره سند تایپ‌شده باید دقیقاً با شماره سند مورد نظر مطابقت داشته باشد.");
      return;
    }
    if (!acknowledged) {
      setError("تأیید برگشت‌ناپذیر بودن امحای دائمی الزامی است.");
      return;
    }
    const reasonValidation = validateLifecycleReason(reason);
    if (!reasonValidation.ok) {
      setError(reasonValidation.error);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(item.id, {
        reason: reasonValidation.value,
        confirm_document_number: typedNumber.trim(),
      });
      onClose();
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      setError(resolveModalErrorMessage(err, "خطا در امحای دائمی سند."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="امحای دائمی سند"
      title="امحای دائمی سند"
      testId="permanent-purge-document-modal"
      headerIcon={
        <TrashBinIcon className="h-[18px] w-[18px] text-[var(--vault-semantic-danger)]" />
      }
      subtitle={
        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
          <span dir="ltr" className="tabular-cell truncate font-semibold text-[var(--vault-workspace-text-primary)]">
            {item.document_number}
          </span>
          <span aria-hidden="true">•</span>
          <span className="tabular-cell">{toPersianDigits(item.version_count)} نسخه</span>
        </p>
      }
      busy={submitting}
      submitVariant="danger"
      submitDisabled={!canSubmit}
      submitLabel="امحای دائمی نهایی"
      submittingLabel="در حال امحای دائمی..."
      onSubmit={handleSubmit}
      onClose={onClose}
    >
      {/* Static Irreversible Disposal Notice (non-alert) */}
      <div className="min-w-0 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--vault-error-text)]">
        <strong className="font-bold text-[var(--vault-semantic-danger)]">هشدار برگشت‌ناپذیر: </strong>
        امحای دائمی، رکورد سند، تمام{" "}
        <span className="tabular-cell font-bold">{toPersianDigits(item.version_count)}</span> نسخه
        تغییرناپذیر، برچسب‌های سیستمی و فایل‌های فیزیکی اختصاصی آن را برای همیشه پاک می‌کند. تمام
        سوابق ممیزی در گزارش‌های تغییرناپذیر سامانه محفوظ باقی می‌مانند.
      </div>

      {/* Document Identity Summary */}
      <div className="min-w-0 space-y-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-3 text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">
            شماره دقیق سند برای تأیید
          </span>
          <code
            dir="ltr"
            data-testid="purge-expected-document-number"
            className="tabular-cell select-all break-all rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2 py-0.5 font-mono text-[12px] font-bold text-[var(--vault-workspace-text-primary)]"
          >
            {item.document_number}
          </code>
        </div>
        <div className="h-px w-full bg-[var(--vault-border-divider)]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--vault-workspace-text-muted)]">مرجع و طبقه‌بندی</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 break-words text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
              {item.document_source}
            </span>
            <ClassificationBadge level={item.classification_level} variant="dark" />
          </div>
        </div>
      </div>

      {error && <InlineModalErrorAlert message={error} testId="permanent-purge-modal-error" />}

      {/* Dual Confirmation 1: Exact Document Number */}
      <div className="min-w-0 space-y-1.5">
        <label
          htmlFor="purge-confirm-document-number"
          className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        >
          شماره سند را برای تأیید تایپ کنید *
        </label>
        <input
          id="purge-confirm-document-number"
          type="text"
          dir="ltr"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder={item.document_number}
          value={typedNumber}
          onChange={(e) => {
            setTypedNumber(e.target.value);
            if (error) {
              setError(null);
            }
          }}
          className={`tabular-cell ${DARK_INPUT_CLASS}`}
        />
        <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
          تطابق دقیق با حساسیت به حروف بزرگ و کوچک الزامی است (تطابق جزئی پذیرفته نمی‌شود).
        </p>
      </div>

      {/* Dual Confirmation 2: Irreversible Acknowledgement Checkbox */}
      <label
        htmlFor="purge-acknowledge-checkbox"
        className="flex min-w-0 cursor-pointer items-start gap-2.5 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--vault-workspace-text-primary)]"
      >
        <input
          id="purge-acknowledge-checkbox"
          type="checkbox"
          checked={acknowledged}
          onChange={(e) => {
            setAcknowledged(e.target.checked);
            if (error) {
              setError(null);
            }
          }}
          className="mt-1 h-4 w-4 shrink-0 rounded border-[var(--vault-border-checkbox)] bg-[var(--vault-surface-input)] accent-[var(--vault-semantic-danger)] vault-focus-ring"
        />
        <span className="min-w-0 break-words">
          می‌پذیرم که امحای دائمی این سند و تمام نسخه‌های آن برگشت‌ناپذیر است و قابل بازیابی
          نخواهد بود.
        </span>
      </label>

      {/* Mandatory Purge Reason */}
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="purge-reason"
            className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
          >
            دلیل امحای دائمی *
          </label>
          <span
            dir="ltr"
            data-testid="purge-reason-counter"
            className={`tabular-cell text-[11px] font-medium ${
              isReasonOverLimit
                ? "text-[var(--vault-semantic-danger)]"
                : "text-[var(--vault-workspace-text-muted)]"
            }`}
          >
            {toPersianDigits(trimmedReasonLength)} / {toPersianDigits(MAX_LIFECYCLE_REASON_LENGTH)}
          </span>
        </div>
        <textarea
          id="purge-reason"
          required
          rows={3}
          placeholder="مستند یا دلیل اداری امحای دائمی را برای ثبت تغییرناپذیر در ممیزی وارد کنید..."
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) {
              setError(null);
            }
          }}
          className={DARK_TEXTAREA_CLASS}
        />
      </div>
    </DarkModalShell>
  );
};
