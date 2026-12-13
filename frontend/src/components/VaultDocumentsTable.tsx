import React from "react";

import type {
  DocumentResponse,
  MeResponse,
  PaginationMeta,
} from "../api/client";
import { useIsMobileViewport } from "../hooks/useMediaQuery";
import { formatJalaliDateFromIso } from "../utils/jalali";
import { toPersianDigits } from "../utils/persian";
import { canManageDocumentLifecycle } from "../utils/documentLifecycle";
import { isWritablePermission } from "../utils/vaultPermissions";
import { ClassificationBadge } from "./ClassificationBadge";
import { SystemTagChips } from "./SystemTagChips";
import {
  DownloadIcon,
  EditMetadataIcon,
  ErrorAlertIcon,
  FileDocIcon,
  InboxEmptyIcon,
  RefreshIcon,
  TrashBinIcon,
  UploadVersionIcon,
  VersionsIcon,
} from "./WorkspaceIcons";

export interface VaultDocumentsTableProps {
  documents: readonly DocumentResponse[];
  me: MeResponse;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  pagination: PaginationMeta | undefined;
  onPageChange: (nextPage: number) => void;
  onSelectTag: (tag: string) => void;
  onDownload: (documentId: string) => void;
  onOpenHistory: (doc: DocumentResponse) => void;
  onOpenDetails?: (doc: DocumentResponse) => void;
  onOpenNewVersion: (doc: DocumentResponse) => void;
  onOpenMetadataEdit: (doc: DocumentResponse) => void;
  onOpenSoftDelete?: (doc: DocumentResponse) => void;
}

const SKELETON_ROW_INDICES = [0, 1, 2, 3, 4] as const;
const MOBILE_SKELETON_INDICES = [0, 1, 2] as const;

/**
 * High-density dark archival documents data table (locked nodes 25:116–25:621):
 * - Sticky `#12161E` (`40px`) header, zero vertical borders, `1px` `#232A36` horizontal dividers,
 *   `52px` standard row height with `#151A23` hover highlight.
 * - Maps strictly to real v0.1.0 `DocumentResponse` fields (zero fabricated file sizes, zero N+1 calls).
 * - Enforces permission-gated quick actions (`دانلود`, `نسخه‌ها`, conditional `نسخه جدید`,
 *   conditional `ویرایش فراداده`) with strictly zero delete buttons (v0.1.0 has no delete API).
 */
