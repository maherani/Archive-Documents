import React, { useEffect, useMemo, useRef, useState } from "react";

import type {
  DocumentResponse,
  DocumentVersionResponse,
  MeResponse,
} from "../api/client";
import {
  copyTextSafely,
  formatPersianFileSize,
  formatUploaderIdentity,
} from "../utils/inspectorFormatters";
import {
  formatJalaliDateFromIso,
  formatJalaliDateTimeFromIso,
} from "../utils/jalali";
import { toPersianDigits } from "../utils/persian";
import { canManageDocumentLifecycle } from "../utils/documentLifecycle";
import { computeInspectorCapabilities } from "../utils/vaultPermissions";
import { ClassificationBadge } from "./ClassificationBadge";
import { SystemTagChips } from "./SystemTagChips";
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  EditMetadataIcon,
  ErrorAlertIcon,
  EyeReadOnlyIcon,
  FileDocIcon,
  FolderIcon,
  InboxEmptyIcon,
  LockIcon,
  RefreshIcon,
  SpinnerIcon,
  TrashBinIcon,
} from "./WorkspaceIcons";

export type InspectorTab = "details" | "versions";
export type InspectorDownloadTarget = "current" | string | null;

export interface DocumentInspectorDrawerProps {
  document: DocumentResponse;
  me: MeResponse;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  versions: readonly DocumentVersionResponse[];
  versionsLoading: boolean;
  versionsError: string | null;
  onRetryVersions: () => void;
  folderPath: string;
  downloadingTarget: InspectorDownloadTarget;
  actionError: string | null;
  actionSuccess: string | null;
  onDismissFeedback?: () => void;
  hasStackedModal?: boolean;
  onClose: () => void;
  onDownloadCurrent: (documentId: string) => Promise<void>;
  onDownloadVersion: (documentId: string, versionId: string) => Promise<void>;
  onOpenNewVersion?: (doc: DocumentResponse) => void;
  onOpenMetadataEdit?: (doc: DocumentResponse) => void;
  onRequestSoftDelete?: (doc: DocumentResponse) => void;
  onSelectTag?: (tag: string) => void;
}

/**
 * Dark RTL two-tab slide-over Document Inspector & Version History Drawer (Slice 3).
 *
 * Design & regression contracts:
 * - Consumes exclusively the 36 existing `Vault Dark Tokens` (zero new CSS variables).
 * - Conditionally mounted at `z-40` so bridged Slice 4 modals (`z-50`) stack cleanly above.
 * - Preserves `role="dialog"`, `aria-modal="true"`, `aria-label="تاریخچه نسخه‌های سند"`,
 *   and close button accessible name `"بستن"` for 100% compatibility with existing tests.
 * - Suppresses `Escape` and backdrop dismissal while a child modal is stacked (`hasStackedModal`),
 *   and restores keyboard focus safely on unmount even if the originating table row re-rendered.
 */
