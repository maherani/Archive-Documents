import React from "react";

import type {
  ClassificationLevel,
  FolderResponse,
  PaginationMeta,
} from "../api/client";
import { toPersianDigits } from "../utils/persian";
import { isWritablePermission } from "../utils/vaultPermissions";
import { ClassificationSelect } from "./ClassificationBadge";
import { JalaliDateRangePicker } from "./JalaliDateRangePicker";
import { SystemTagChips } from "./SystemTagChips";
import {
  CloseIcon,
  FilterIcon,
  FolderIcon,
  PlusIcon,
  RefreshIcon,
  TagIcon,
} from "./WorkspaceIcons";

export interface VaultFilterBarProps {
  // Authorized folder explorer
  folders: readonly FolderResponse[];
  foldersLoading: boolean;
  foldersError: string | null;
  folderPagination: PaginationMeta | undefined;
  onEnterFolder: (folder: FolderResponse) => void;
  onFolderPageChange: (nextPage: number) => void;
  onRetryFolders: () => void;

  // VaultFilterState fields (data-model.md)
  selectedTags: readonly string[];
  tagInput: string;
  onTagInputChange: (value: string) => void;
  onAddTag: (rawTag: string) => void;
  onRemoveTag: (tag: string) => void;
  docNumberFilter: string;
  onDocNumberFilterChange: (value: string) => void;
  docSourceFilter: string;
  onDocSourceFilterChange: (value: string) => void;
  classificationFilter: ClassificationLevel | "";
  onClassificationFilterChange: (value: ClassificationLevel | "") => void;
  descriptionFilter: string;
  onDescriptionFilterChange: (value: string) => void;
  dateFrom: string;
  onDateFromChange: (value: string) => void;
  dateTo: string;
  onDateToChange: (value: string) => void;
  includeSubfolders: boolean;
  onIncludeSubfoldersChange: (checked: boolean) => void;

  // Actions
  onSubmitSearch: (event: React.FormEvent) => void;
  onClearFilters: () => void;

  // Optional contextual Slice 9 deep-subfolder triggers (non-orange, strictly role-gated)
  canCreateSubfolder?: boolean;
  createSubfolderLabel?: string;
  onOpenCreateSubfolder?: () => void;
  canRequestSubfolder?: boolean;
  onOpenRequestSubfolder?: () => void;
}

const PERMISSION_LABELS: Record<string, string> = {
  READ: "خواندن",
  WRITE: "نوشتن",
  ADMIN: "مدیر ارشد",
};

const DARK_INPUT_CLASS =
  "h-[35px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition focus:border-[#F26513]/70 vault-focus-ring";

/**
 * Dark v0.1.0 Advanced Filter Bar & Authorized Subfolder Explorer (locked node 25:84):
 * - Preserves direct access to multi-tag logical AND search («افزودن برچسب سیستمی (AND)»),
 *   metadata inputs, Jalali date range picker, subfolder scope checkbox, and non-orange
 *   «جست‌وجو» / «پاک‌سازی فیلترها» actions so all v0.1.0 tests remain 100% green.
 */