export const VaultDocumentsTable: React.FC<VaultDocumentsTableProps> = ({
  documents,
  me,
  loading,
  error,
  onRetry,
  hasActiveFilters,
  onClearFilters,
  pagination,
  onPageChange,
  onSelectTag,
  onDownload,
  onOpenHistory,
  onOpenDetails,
  onOpenNewVersion,
  onOpenMetadataEdit,
  onOpenSoftDelete,
}) => {
  const isMobileViewport = useIsMobileViewport();
  const canManageLifecycle = canManageDocumentLifecycle(me);

  const renderPaginationFooter = () => {
    if (!pagination || loading || error) {
      return null;
    }

    const totalPages = Math.max(pagination.total_pages, 1);
    const hasPrev = pagination.page > 1;
    const hasNext = pagination.page < pagination.total_pages;

    return (
      <div
        data-testid="documents-pagination-footer"
        className="flex min-h-[50px] flex-wrap items-center justify-between gap-2 border-t border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] px-[18px] py-2 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
      >
        <div className="tabular-cell">
          مجموع:{" "}
          <span className="font-semibold text-[var(--vault-workspace-text-primary)]">
            {toPersianDigits(pagination.total_items)}
          </span>{" "}
          سند — صفحه{" "}
          <span className="font-semibold text-[var(--vault-workspace-text-primary)]">
            {toPersianDigits(pagination.page)}
          </span>{" "}
          از{" "}
          <span className="font-semibold text-[var(--vault-workspace-text-primary)]">
            {toPersianDigits(totalPages)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => onPageChange(pagination.page - 1)}
            className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-40 vault-focus-ring"
          >
            صفحه قبل
          </button>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => onPageChange(pagination.page + 1)}
            className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-1.5 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-40 vault-focus-ring"
          >
            صفحه بعد
          </button>
        </div>
      </div>
    );
  };

  if (!loading && error) {
    return (
      <div className="overflow-hidden rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-4 sm:p-6">
        <div
          role="alert"
          data-testid="documents-error-state"
          className="flex flex-col items-center justify-center rounded-[12px] border border-[#EF4444]/30 bg-[var(--vault-workspace-canvas)] px-[24px] py-[32px] text-center"
        >
          <div className="mb-3 flex h-[48px] w-[48px] items-center justify-center rounded-[14px] border border-[#EF4444]/25 bg-[var(--vault-semantic-danger-tint)] text-[var(--vault-semantic-danger)]">
            <ErrorAlertIcon className="h-6 w-6" />
          </div>
          <h3 className="text-[14px] font-bold text-[var(--vault-workspace-text-primary)]">
            خطا در بارگذاری فهرست اسناد
          </h3>
          <p className="mt-1.5 max-w-md text-[12px] leading-5 text-[var(--vault-workspace-text-secondary)]">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[16px] py-[8px] text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
          >
            <RefreshIcon className="h-4 w-4" />
            <span>تلاش مجدد</span>
          </button>
        </div>
      </div>
    );
  }

  if (!loading && documents.length === 0) {
    return (
      <div className="overflow-hidden rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-4 sm:p-6">
        <div
          data-testid="documents-empty-state"
          className="flex flex-col items-center justify-center rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-workspace-canvas)] px-[24px] py-[32px] text-center"
        >
          <div className="mb-3 flex h-[48px] w-[48px] items-center justify-center rounded-[14px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-muted)]">
            <InboxEmptyIcon className="h-6 w-6" />
          </div>
          <h3 className="text-[14px] font-bold text-[var(--vault-workspace-text-primary)]">
            {hasActiveFilters
              ? "هیچ سند مجازی با فیلترهای فعلی یافت نشد"
              : "هیچ سند مجازی در این محدوده ثبت نشده است"}
          </h3>
          <p className="mt-1.5 max-w-md text-[12px] leading-5 text-[var(--vault-workspace-text-secondary)]">
            {hasActiveFilters
              ? "معیارهای جست‌وجو، برچسب‌های سیستمی یا بازه تاریخ شمسی را تغییر دهید یا فیلترها را پاک‌سازی کنید."
              : "در پوشه انتخاب‌شده یا زیرپوشه‌های مجاز آن سندی برای نمایش وجود ندارد."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[16px] py-[8px] text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
            >
              پاک‌سازی فیلترها
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isMobileViewport) {
    if (loading) {
      return (
        <div
          data-testid="mobile-skeleton-list"
          className="space-y-2.5"
          aria-busy="true"
          aria-label="در حال بارگذاری اسناد"
        >
          {MOBILE_SKELETON_INDICES.map((idx) => (
            <div
              key={`mobile-skeleton-${idx}`}
              data-testid="mobile-skeleton-card"
              className="space-y-2.5 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-[12px]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="vault-skeleton-shimmer h-[28px] w-[28px] rounded-[7px]" />
                  <div className="vault-skeleton-shimmer h-3.5 w-28 rounded" />
                </div>
                <div className="vault-skeleton-shimmer h-5 w-14 rounded-full" />
              </div>
              <div className="vault-skeleton-shimmer h-3 w-3/4 rounded" />
              <div className="flex items-center justify-between border-t border-[var(--vault-border-divider)] pt-2">
                <div className="vault-skeleton-shimmer h-3 w-20 rounded" />
                <div className="flex gap-1.5">
                  <div className="vault-skeleton-shimmer h-6 w-12 rounded-[6px]" />
                  <div className="vault-skeleton-shimmer h-6 w-12 rounded-[6px]" />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-3" data-testid="mobile-doc-card-list">
        <div className="space-y-2.5">
          {documents.map((doc) => {
            const canWrite = isWritablePermission(doc.effective_permission);
            const canEditMetadata =
              me.user.is_super_admin ||
              (doc.uploaded_by === me.user.id && canWrite);
            const formattedJalaliDate = toPersianDigits(
              doc.document_date_jalali || formatJalaliDateFromIso(doc.document_date),
            );

            return (
              <article
                key={doc.id}
                data-testid="mobile-doc-card"
                className="space-y-2 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-[12px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)]">
                      <FileDocIcon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        data-inspector-trigger-id={`doc-details-mobile-${doc.id}`}
                        title={doc.document_number}
                        onClick={() => (onOpenDetails ? onOpenDetails(doc) : onOpenHistory(doc))}
                        className="tabular-cell block max-w-full truncate rounded text-right text-[13px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:text-[var(--vault-accent-orange-start)] hover:underline vault-focus-ring"
                      >
                        {doc.document_number}
                      </button>
                      {doc.description && (
                        <div
                          title={doc.description}
                          className="truncate text-[11px] text-[var(--vault-workspace-text-muted)]"
                        >
                          {doc.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <ClassificationBadge
                      level={doc.classification_level}
                      variant="dark"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--vault-workspace-text-secondary)]">
                  <span className="truncate">{doc.document_source}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span dir="ltr" className="tabular-cell font-medium">
                      {formattedJalaliDate}
                    </span>
                    <span
                      dir="ltr"
                      className="tabular-cell rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[7px] py-[1px] text-[11px] font-semibold text-[var(--vault-workspace-text-primary)]"
                    >
                      v{toPersianDigits(doc.current_version_number)}
                    </span>
                  </div>
                </div>

                {doc.system_tags.length > 0 && (
                  <SystemTagChips
                    tags={doc.system_tags}
                    onSelectTag={onSelectTag}
                    variant="dark"
                  />
                )}

                <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--vault-border-divider)] pt-2">
                  <button
                    type="button"
                    aria-label="دانلود"
                    onClick={() => onDownload(doc.id)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[4px] text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:border-[#22C55E]/40 hover:bg-[var(--vault-semantic-success-tint)] hover:text-[var(--vault-semantic-success)] vault-focus-ring"
                  >
                    <DownloadIcon className="h-3 w-3" />
                    <span>دانلود</span>
                  </button>

                  <button
                    type="button"
                    aria-label="نسخه‌ها"
                    data-inspector-trigger-id={`doc-history-mobile-${doc.id}`}
                    onClick={() => onOpenHistory(doc)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[4px] text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                  >
                    <VersionsIcon className="h-3 w-3" />
                    <span>نسخه‌ها</span>
                  </button>

                  {canWrite && (
                    <button
                      type="button"
                      aria-label="نسخه جدید"
                      onClick={() => onOpenNewVersion(doc)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[4px] text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:border-[#38BDF8]/40 hover:bg-[var(--vault-semantic-info-tint)] hover:text-[var(--vault-semantic-info)] vault-focus-ring"
                    >
                      <UploadVersionIcon className="h-3 w-3" />
                      <span>نسخه جدید</span>
                    </button>
                  )}

                  {canEditMetadata && (
                    <button
                      type="button"
                      aria-label="ویرایش فراداده"
                      onClick={() => onOpenMetadataEdit(doc)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[8px] py-[4px] text-[10px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:border-[#F59E0B]/40 hover:bg-[var(--vault-semantic-warning-tint)] hover:text-[var(--vault-semantic-warning)] vault-focus-ring"
                    >
                      <EditMetadataIcon className="h-3 w-3" />
                      <span>ویرایش فراداده</span>
                    </button>
                  )}

                  {canManageLifecycle && onOpenSoftDelete && (
                    <button
                      type="button"
                      aria-label="انتقال به سطل بازیافت"
                      data-testid={`mobile-soft-delete-btn-${doc.id}`}
                      onClick={() => onOpenSoftDelete(doc)}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-semantic-danger-tint)] px-[8px] py-[4px] text-[10px] font-medium text-[var(--vault-semantic-danger)] transition hover:border-[var(--vault-semantic-danger)]/50 vault-focus-ring"
                    >
                      <TrashBinIcon className="h-3 w-3 shrink-0" />
                      <span>انتقال به سطل بازیافت</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {pagination && (
          <div className="overflow-hidden rounded-[12px] border border-[var(--vault-border-divider)]">
            {renderPaginationFooter()}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)]">
      <div className="w-full overflow-x-auto">
        <table
          aria-label="جدول اسناد مجاز"
          className="w-full border-collapse text-right"
        >
          <thead className="sticky top-0 z-10 h-[40px] border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)]">
            <tr>
              <th
                scope="col"
                className="whitespace-nowrap px-[18px] py-2.5 text-[11px] font-semibold text-[var(--vault-workspace-text-muted)]"
              >
                نام و شماره سند
              </th>
              <th
                scope="col"
                className="whitespace-nowrap px-[18px] py-2.5 text-[11px] font-semibold text-[var(--vault-workspace-text-muted)]"
              >
                طبقه‌بندی و برچسب‌ها
              </th>
              <th
                scope="col"
                className="whitespace-nowrap px-[18px] py-2.5 text-[11px] font-semibold text-[var(--vault-workspace-text-muted)]"
              >
                تاریخ سند (شمسی)
              </th>
              <th
                scope="col"
                className="whitespace-nowrap px-[18px] py-2.5 text-[11px] font-semibold text-[var(--vault-workspace-text-muted)]"
              >
                مرجع و نسخه
              </th>
              <th
                scope="col"
                className="whitespace-nowrap px-[18px] py-2.5 text-left text-[11px] font-semibold text-[var(--vault-workspace-text-muted)]"
              >
                عملیات سریع
              </th>
            </tr>
          </thead>

          <tbody>
            {loading
              ? SKELETON_ROW_INDICES.map((idx) => (
                  <tr
                    key={`skeleton-${idx}`}
                    data-testid="table-skeleton-row"
                    className="h-[52px] border-b border-[var(--vault-border-divider)] last:border-b-0"
                  >
                    <td className="px-[18px] py-2">
                      <div className="flex items-center gap-2.5">
                        <div className="vault-skeleton-shimmer h-[32px] w-[32px] shrink-0 rounded-[8px]" />
                        <div className="space-y-1.5">
                          <div className="vault-skeleton-shimmer h-3 w-28 rounded" />
                          <div className="vault-skeleton-shimmer h-2.5 w-40 rounded" />
                        </div>
                      </div>
                    </td>
                    <td className="px-[18px] py-2">
                      <div className="flex items-center gap-1.5">
                        <div className="vault-skeleton-shimmer h-5 w-14 rounded-full" />
                        <div className="vault-skeleton-shimmer h-5 w-16 rounded-[6px]" />
                      </div>
                    </td>
                    <td className="px-[18px] py-2">
                      <div className="vault-skeleton-shimmer h-3 w-20 rounded" />
                    </td>
                    <td className="px-[18px] py-2">
                      <div className="flex items-center gap-2">
                        <div className="vault-skeleton-shimmer h-3 w-24 rounded" />
                        <div className="vault-skeleton-shimmer h-5 w-8 rounded-[6px]" />
                      </div>
                    </td>
                    <td className="px-[18px] py-2">
                      <div className="flex items-center justify-end gap-1.5">
                        <div className="vault-skeleton-shimmer h-[28px] w-[28px] rounded-[7px]" />
                        <div className="vault-skeleton-shimmer h-[28px] w-[28px] rounded-[7px]" />
                      </div>
                    </td>
                  </tr>
                ))
              : documents.map((doc) => {
                  const canWrite = isWritablePermission(doc.effective_permission);
                  const canEditMetadata =
                    me.user.is_super_admin ||
                    (doc.uploaded_by === me.user.id && canWrite);
                  const formattedJalaliDate = toPersianDigits(
                    doc.document_date_jalali || formatJalaliDateFromIso(doc.document_date),
                  );

                  return (
                    <tr
                      key={doc.id}
                      data-testid="document-table-row"
                      className="h-[52px] border-b border-[var(--vault-border-divider)] transition-colors hover:bg-[var(--vault-surface-elevated)] last:border-b-0"
                    >
                      {/* Col 1: Archival Document Icon + document_number + optional description */}
                      <td className="px-[18px] py-2 align-middle">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)]">
                            <FileDocIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              data-inspector-trigger-id={`doc-details-${doc.id}`}
                              title={doc.document_number}
                              onClick={() => (onOpenDetails ? onOpenDetails(doc) : onOpenHistory(doc))}
                              className="tabular-cell block max-w-[220px] truncate rounded text-right text-[13px] font-semibold leading-5 text-[var(--vault-workspace-text-primary)] transition hover:text-[var(--vault-accent-orange-start)] hover:underline vault-focus-ring"
                            >
                              {doc.document_number}
                            </button>
                            {doc.description && (
                              <div
                                title={doc.description}
                                className="max-w-[240px] truncate text-[11px] font-normal leading-4 text-[var(--vault-workspace-text-muted)]"
                              >
                                {doc.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Soft Classification Badge + Locked Read-Only Ancestor System Tags */}
                      <td className="px-[18px] py-2 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ClassificationBadge
                            level={doc.classification_level}
                            variant="dark"
                          />
                          <SystemTagChips
                            tags={doc.system_tags}
                            onSelectTag={onSelectTag}
                            emptyText="—"
                            variant="dark"
                          />
                        </div>
                      </td>

                      {/* Col 3: Solar Hijri (Jalali) Date with tabular-nums */}
                      <td className="whitespace-nowrap px-[18px] py-2 align-middle">
                        <span
                          dir="ltr"
                          className="tabular-cell inline-block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
                        >
                          {formattedJalaliDate}
                        </span>
                      </td>

                      {/* Col 4: Real v0.1.0 Metadata (document_source + current version pill) */}
                      <td className="px-[18px] py-2 align-middle">
                        <div className="flex items-center gap-2">
                          <span
                            title={doc.document_source}
                            className="max-w-[180px] truncate text-[12px] font-normal text-[var(--vault-workspace-text-secondary)]"
                          >
                            {doc.document_source}
                          </span>
                          <span
                            dir="ltr"
                            title={`نسخه فعلی ${toPersianDigits(doc.current_version_number)}`}
                            className="tabular-cell inline-flex shrink-0 items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[7px] py-[2px] text-[11px] font-semibold text-[var(--vault-workspace-text-primary)]"
                          >
                            v{toPersianDigits(doc.current_version_number)}
                          </span>
                        </div>
                      </td>

                      {/* Col 5: Left-aligned Permission-Gated Quick Actions (strictly zero delete button) */}
                      <td className="whitespace-nowrap px-[18px] py-2 align-middle text-left">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            aria-label="دانلود"
                            title="دانلود راستی‌آزمایی‌شده (SHA-256)"
                            onClick={() => onDownload(doc.id)}
                            className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:border-[#22C55E]/40 hover:bg-[var(--vault-semantic-success-tint)] hover:text-[var(--vault-semantic-success)] vault-focus-ring"
                          >
                            <DownloadIcon className="h-[14px] w-[14px]" />
                          </button>

                          <button
                            type="button"
                            aria-label="نسخه‌ها"
                            data-inspector-trigger-id={`doc-history-${doc.id}`}
                            title="مشاهده تاریخچه نسخه‌ها"
                            onClick={() => onOpenHistory(doc)}
                            className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                          >
                            <VersionsIcon className="h-[14px] w-[14px]" />
                          </button>

                          {canWrite && (
                            <button
                              type="button"
                              aria-label="نسخه جدید"
                              title="ثبت نسخه جدید تغییرناپذیر"
                              onClick={() => onOpenNewVersion(doc)}
                              className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:border-[#38BDF8]/40 hover:bg-[var(--vault-semantic-info-tint)] hover:text-[var(--vault-semantic-info)] vault-focus-ring"
                            >
                              <UploadVersionIcon className="h-[14px] w-[14px]" />
                            </button>
                          )}

                          {canEditMetadata && (
                            <button
                              type="button"
                              aria-label="ویرایش فراداده"
                              title="ویرایش فراداده سند"
                              onClick={() => onOpenMetadataEdit(doc)}
                              className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:border-[#F59E0B]/40 hover:bg-[var(--vault-semantic-warning-tint)] hover:text-[var(--vault-semantic-warning)] vault-focus-ring"
                            >
                              <EditMetadataIcon className="h-[14px] w-[14px]" />
                            </button>
                          )}

                          {canManageLifecycle && onOpenSoftDelete && (
                            <button
                              type="button"
                              aria-label="انتقال به سطل بازیافت"
                              title="انتقال به سطل بازیافت"
                              data-testid={`table-soft-delete-btn-${doc.id}`}
                              onClick={() => onOpenSoftDelete(doc)}
                              className="flex h-[28px] w-[28px] items-center justify-center rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)] transition hover:border-[var(--vault-semantic-danger)]/45 hover:bg-[var(--vault-semantic-danger-tint)] hover:text-[var(--vault-semantic-danger)] vault-focus-ring"
                            >
                              <TrashBinIcon className="h-[14px] w-[14px]" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>

      {renderPaginationFooter()}
    </div>
  );
};