export const DocumentInspectorDrawer: React.FC<DocumentInspectorDrawerProps> = ({
  document: doc,
  me,
  activeTab,
  onTabChange,
  versions,
  versionsLoading,
  versionsError,
  onRetryVersions,
  folderPath,
  downloadingTarget,
  actionError,
  actionSuccess,
  onDismissFeedback,
  hasStackedModal = false,
  onClose,
  onDownloadCurrent,
  onDownloadVersion,
  onOpenNewVersion,
  onOpenMetadataEdit,
  onRequestSoftDelete,
  onSelectTag,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [clipboardWarning, setClipboardWarning] = useState<string | null>(null);

  const copyTimerRef = useRef<number | null>(null);
  const detailsTabRef = useRef<HTMLButtonElement | null>(null);
  const versionsTabRef = useRef<HTMLButtonElement | null>(null);

  // Capture triggering control on mount and restore focus safely on unmount.
  useEffect(() => {
    const activeEl =
      window.document.activeElement instanceof HTMLElement
        ? window.document.activeElement
        : null;
    const triggerId = activeEl?.getAttribute("data-inspector-trigger-id") ?? null;

    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (activeEl && activeEl.isConnected) {
        activeEl.focus();
      } else if (triggerId) {
        const escaped =
          typeof CSS !== "undefined" && typeof CSS.escape === "function"
            ? CSS.escape(triggerId)
            : triggerId.replace(/"/g, '\\"');
        const fallback = window.document.querySelector<HTMLElement>(
          `[data-inspector-trigger-id="${escaped}"]`,
        );
        fallback?.focus();
      }
    };
  }, []);

  // Reset transient copy feedback whenever the inspected document changes.
  useEffect(() => {
    setCopiedKey(null);
    setClipboardWarning(null);
  }, [doc.id]);

  // Dismiss via Escape strictly when no Slice 4 child modal is stacked on top.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !hasStackedModal) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasStackedModal, onClose]);

  const capabilities = useMemo(
    () => computeInspectorCapabilities(me, doc),
    [me, doc],
  );
  const canManageLifecycle = canManageDocumentLifecycle(me);

  const documentUploader = useMemo(
    () => formatUploaderIdentity(doc.uploaded_by, me.user.id),
    [doc.uploaded_by, me.user.id],
  );

  const latestVersion = useMemo(
    () =>
      versions.find(
        (ver) =>
          ver.id === doc.latest_version_id ||
          ver.version_number === doc.current_version_number,
      ) ??
      versions[0] ??
      null,
    [versions, doc.latest_version_id, doc.current_version_number],
  );

  const formattedDocDate = toPersianDigits(
    doc.document_date_jalali || formatJalaliDateFromIso(doc.document_date),
  );
  const formattedCreatedAt = formatJalaliDateTimeFromIso(doc.created_at, {
    persianDigits: true,
  });
  const formattedUpdatedAt = formatJalaliDateTimeFromIso(doc.updated_at, {
    persianDigits: true,
  });

  const handleCopy = async (key: string, value: string) => {
    setClipboardWarning(null);
    const ok = await copyTextSafely(value);
    if (!ok) {
      setCopiedKey(null);
      setClipboardWarning(
        "امکان کپی خودکار در این مرورگر فعال نیست؛ لطفاً مقدار مورد نظر را به‌صورت دستی انتخاب کنید.",
      );
      return;
    }

    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2000);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const nextTab: InspectorTab = activeTab === "details" ? "versions" : "details";
      onTabChange(nextTab);
      if (nextTab === "details") {
        detailsTabRef.current?.focus();
      } else {
        versionsTabRef.current?.focus();
      }
    } else if (event.key === "Home") {
      event.preventDefault();
      onTabChange("details");
      detailsTabRef.current?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      onTabChange("versions");
      versionsTabRef.current?.focus();
    }
  };

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!hasStackedModal && event.target === event.currentTarget) {
      onClose();
    }
  };

  const versionCountLabel = versionsLoading
    ? "…"
    : versionsError && versions.length === 0
      ? null
      : toPersianDigits(versions.length);

  const isDownloadingCurrent = downloadingTarget === "current";
  const SKELETON_CARD_INDICES = [0, 1, 2] as const;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تاریخچه نسخه‌های سند"
      data-testid="document-inspector-backdrop"
      onClick={handleBackdropClick}
      className="fixed inset-0 z-40 flex justify-end bg-[#050609]/64"
    >
      <div
        data-testid="document-inspector-panel"
        className="flex h-full w-full flex-col overflow-x-hidden bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-primary)] sm:w-[480px] sm:max-w-[480px] sm:border-r sm:border-[var(--vault-border-divider)] sm:shadow-[16px_0_40px_rgba(0,0,0,0.58)]"
      >
        {/* Sticky Uncluttered Drawer Header (Locked nodes 42:134, 43:23) */}
        <header className="shrink-0 border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-[14px] pt-[12px] pb-[11px] sm:px-[20px] sm:pt-[16px] sm:pb-[14px]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-[8px] sm:gap-[10px]">
              <span className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] sm:h-[38px] sm:w-[38px] sm:rounded-[10px]">
                <FileDocIcon className="h-[16px] w-[16px] sm:h-[18px] sm:w-[18px]" />
              </span>

              <div className="min-w-0 space-y-[4px]">
                <div className="flex flex-wrap items-center gap-[6px]">
                  <h2
                    dir="ltr"
                    title={doc.document_number}
                    className="tabular-cell max-w-[175px] truncate text-[13px] font-bold leading-snug text-[var(--vault-workspace-text-primary)] sm:max-w-[210px] sm:text-[15px]"
                  >
                    {doc.document_number}
                  </h2>

                  <button
                    type="button"
                    aria-label="کپی سریع شماره سند"
                    title={
                      copiedKey === "header-doc-number"
                        ? "کپی شد"
                        : "کپی شماره سند"
                    }
                    onClick={() => void handleCopy("header-doc-number", doc.document_number)}
                    className={`inline-flex items-center justify-center rounded-[6px] border px-[6px] py-[4px] transition vault-focus-ring ${
                      copiedKey === "header-doc-number"
                        ? "border-[var(--vault-semantic-success)] bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                        : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)]"
                    }`}
                  >
                    {copiedKey === "header-doc-number" ? (
                      <CheckIcon className="h-[12px] w-[12px]" />
                    ) : (
                      <CopyIcon className="h-[12px] w-[12px]" />
                    )}
                  </button>

                  <span
                    dir="ltr"
                    title={`نسخه فعلی ${toPersianDigits(doc.current_version_number)}`}
                    className="tabular-cell inline-flex shrink-0 items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[6px] py-[2px] text-[10px] font-semibold text-[var(--vault-workspace-text-primary)] sm:px-[7px] sm:text-[11px]"
                  >
                    v{toPersianDigits(doc.current_version_number)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-[5px] sm:gap-[6px]">
                  <ClassificationBadge level={doc.classification_level} variant="dark" />
                  <span
                    data-testid="inspector-permission-badge"
                    className={
                      capabilities.permissionBadgeTone === "info"
                        ? "inline-flex items-center gap-1 rounded-full bg-[var(--vault-semantic-info-tint)] px-[8px] py-[2px] text-[10px] font-semibold text-[var(--vault-semantic-info)]"
                        : "inline-flex items-center gap-1 rounded-full border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[2px] text-[10px] font-semibold text-[var(--vault-workspace-text-secondary)]"
                    }
                  >
                    {capabilities.isReadOnly && (
                      <EyeReadOnlyIcon className="h-[11px] w-[11px] shrink-0" />
                    )}
                    <span>{capabilities.permissionBadgeLabel}</span>
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex shrink-0 items-center gap-[4px] rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[5px] text-[11px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] sm:gap-[5px] sm:px-[10px] sm:py-[6px] vault-focus-ring"
            >
              <CloseIcon className="h-[12px] w-[12px] sm:h-[13px] sm:w-[13px]" />
              <span>بستن</span>
            </button>
          </div>
        </header>

        {/* Accessible Two-Tab Underline Navigation (Locked nodes 42:162, 43:47) */}
        <div
          role="tablist"
          aria-label="بخش‌های بازرس سند"
          className="flex shrink-0 items-end gap-[18px] border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-[14px] sm:gap-[22px] sm:px-[20px]"
        >
          <button
            ref={detailsTabRef}
            id="inspector-tab-details"
            type="button"
            role="tab"
            aria-selected={activeTab === "details"}
            aria-controls="inspector-panel-details"
            tabIndex={activeTab === "details" ? 0 : -1}
            onClick={() => onTabChange("details")}
            onKeyDown={handleTabKeyDown}
            className="flex flex-col items-center gap-[8px] pt-[9px] transition sm:gap-[9px] sm:pt-[10px] vault-focus-ring"
          >
            <span
              className={`whitespace-nowrap text-[12px] sm:text-[13px] ${
                activeTab === "details"
                  ? "font-semibold text-[var(--vault-workspace-text-primary)]"
                  : "font-medium text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
              }`}
            >
              مشخصات و فراداده
            </span>
            <span
              data-testid="inspector-tab-details-underline"
              aria-hidden="true"
              className={`h-[2px] w-full rounded-[1px] ${
                activeTab === "details"
                  ? "bg-[var(--vault-accent-orange-start)]"
                  : "bg-transparent"
              }`}
            />
          </button>

          <button
            ref={versionsTabRef}
            id="inspector-tab-versions"
            type="button"
            role="tab"
            aria-selected={activeTab === "versions"}
            aria-controls="inspector-panel-versions"
            tabIndex={activeTab === "versions" ? 0 : -1}
            onClick={() => onTabChange("versions")}
            onKeyDown={handleTabKeyDown}
            className="flex flex-col items-center gap-[8px] pt-[9px] transition sm:gap-[9px] sm:pt-[10px] vault-focus-ring"
          >
            <span className="flex items-center gap-[6px]">
              <span
                className={`whitespace-nowrap text-[12px] sm:text-[13px] ${
                  activeTab === "versions"
                    ? "font-semibold text-[var(--vault-workspace-text-primary)]"
                    : "font-medium text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
                }`}
              >
                تاریخچه نسخه‌ها
              </span>
              {versionCountLabel !== null && (
                <span
                  aria-hidden="true"
                  data-testid="inspector-versions-count-pill"
                  className={`tabular-cell inline-flex items-center justify-center rounded-full px-[6px] py-px text-[10px] font-semibold ${
                    activeTab === "versions"
                      ? "bg-[var(--vault-accent-orange-tint-12)] text-[var(--vault-accent-orange-start)]"
                      : "bg-[var(--vault-surface-active-pill)] text-[var(--vault-workspace-text-secondary)]"
                  }`}
                >
                  {versionCountLabel}
                </span>
              )}
            </span>
            <span
              data-testid="inspector-tab-versions-underline"
              aria-hidden="true"
              className={`h-[2px] w-full rounded-[1px] ${
                activeTab === "versions"
                  ? "bg-[var(--vault-accent-orange-start)]"
                  : "bg-transparent"
              }`}
            />
          </button>
        </div>

        {/* Scrollable Active TabPanel Area */}
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[14px] py-[12px] sm:px-[20px] sm:py-[18px]">
          {clipboardWarning && (
            <div
              role="status"
              data-testid="inspector-clipboard-warning"
              className="mb-[12px] rounded-[10px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-[12px] py-[9px] text-[11px] leading-[17px] text-[var(--vault-semantic-warning)]"
            >
              {clipboardWarning}
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              data-testid="inspector-action-error"
              className="mb-[12px] flex items-start justify-between gap-[10px] rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-[12px] py-[10px] text-[11px] leading-[17px] text-[var(--vault-error-text)]"
            >
              <div className="flex min-w-0 items-start gap-[8px]">
                <ErrorAlertIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--vault-semantic-danger)]" />
                <span className="min-w-0 break-words font-medium">{actionError}</span>
              </div>
              {onDismissFeedback && (
                <button
                  type="button"
                  aria-label="بستن اعلان"
                  onClick={onDismissFeedback}
                  className="shrink-0 rounded p-0.5 text-[var(--vault-error-text)] hover:bg-black/20 vault-focus-ring"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {actionSuccess && (
            <div
              role="status"
              data-testid="inspector-action-success"
              className="mb-[12px] flex items-start justify-between gap-2 rounded-[10px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-[12px] py-[10px] text-[11px] leading-[17px] text-[var(--vault-semantic-success)]"
            >
              <span>{actionSuccess}</span>
              {onDismissFeedback && (
                <button
                  type="button"
                  aria-label="بستن اعلان"
                  onClick={onDismissFeedback}
                  className="shrink-0 rounded p-0.5 text-[var(--vault-semantic-success)] hover:bg-black/20 vault-focus-ring"
                >
                  <CloseIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {activeTab === "details" ? (
            <div
              id="inspector-panel-details"
              role="tabpanel"
              aria-labelledby="inspector-tab-details"
              className="flex flex-col gap-[12px]"
            >
              {/* Card 1: Core Document Metadata (Locked node 42:173) */}
              <section
                aria-label="مشخصات اصلی سند"
                className="flex flex-col gap-[10px] rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-[14px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    شماره سند
                  </span>
                  <div className="flex min-w-0 items-center gap-[6px]">
                    <span
                      dir="ltr"
                      title={doc.document_number}
                      className="tabular-cell truncate text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
                    >
                      {doc.document_number}
                    </span>
                    <button
                      type="button"
                      aria-label="کپی شماره سند"
                      onClick={() => void handleCopy("doc-number", doc.document_number)}
                      className={`inline-flex shrink-0 items-center gap-[4px] rounded-[6px] border px-[7px] py-[3px] text-[10px] font-medium transition vault-focus-ring ${
                        copiedKey === "doc-number"
                          ? "border-[var(--vault-semantic-success)] bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                          : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
                      }`}
                    >
                      {copiedKey === "doc-number" ? (
                        <>
                          <CheckIcon className="h-[11px] w-[11px]" />
                          <span>کپی شد</span>
                        </>
                      ) : (
                        <>
                          <CopyIcon className="h-[11px] w-[11px]" />
                          <span>کپی</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    مبدأ / مرجع سند
                  </span>
                  <span
                    title={doc.document_source}
                    className="min-w-0 truncate text-left text-[12px] font-medium text-[var(--vault-workspace-text-primary)]"
                  >
                    {doc.document_source}
                  </span>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    تاریخ سند (شمسی)
                  </span>
                  <span
                    dir="ltr"
                    className="tabular-cell text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
                  >
                    {formattedDocDate}
                  </span>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    نسخه فعلی
                  </span>
                  <span className="tabular-cell inline-flex items-center rounded-full bg-[var(--vault-semantic-success-tint)] px-[8px] py-[2px] text-[11px] font-semibold text-[var(--vault-semantic-success)]">
                    <span dir="ltr">v{toPersianDigits(doc.current_version_number)}</span>
                    <span className="mx-1">—</span>
                    <span>آخرین نسخه ثبت‌شده</span>
                  </span>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    تاریخ ثبت و آخرین بروزرسانی
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
                    <span dir="ltr" className="tabular-cell">
                      {formattedUpdatedAt}
                    </span>
                    <span aria-hidden="true">•</span>
                    <span>ثبت</span>
                    <span dir="ltr" className="tabular-cell">
                      {formattedCreatedAt}
                    </span>
                  </div>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    بارگذارنده
                  </span>
                  {documentUploader.isCurrentUser ? (
                    <span
                      data-testid="inspector-doc-uploader"
                      className="inline-flex items-center rounded-full bg-[var(--vault-semantic-info-tint)] px-[9px] py-[2px] text-[11px] font-semibold text-[var(--vault-semantic-info)]"
                    >
                      {documentUploader.primaryLabel}
                    </span>
                  ) : (
                    <div
                      data-testid="inspector-doc-uploader"
                      className="flex items-center gap-[6px]"
                    >
                      <span
                        dir="ltr"
                        title="شناسه کوتاه کاربر بارگذارنده"
                        className="tabular-cell font-mono text-[12px] font-medium text-[var(--vault-workspace-text-muted)]"
                      >
                        {documentUploader.primaryLabel}
                      </span>
                      {documentUploader.copyableFullId && (
                        <button
                          type="button"
                          aria-label="کپی شناسه بارگذارنده"
                          onClick={() =>
                            void handleCopy("doc-uploader", documentUploader.copyableFullId!)
                          }
                          className={`inline-flex items-center gap-[4px] rounded-[6px] border px-[7px] py-[3px] text-[10px] font-medium transition vault-focus-ring ${
                            copiedKey === "doc-uploader"
                              ? "border-[var(--vault-semantic-success)] bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                              : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
                          }`}
                        >
                          {copiedKey === "doc-uploader" ? (
                            <>
                              <CheckIcon className="h-[10px] w-[10px]" />
                              <span>کپی شد</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-[10px] w-[10px]" />
                              <span>کپی شناسه</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* Card 2: Folder Path & Locked System Tags (Locked node 42:205) */}
              <section
                aria-label="مسیر پوشه و برچسب‌های سیستمی"
                className="flex flex-col gap-[10px] rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-[14px]"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    مسیر پوشه
                  </div>
                  <div className="flex items-center gap-[7px] text-[12px] font-medium text-[var(--vault-workspace-text-primary)]">
                    <FolderIcon className="h-[14px] w-[14px] shrink-0 text-[var(--vault-workspace-text-secondary)]" />
                    <span data-testid="inspector-folder-path" className="min-w-0 break-words">
                      {folderPath}
                    </span>
                  </div>
                </div>

                <div className="h-px w-full bg-[var(--vault-border-divider)]" />

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                    برچسب‌های سیستمی (قفل‌شده و فقط‌خواندنی)
                  </div>
                  <SystemTagChips
                    tags={doc.system_tags}
                    onSelectTag={onSelectTag}
                    variant="dark"
                  />
                </div>
              </section>

              {/* Card 3: Latest File Summary derived from already-fetched versions (Locked node 42:229) */}
              <section
                aria-label="فایل نسخه جاری"
                className="flex flex-col gap-[8px] rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-[14px]"
              >
                <div className="text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                  فایل نسخه جاری (<span dir="ltr" className="tabular-cell">v{toPersianDigits(doc.current_version_number)}</span>)
                </div>

                {versionsLoading ? (
                  <div className="space-y-2" aria-busy="true">
                    <div className="vault-skeleton-shimmer h-3.5 w-3/4 rounded" />
                    <div className="vault-skeleton-shimmer h-3 w-1/2 rounded" />
                  </div>
                ) : latestVersion ? (
                  (() => {
                    const size = formatPersianFileSize(latestVersion.size_bytes);
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            dir="ltr"
                            title={latestVersion.original_filename}
                            className="min-w-0 truncate text-right text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
                          >
                            {latestVersion.original_filename}
                          </span>
                          <span
                            title={size.exactBytes}
                            className="tabular-cell shrink-0 rounded-[6px] bg-[var(--vault-surface-active-pill)] px-[7px] py-[2px] text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]"
                          >
                            {size.readable}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-[8px] text-[11px] text-[var(--vault-workspace-text-muted)]">
                          <span dir="ltr" className="font-mono">
                            {latestVersion.detected_content_type}
                          </span>
                          <span aria-hidden="true">•</span>
                          <span className="tabular-cell">{size.exactBytes}</span>
                          <span aria-hidden="true">•</span>
                          <span>راستی‌آزمایی SHA-256</span>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
                    اطلاعات فایل نسخه جاری پس از دریافت تاریخچه نسخه‌ها نمایش داده می‌شود.
                  </p>
                )}
              </section>

              {/* Card 4: Description & Informational Classification Note (Locked node 42:236) */}
              <section
                aria-label="توضیحات سند"
                className="flex flex-col gap-[6px] rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-[14px]"
              >
                <div className="text-[11px] font-medium text-[var(--vault-workspace-text-muted)]">
                  توضیحات
                </div>
                {doc.description && doc.description.trim().length > 0 ? (
                  <p className="whitespace-pre-wrap break-words text-[12px] leading-[20px] text-[var(--vault-workspace-text-secondary)]">
                    {doc.description}
                  </p>
                ) : (
                  <p className="text-[12px] leading-[20px] text-[var(--vault-workspace-text-muted)]">
                    توضیحی ثبت نشده است
                  </p>
                )}
                <div className="mt-1 border-t border-[var(--vault-border-divider)] pt-2 text-[10px] text-[var(--vault-workspace-text-muted)]">
                  سطح طبقه‌بندی صرفاً برچسب اطلاع‌رسانی و قابل جست‌وجو است و محدودکننده دسترسی نیست.
                </div>
              </section>

              {/* Conditional RBAC Metadata Edit Action or Read-Only Notice (Locked nodes 42:239, 43:246) */}
              {capabilities.canEditMetadata && onOpenMetadataEdit && (
                <button
                  type="button"
                  data-testid="inspector-edit-metadata-btn"
                  onClick={() => onOpenMetadataEdit(doc)}
                  className="flex w-full items-center justify-center gap-[7px] rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[14px] py-[9px] text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:border-[#F59E0B]/40 hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
                >
                  <EditMetadataIcon className="h-[14px] w-[14px] text-[var(--vault-semantic-warning)]" />
                  <span>ویرایش فراداده</span>
                </button>
              )}

              {/* Slice 7 Super-Admin-Only Stage 1 Trigger (secondary danger-tint, never orange) */}
              {canManageLifecycle && onRequestSoftDelete && (
                <button
                  type="button"
                  data-testid="inspector-soft-delete-btn"
                  onClick={() => onRequestSoftDelete(doc)}
                  className="flex w-full items-center justify-center gap-[7px] rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-semantic-danger-tint)] px-[14px] py-[9px] text-[12px] font-semibold text-[var(--vault-semantic-danger)] transition hover:border-[var(--vault-semantic-danger)]/50 vault-focus-ring"
                >
                  <TrashBinIcon className="h-[14px] w-[14px] shrink-0 text-[var(--vault-semantic-danger)]" />
                  <span>انتقال به سطل بازیافت</span>
                </button>
              )}

              {capabilities.isReadOnly && (
                <div
                  data-testid="inspector-readonly-notice"
                  className="flex items-center gap-[8px] rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-[12px] py-[10px] text-[11px] leading-[17px] text-[var(--vault-workspace-text-muted)]"
                >
                  <EyeReadOnlyIcon className="h-[14px] w-[14px] shrink-0" />
                  <span className="min-w-0 break-words">
                    دسترسی شما روی این سند فقط‌خواندنی (READ) است؛ ویرایش و ثبت نسخه جدید مجاز نیست.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div
              id="inspector-panel-versions"
              role="tabpanel"
              aria-labelledby="inspector-tab-versions"
              className="flex flex-col gap-[10px] sm:gap-[12px]"
            >
              {/* Immutability Header Strip (Locked nodes 43:58, 43:298) */}
              <div className="flex items-center gap-[6px] text-[10px] font-medium text-[var(--vault-workspace-text-muted)] sm:text-[11px]">
                <LockIcon className="h-[11px] w-[11px] shrink-0" />
                <span>نسخه‌های تغییرناپذیر • راستی‌آزمایی پیش‌ازارسال SHA-256</span>
              </div>

              {versionsLoading ? (
                <div
                  data-testid="inspector-versions-skeleton"
                  aria-busy="true"
                  aria-label="در حال دریافت تاریخچه نسخه‌ها"
                  className="flex flex-col gap-[10px]"
                >
                  {SKELETON_CARD_INDICES.map((idx) => (
                    <div
                      key={`inspector-skeleton-${idx}`}
                      data-testid="inspector-skeleton-card"
                      className="flex items-stretch gap-[8px] sm:gap-[10px]"
                    >
                      <div
                        aria-hidden="true"
                        className="flex w-[16px] shrink-0 flex-col items-center pt-[16px]"
                      >
                        <span className="h-[8px] w-[8px] shrink-0 rounded-full bg-[var(--vault-border-divider)]" />
                        {idx < SKELETON_CARD_INDICES.length - 1 && (
                          <span className="mt-1.5 w-px flex-1 bg-[var(--vault-border-divider)]" />
                        )}
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-[8px] rounded-[11px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[14px] py-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-[6px]">
                            <div className="vault-skeleton-shimmer h-[18px] w-[34px] rounded-[6px]" />
                            {idx === 0 && (
                              <div className="vault-skeleton-shimmer h-[18px] w-[60px] rounded-full" />
                            )}
                          </div>
                          <div className="vault-skeleton-shimmer h-[11px] w-[96px] rounded-[4px]" />
                        </div>
                        <div className="vault-skeleton-shimmer h-[13px] w-3/4 rounded-[4px]" />
                        <div className="flex items-center justify-between gap-2">
                          <div className="vault-skeleton-shimmer h-[10px] w-[130px] rounded-[4px]" />
                          <div className="vault-skeleton-shimmer h-[10px] w-[52px] rounded-[4px]" />
                        </div>
                        <div className="vault-skeleton-shimmer h-[26px] w-full rounded-[7px]" />
                        <div className="vault-skeleton-shimmer h-[28px] w-full rounded-[8px]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : versionsError ? (
                <div
                  role="alert"
                  data-testid="inspector-versions-error"
                  className="flex flex-col items-center gap-[10px] rounded-[12px] border border-[var(--vault-error-border)] bg-[var(--vault-workspace-canvas)] p-[18px] text-center"
                >
                  <div className="flex h-[40px] w-[40px] items-center justify-center rounded-[12px] border border-[var(--vault-semantic-danger)] bg-[var(--vault-semantic-danger-tint)] text-[var(--vault-semantic-danger)]">
                    <ErrorAlertIcon className="h-[20px] w-[20px]" />
                  </div>
                  <h3 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                    خطا در دریافت تاریخچه نسخه‌ها
                  </h3>
                  <p className="max-w-full break-words text-[11px] leading-[18px] text-[var(--vault-workspace-text-secondary)]">
                    {versionsError}
                  </p>
                  <button
                    type="button"
                    onClick={onRetryVersions}
                    className="inline-flex items-center gap-[6px] rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[16px] py-[8px] text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
                  >
                    <RefreshIcon className="h-[14px] w-[14px]" />
                    <span>تلاش مجدد</span>
                  </button>
                </div>
              ) : versions.length === 0 ? (
                <div
                  data-testid="inspector-versions-empty"
                  className="flex items-center gap-[10px] rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[16px] py-[16px]"
                >
                  <div className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-muted)]">
                    <InboxEmptyIcon className="h-[18px] w-[18px]" />
                  </div>
                  <div className="min-w-0 space-y-0.5 text-right">
                    <p className="text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]">
                      نسخه‌ای برای این سند ثبت نشده است.
                    </p>
                    <p className="text-[10px] leading-[16px] text-[var(--vault-workspace-text-muted)]">
                      پس از ثبت اولین نسخه، خط زمانی تغییرناپذیر و اثرانگشت SHA-256 در این بخش نمایش داده می‌شود.
                    </p>
                  </div>
                </div>
              ) : (
                <ol
                  aria-label="خط زمانی نسخه‌های سند"
                  className="flex flex-col gap-[10px] sm:gap-[12px]"
                >
                  {versions.map((ver, index) => {
                    const isLatest =
                      ver.id === doc.latest_version_id ||
                      ver.version_number === doc.current_version_number;
                    const isLast = index === versions.length - 1;
                    const versionUploader = formatUploaderIdentity(
                      ver.uploaded_by,
                      me.user.id,
                    );
                    const fileSize = formatPersianFileSize(ver.size_bytes);
                    const formattedVersionCreatedAt = formatJalaliDateTimeFromIso(
                      ver.created_at,
                      { persianDigits: true },
                    );
                    const shaCopyKey = `ver-sha:${ver.id}`;
                    const uploaderCopyKey = `ver-uploader:${ver.id}`;
                    const isShaCopied = copiedKey === shaCopyKey;
                    const isUploaderCopied = copiedKey === uploaderCopyKey;
                    const isDownloadingThis = downloadingTarget === ver.id;

                    return (
                      <li
                        key={ver.id}
                        data-testid={`version-timeline-item-${ver.id}`}
                        className="flex items-stretch gap-[8px] sm:gap-[10px]"
                      >
                        {/* Right-side 16px Vertical Timeline Node Rail (RTL start edge) */}
                        <div
                          aria-hidden="true"
                          className="flex w-[16px] shrink-0 flex-col items-center pt-[16px]"
                        >
                          <span
                            data-testid={`version-rail-dot-${ver.id}`}
                            className={`h-[8px] w-[8px] shrink-0 rounded-full ${
                              isLatest
                                ? "bg-[var(--vault-accent-orange-start)]"
                                : "bg-[var(--vault-workspace-text-muted)]"
                            }`}
                          />
                          {!isLast && (
                            <span className="mt-1.5 w-px flex-1 bg-[var(--vault-border-divider)]" />
                          )}
                        </div>

                        {/* Version Node Card (Latest: #1B212C, Historical: #151A23) */}
                        <article
                          data-testid={`version-card-${ver.id}`}
                          data-is-latest={String(isLatest)}
                          className={`flex min-w-0 flex-1 flex-col gap-[7px] rounded-[11px] border border-[var(--vault-border-divider)] px-[12px] py-[11px] sm:gap-[9px] sm:px-[14px] sm:py-[13px] ${
                            isLatest
                              ? "bg-[var(--vault-surface-active-pill)]"
                              : "bg-[var(--vault-surface-elevated)]"
                          }`}
                        >
                          {/* Row 1: Version Pill + Latest Badge (right) & Jalali Timestamp (left) */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-[6px]">
                              <span
                                dir="ltr"
                                className="tabular-cell inline-flex items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[7px] py-[2px] text-[11px] font-semibold text-[var(--vault-workspace-text-primary)]"
                              >
                                v{toPersianDigits(ver.version_number)}
                              </span>
                              {isLatest && (
                                <span
                                  data-testid="version-latest-badge"
                                  className="inline-flex items-center rounded-full bg-[var(--vault-semantic-success-tint)] px-[7px] py-[2px] text-[10px] font-semibold text-[var(--vault-semantic-success)]"
                                >
                                  نسخه فعلی
                                </span>
                              )}
                            </div>

                            <span
                              dir="ltr"
                              className="tabular-cell text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] sm:text-[11px]"
                            >
                              {formattedVersionCreatedAt}
                            </span>
                          </div>

                          {/* Row 2: Original Filename (LTR isolated, full tooltip) */}
                          <div
                            dir="ltr"
                            title={ver.original_filename}
                            className="truncate text-right text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] sm:text-[13px]"
                          >
                            {ver.original_filename}
                          </div>

                          {/* Row 3: Clean Separated MIME + Persian Size (right) & Q3 Uploader (left) */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-[6px] text-[10px] text-[var(--vault-workspace-text-secondary)] sm:text-[11px]">
                              <span dir="ltr" className="font-mono">
                                {ver.detected_content_type}
                              </span>
                              <span aria-hidden="true">•</span>
                              <span
                                title={fileSize.exactBytes}
                                className="tabular-cell"
                              >
                                {fileSize.readable}
                              </span>
                            </div>

                            {versionUploader.isCurrentUser ? (
                              <span
                                data-testid={`version-uploader-${ver.id}`}
                                className="inline-flex shrink-0 items-center rounded-full bg-[var(--vault-semantic-info-tint)] px-[7px] py-px text-[10px] font-semibold text-[var(--vault-semantic-info)]"
                              >
                                {versionUploader.primaryLabel}
                              </span>
                            ) : (
                              <div
                                data-testid={`version-uploader-${ver.id}`}
                                className="flex shrink-0 items-center gap-[4px]"
                              >
                                <span
                                  dir="ltr"
                                  title="شناسه کوتاه بارگذارنده این نسخه"
                                  className="tabular-cell font-mono text-[10px] font-medium text-[var(--vault-workspace-text-muted)]"
                                >
                                  {versionUploader.primaryLabel}
                                </span>
                                {versionUploader.copyableFullId && (
                                  <button
                                    type="button"
                                    aria-label={`کپی شناسه بارگذارنده نسخه ${toPersianDigits(ver.version_number)}`}
                                    title={isUploaderCopied ? "کپی شد" : "کپی شناسه کامل"}
                                    onClick={() =>
                                      void handleCopy(
                                        uploaderCopyKey,
                                        versionUploader.copyableFullId!,
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-[5px] border px-1.5 py-0.5 text-[9px] transition vault-focus-ring ${
                                      isUploaderCopied
                                        ? "border-[var(--vault-semantic-success)] bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                                        : "border-transparent text-[var(--vault-workspace-text-muted)] hover:border-[var(--vault-border-divider)] hover:bg-[var(--vault-surface-primary)] hover:text-[var(--vault-workspace-text-primary)]"
                                    }`}
                                  >
                                    {isUploaderCopied ? (
                                      <>
                                        <CheckIcon className="h-[10px] w-[10px]" />
                                        <span>کپی شد</span>
                                      </>
                                    ) : (
                                      <CopyIcon className="h-[10px] w-[10px]" />
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Row 4: SHA-256 Digest & One-Click 64-Char Copy (Locked nodes 43:77, 43:317) */}
                          <div className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[8px] py-[5px]">
                            <span
                              dir="ltr"
                              title={ver.sha256_digest}
                              className="tabular-cell min-w-0 truncate font-mono text-[10px] font-medium text-[var(--vault-workspace-text-muted)]"
                            >
                              SHA-256: {ver.sha256_digest.slice(0, 12)}…
                            </span>

                            <button
                              type="button"
                              data-testid={`copy-sha-${ver.id}`}
                              onClick={() => void handleCopy(shaCopyKey, ver.sha256_digest)}
                              className={`inline-flex shrink-0 items-center gap-[5px] rounded-[6px] border px-[7px] py-[2px] text-[10px] transition vault-focus-ring ${
                                isShaCopied
                                  ? "border-[var(--vault-semantic-success)] bg-[var(--vault-semantic-success-tint)] font-semibold text-[var(--vault-semantic-success)]"
                                  : "border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] font-medium text-[var(--vault-workspace-text-secondary)] hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)]"
                              }`}
                            >
                              {isShaCopied ? (
                                <>
                                  <CheckIcon className="h-[11px] w-[11px]" />
                                  <span>کپی شد</span>
                                </>
                              ) : (
                                <>
                                  <CopyIcon className="h-[10px] w-[10px]" />
                                  <span>کپی اثرانگشت</span>
                                </>
                              )}
                            </button>
                          </div>

                          {/* Row 5: Per-Version Verified Download Button w/ Busy Lock (Locked nodes 43:84, 43:323) */}
                          <button
                            type="button"
                            data-testid={`download-version-${ver.id}`}
                            disabled={isDownloadingThis}
                            aria-busy={isDownloadingThis}
                            onClick={() => void onDownloadVersion(doc.id, ver.id)}
                            className={`flex w-full items-center justify-center gap-[6px] rounded-[8px] border border-[var(--vault-border-divider)] px-[10px] py-[6px] text-[11px] font-medium transition sm:py-[7px] vault-focus-ring ${
                              isDownloadingThis
                                ? "cursor-not-allowed bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-secondary)] opacity-70"
                                : "bg-[var(--vault-surface-table-header)] text-[var(--vault-workspace-text-primary)] hover:border-[#22C55E]/40 hover:bg-[var(--vault-surface-primary)]"
                            }`}
                          >
                            {isDownloadingThis ? (
                              <>
                                <SpinnerIcon className="h-[12px] w-[12px]" />
                                <span>در حال راستی‌آزمایی و دانلود...</span>
                              </>
                            ) : (
                              <>
                                <DownloadIcon className="h-[12px] w-[12px] text-[var(--vault-semantic-success)]" />
                                <span>دانلود راستی‌آزمایی‌شده</span>
                              </>
                            )}
                          </button>
                        </article>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}
        </div>

        {/* Sticky Action Footer — Strict Single-Orange-CTA RBAC Matrix (Q2 / Locked nodes 42:243, 43:148, 43:251) */}
        <footer
          data-testid="inspector-sticky-footer"
          className="shrink-0 border-t border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-[14px] py-[11px] sm:px-[20px] sm:py-[14px]"
        >
          {capabilities.footerPrimaryAction === "new_version" ? (
            <div className="flex items-center gap-[8px] sm:gap-[10px]">
              <button
                type="button"
                data-testid="inspector-footer-new-version"
                data-primary-cta="true"
                onClick={() => onOpenNewVersion?.(doc)}
                className="vault-cta-orange flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-[10px] py-[10px] text-[11px] font-bold text-[var(--vault-workspace-text-primary)] transition sm:px-[14px] sm:text-[12px] vault-focus-ring"
              >
                <span className="truncate">+ بارگذاری نسخه جدید</span>
              </button>

              {capabilities.showSecondaryDownload && (
                <button
                  type="button"
                  data-testid="inspector-footer-download-current"
                  disabled={isDownloadingCurrent}
                  aria-busy={isDownloadingCurrent}
                  onClick={() => void onDownloadCurrent(doc.id)}
                  className="flex min-w-0 flex-1 items-center justify-center gap-[6px] rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[10px] py-[10px] text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-70 sm:px-[14px] sm:text-[12px] vault-focus-ring"
                >
                  {isDownloadingCurrent ? (
                    <>
                      <SpinnerIcon className="h-[13px] w-[13px] shrink-0" />
                      <span className="truncate">در حال راستی‌آزمایی و دانلود...</span>
                    </>
                  ) : (
                    <>
                      <DownloadIcon className="h-[13px] w-[13px] shrink-0 sm:h-[14px] sm:w-[14px]" />
                      <span className="truncate">دانلود نسخه جاری</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-testid="inspector-footer-download-current"
              data-primary-cta="true"
              disabled={isDownloadingCurrent}
              aria-busy={isDownloadingCurrent}
              onClick={() => void onDownloadCurrent(doc.id)}
              className="vault-cta-orange flex w-full items-center justify-center gap-[7px] rounded-[10px] px-[14px] py-[10px] text-[11px] font-bold text-[var(--vault-workspace-text-primary)] transition disabled:cursor-not-allowed disabled:opacity-70 sm:text-[12px] vault-focus-ring"
            >
              {isDownloadingCurrent ? (
                <>
                  <SpinnerIcon className="h-[14px] w-[14px] shrink-0" />
                  <span>در حال راستی‌آزمایی و دانلود...</span>
                </>
              ) : (
                <>
                  <DownloadIcon className="h-[14px] w-[14px] shrink-0" />
                  <span>دانلود نسخه جاری</span>
                </>
              )}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};