export const VaultFilterBar: React.FC<VaultFilterBarProps> = ({
  folders,
  foldersLoading,
  foldersError,
  folderPagination,
  onEnterFolder,
  onFolderPageChange,
  onRetryFolders,
  selectedTags,
  tagInput,
  onTagInputChange,
  onAddTag,
  onRemoveTag,
  docNumberFilter,
  onDocNumberFilterChange,
  docSourceFilter,
  onDocSourceFilterChange,
  classificationFilter,
  onClassificationFilterChange,
  descriptionFilter,
  onDescriptionFilterChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  includeSubfolders,
  onIncludeSubfoldersChange,
  onSubmitSearch,
  onClearFilters,
  canCreateSubfolder = false,
  createSubfolderLabel,
  onOpenCreateSubfolder,
  canRequestSubfolder = false,
  onOpenRequestSubfolder,
}) => {
  return (
    <div className="space-y-3">
      {/* Dark Authorized Subfolder Browser */}
      <section
        aria-label="مرورگر پوشه‌های مجاز"
        className="rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[14px] py-[11px]"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]">
            <FolderIcon className="h-3.5 w-3.5 text-[var(--vault-workspace-text-muted)]" />
            <span>زیرپوشه‌های مجاز این مسیر</span>
            {folderPagination && folderPagination.total_items > 0 && (
              <span className="tabular-cell rounded-full bg-[var(--vault-surface-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--vault-workspace-text-muted)]">
                {toPersianDigits(folderPagination.total_items)}
              </span>
            )}
          </div>

          {((canCreateSubfolder && onOpenCreateSubfolder) ||
            (canRequestSubfolder && onOpenRequestSubfolder) ||
            (folderPagination && folderPagination.total_pages > 1)) && (
            <div className="flex flex-wrap items-center gap-2">
              {canCreateSubfolder && onOpenCreateSubfolder ? (
                <button
                  type="button"
                  onClick={onOpenCreateSubfolder}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:border-[#38BDF8]/40 hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
                >
                  <PlusIcon className="h-3 w-3 shrink-0 text-[var(--vault-semantic-info)]" />
                  <span>{createSubfolderLabel ?? "+ ایجاد زیرپوشه"}</span>
                </button>
              ) : canRequestSubfolder && onOpenRequestSubfolder ? (
                <button
                  type="button"
                  onClick={onOpenRequestSubfolder}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:border-[#38BDF8]/40 hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
                >
                  <PlusIcon className="h-3 w-3 shrink-0 text-[var(--vault-semantic-info)]" />
                  <span>+ درخواست زیرپوشه</span>
                </button>
              ) : null}

              {folderPagination && folderPagination.total_pages > 1 && (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--vault-workspace-text-muted)]">
                  <span className="tabular-cell">
                    صفحه {toPersianDigits(folderPagination.page)} از{" "}
                    {toPersianDigits(folderPagination.total_pages)}
                  </span>
                  <button
                    type="button"
                    disabled={folderPagination.page <= 1}
                    onClick={() => onFolderPageChange(folderPagination.page - 1)}
                    className="rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2 py-0.5 text-[11px] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:opacity-40 vault-focus-ring"
                  >
                    قبلی
                  </button>
                  <button
                    type="button"
                    disabled={folderPagination.page >= folderPagination.total_pages}
                    onClick={() => onFolderPageChange(folderPagination.page + 1)}
                    className="rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2 py-0.5 text-[11px] text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:opacity-40 vault-focus-ring"
                  >
                    بعدی
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {foldersError ? (
          <div
            role="alert"
            data-testid="folders-error-alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-3 py-2 text-[12px] text-[#FCA5A5]"
          >
            <span>{foldersError}</span>
            <button
              type="button"
              onClick={onRetryFolders}
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>تلاش مجدد</span>
            </button>
          </div>
        ) : foldersLoading ? (
          <div
            data-testid="folders-skeleton"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="vault-skeleton-shimmer h-[46px] rounded-[9px] border border-[var(--vault-border-divider)]"
              />
            ))}
          </div>
        ) : folders.length === 0 ? (
          <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
            زیرپوشه مجازی در این سطح وجود ندارد.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {folders.map((folder) => {
              const writable = isWritablePermission(folder.effective_permission);
              return (
                <div
                  key={folder.id}
                  className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2.5 py-2 transition hover:border-[#333E50] hover:bg-[var(--vault-surface-active-pill)]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <button
                      type="button"
                      onClick={() => onEnterFolder(folder)}
                      title={folder.name}
                      className="flex max-w-full items-center gap-1.5 text-right text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:text-[#F26513] vault-focus-ring"
                    >
                      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    {folder.system_tags.length > 0 && (
                      <SystemTagChips
                        tags={folder.system_tags}
                        onSelectTag={onAddTag}
                        variant="dark"
                      />
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-[6px] px-1.5 py-0.5 text-[10px] font-medium ${
                      writable
                        ? "bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]"
                        : "bg-[var(--vault-surface-primary)] text-[var(--vault-workspace-text-muted)]"
                    }`}
                  >
                    {PERMISSION_LABELS[folder.effective_permission] ??
                      folder.effective_permission}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dark Multi-Tag AND + Metadata + Jalali Filter Form */}
      <section
        aria-label="جست‌وجوی اسناد بر اساس برچسب و فراداده"
        className="rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-[14px] py-[12px]"
      >
        <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]">
          <FilterIcon className="h-3.5 w-3.5 text-[var(--vault-workspace-text-muted)]" />
          <span>جست‌وجو و فیلتر پیشرفته اسناد (منطق AND برچسب‌ها و بازه تاریخ شمسی)</span>
        </div>

        <form onSubmit={onSubmitSearch} className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Multi-Tag AND Input */}
            <div className="min-w-0">
              <label
                htmlFor="search-tag-input"
                className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                <TagIcon className="h-3 w-3 shrink-0 text-[var(--vault-workspace-text-muted)]" />
                <span>افزودن برچسب سیستمی (AND)</span>
              </label>
              <div className="flex min-w-0 gap-1.5">
                <input
                  id="search-tag-input"
                  type="text"
                  placeholder="مثلاً: مالی"
                  value={tagInput}
                  onChange={(e) => onTagInputChange(e.target.value)}
                  className={`${DARK_INPUT_CLASS} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={() => onAddTag(tagInput)}
                  className="h-[35px] shrink-0 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-3 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
                >
                  افزودن
                </button>
              </div>
            </div>

            {/* Document Number */}
            <div className="min-w-0">
              <label
                htmlFor="search-doc-number"
                className="mb-1 block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                شماره سند
              </label>
              <input
                id="search-doc-number"
                type="text"
                placeholder="مثلاً: ک-1403-01"
                value={docNumberFilter}
                onChange={(e) => onDocNumberFilterChange(e.target.value)}
                className={`${DARK_INPUT_CLASS} tabular-cell`}
              />
            </div>

            {/* Document Source */}
            <div>
              <label
                htmlFor="search-doc-source"
                className="mb-1 block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                مرجع / مبدا سند
              </label>
              <input
                id="search-doc-source"
                type="text"
                placeholder="نام واحد یا سازمان"
                value={docSourceFilter}
                onChange={(e) => onDocSourceFilterChange(e.target.value)}
                className={DARK_INPUT_CLASS}
              />
            </div>

            {/* Classification Select */}
            <div>
              <label
                htmlFor="search-classification"
                className="mb-1 block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                سطح طبقه‌بندی
              </label>
              <ClassificationSelect
                id="search-classification"
                variant="dark"
                allowEmpty
                value={classificationFilter}
                onChange={onClassificationFilterChange}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            <div>
              <label
                htmlFor="search-description"
                className="mb-1 block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
              >
                توضیحات سند
              </label>
              <input
                id="search-description"
                type="text"
                placeholder="جست‌وجو در توضیحات سند..."
                value={descriptionFilter}
                onChange={(e) => onDescriptionFilterChange(e.target.value)}
                className={DARK_INPUT_CLASS}
              />
            </div>

            <JalaliDateRangePicker
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChangeFrom={onDateFromChange}
              onChangeTo={onDateToChange}
            />
          </div>

          {selectedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2">
              <span className="text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]">
                فیلتر فعال برچسب‌ها (منطق AND):
              </span>
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[8px] py-[2px] text-[11px] font-medium text-[var(--vault-workspace-text-primary)]"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    aria-label={`حذف فیلتر برچسب ${tag}`}
                    onClick={() => onRemoveTag(tag)}
                    className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--vault-workspace-text-muted)] transition hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
                  >
                    <CloseIcon className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--vault-border-divider)] pt-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]">
              <input
                type="checkbox"
                checked={includeSubfolders}
                onChange={(e) => onIncludeSubfoldersChange(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] accent-[#F26513]"
              />
              <span>شامل زیرپوشه‌های پوشه انتخاب‌شده</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-[8px] border border-[var(--vault-border-divider)] bg-transparent px-[12px] py-[7px] text-[12px] font-medium text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-elevated)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
              >
                پاک‌سازی فیلترها
              </button>
              <button
                type="submit"
                className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-[14px] py-[7px] text-[12px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[#232B38] vault-focus-ring"
              >
                جست‌وجو
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
};
