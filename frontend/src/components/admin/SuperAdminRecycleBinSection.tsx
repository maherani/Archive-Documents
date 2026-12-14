import React, { useCallback, useEffect, useRef, useState } from "react";

import type {
  ArchiveApiClient,
  DocumentLifecycleWarning,
  PaginationMeta,
  RecycleBinItemResponse,
} from "../../api/client";
import {
  createRequestSequenceGuard,
  formatSafeAdminError,
  isUnauthorizedError,
} from "../../utils/adminPanelHelpers";
import { RESTORE_WARNING_MESSAGES } from "../../utils/documentLifecycle";
import { formatJalaliDateFromIso, formatJalaliDateTimeFromIso } from "../../utils/jalali";
import { toPersianDigits } from "../../utils/persian";
import { ClassificationBadge } from "../ClassificationBadge";
import {
  PermanentPurgeDocumentModal,
  RestoreDocumentModal,
} from "../DocumentLifecycleModals";
import { RefreshIcon, RestoreIcon, TrashBinIcon } from "../WorkspaceIcons";
import {
  ADMIN_TBODY_ROW_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  ADMIN_THEAD_ROW_CLASS,
  AdminEmptyState,
  AdminErrorAlert,
  AdminNoticeBanner,
  AdminPaginationBar,
  AdminSkeletonRows,
  AdminTableShell,
  AdminWarningBanner,
} from "./AdminUiPrimitives";

export interface SuperAdminRecycleBinSectionProps {
  client: ArchiveApiClient;
  onRefreshParent: () => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

const RECYCLE_BIN_PAGE_SIZE = 20;

/**
 * Super-Admin-only «سطل بازیافت اسناد» subsection mounted inside Tab 4 (`Q2 = A`, `T024`).
 *
 * Visual & non-regression guarantees (`data-model.md` §7.4, `research.md` R-09):
 * - Consumes exclusively the 36 locked `Vault Dark Tokens` and shared `AdminUiPrimitives`.
 * - Contains ZERO `.vault-cta-orange` CTAs inside the section so Tab 4 keeps its single orange CTA.
 * - Guards `client.listRecycleBin` / `restoreDocument` / `purgeDocument` with `typeof === "function"`
 *   so pre-existing partial-mock tests render a calm non-alert empty state with zero network calls.
 * - Renders Solar Hijri (Jalali) deletion timestamps with `dir="ltr"` and `tabular-cell`,
 *   non-blocking `Q3 = A` restore warnings via `AdminWarningBanner` (never `role="alert"`),
 *   and immediate Stage 2 permanent purge eligibility (`Q1 = A`) gated by dual confirmation.
 */
export const SuperAdminRecycleBinSection: React.FC<SuperAdminRecycleBinSectionProps> = ({
  client,
  onRefreshParent,
  onUnauthorized,
}) => {
  const hasRecycleBinApi = typeof client.listRecycleBin === "function";

  const [items, setItems] = useState<RecycleBinItemResponse[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | undefined>();
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoreWarnings, setRestoreWarnings] = useState<DocumentLifecycleWarning[]>([]);

  const [restoringItem, setRestoringItem] = useState<RecycleBinItemResponse | null>(null);
  const [purgingItem, setPurgingItem] = useState<RecycleBinItemResponse | null>(null);

  const loadGuardRef = useRef(createRequestSequenceGuard());

  const loadRecycleBin = useCallback(
    async (targetPage: number) => {
      if (typeof client.listRecycleBin !== "function") {
        setItems([]);
        setPagination(undefined);
        setLoading(false);
        setError(null);
        return;
      }

      const seq = loadGuardRef.current.next();
      setLoading(true);
      setError(null);
      try {
        const res = await client.listRecycleBin({
          page: targetPage,
          page_size: RECYCLE_BIN_PAGE_SIZE,
        });
        if (!loadGuardRef.current.isLatest(seq)) {
          return;
        }
        setItems(res.items);
        setPagination(res.pagination);
        setPage(res.pagination.page);
      } catch (err) {
        if (!loadGuardRef.current.isLatest(seq)) {
          return;
        }
        if (isUnauthorizedError(err)) {
          onUnauthorized?.(err.persianMessage);
          return;
        }
        setError(formatSafeAdminError(err, "خطا در بارگذاری سطل بازیافت اسناد."));
      } finally {
        if (loadGuardRef.current.isLatest(seq)) {
          setLoading(false);
        }
      }
    },
    [client, onUnauthorized],
  );

  useEffect(() => {
    if (!hasRecycleBinApi) {
      return;
    }
    void loadRecycleBin(1);
  }, [hasRecycleBinApi, loadRecycleBin]);

  const handleRestoreSubmit = async (documentId: string, note: string | null) => {
    if (typeof client.restoreDocument !== "function") {
      throw new Error("سرویس بازیابی سند در دسترس نیست.");
    }
    let result;
    try {
      result = await client.restoreDocument(documentId, note !== null ? { note } : {});
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      throw err;
    }

    setError(null);
    setNotice(
      `سند «${result.document.document_number}» با موفقیت به پوشه مبدأ بازیابی شد و برچسب‌های سیستمی آن بازمحاسبه گردید.`,
    );
    setRestoreWarnings(result.warnings);

    const nextPage = items.length === 1 && page > 1 ? page - 1 : page;
    await Promise.all([loadRecycleBin(nextPage), onRefreshParent()]);
  };

  const handlePurgeSubmit = async (
    documentId: string,
    payload: { reason: string; confirm_document_number: string },
  ) => {
    if (typeof client.purgeDocument !== "function") {
      throw new Error("سرویس امحای دائمی سند در دسترس نیست.");
    }
    let result;
    try {
      result = await client.purgeDocument(documentId, payload);
    } catch (err) {
      if (isUnauthorizedError(err) && onUnauthorized) {
        onUnauthorized(err.persianMessage);
        return;
      }
      throw err;
    }

    setError(null);
    setRestoreWarnings([]);
    const cleanupNote =
      result.blobs_failed > 0
        ? ` (پاک‌سازی ${toPersianDigits(result.blobs_failed)} فایل فیزیکی با خطای عملیاتی ثبت شد)`
        : "";
    setNotice(
      `سند «${result.document_number}» به همراه ${toPersianDigits(result.purged_version_count)} نسخه به‌صورت دائمی امحا شد و سوابق ممیزی محفوظ ماندند${cleanupNote}.`,
    );

    const nextPage = items.length === 1 && page > 1 ? page - 1 : page;
    await Promise.all([loadRecycleBin(nextPage), onRefreshParent()]);
  };

  return (
    <section
      aria-label="سطل بازیافت اسناد"
      data-testid="super-admin-recycle-bin-section"
      className="min-w-0 space-y-3"
    >
      {/* Section Header Bar (strictly zero orange CTAs) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-semantic-danger-tint)] text-[var(--vault-semantic-danger)]">
            <TrashBinIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[13px] font-bold text-[var(--vault-workspace-text-primary)]">
                سطل بازیافت اسناد
              </h2>
              {pagination && (
                <span
                  data-testid="recycle-bin-total-badge"
                  className="tabular-cell inline-flex items-center rounded-full border border-[var(--vault-border-divider)] bg-[var(--vault-surface-active-pill)] px-2 py-0.5 text-[10px] font-semibold text-[var(--vault-workspace-text-secondary)]"
                >
                  {toPersianDigits(pagination.total_items)} سند
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--vault-workspace-text-muted)]">
              اسناد منتقل‌شده از مخزن فعال تا زمان بازیابی به پوشه مبدأ یا امحای دائمی با تأیید
              دوگانه در این بخش نگهداری می‌شوند.
            </p>
          </div>
        </div>

        {hasRecycleBinApi && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadRecycleBin(page)}
            className="inline-flex h-[32px] shrink-0 items-center gap-1.5 rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
          >
            <RefreshIcon className="h-3.5 w-3.5 shrink-0" />
            <span>بروزرسانی سطل بازیافت</span>
          </button>
        )}
      </div>

      {notice && <AdminNoticeBanner message={notice} />}

      {restoreWarnings.length > 0 && (
        <div
          data-testid="recycle-bin-restore-warnings"
          className="space-y-2"
        >
          {restoreWarnings.map((warningCode) => (
            <AdminWarningBanner
              key={warningCode}
              message={RESTORE_WARNING_MESSAGES[warningCode]}
              action={
                <button
                  type="button"
                  onClick={() =>
                    setRestoreWarnings((prev) => prev.filter((code) => code !== warningCode))
                  }
                  className="rounded-[7px] border border-[#F59E0B]/35 bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-warning)] transition hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
                >
                  متوجه شدم
                </button>
              }
            />
          ))}
        </div>
      )}

      {loading ? (
        <AdminSkeletonRows rows={3} label="در حال بارگذاری سطل بازیافت اسناد..." />
      ) : error ? (
        <AdminErrorAlert message={error} onRetry={() => void loadRecycleBin(page)} />
      ) : items.length === 0 ? (
        <AdminEmptyState
          title="سندی در سطل بازیافت وجود ندارد."
          description="اسنادی که توسط مدیر ارشد به سطل بازیافت منتقل شوند در این بخش برای بازیابی یا امحای دائمی نمایش داده می‌شوند."
        />
      ) : (
        <div className="min-w-0 space-y-2.5">
          <AdminTableShell ariaLabel="جدول سطل بازیافت اسناد">
            <thead>
              <tr className={ADMIN_THEAD_ROW_CLASS}>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  شماره و مبدأ سند
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  طبقه‌بندی
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  پوشه مبدأ
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نسخه‌ها
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  زمان انتقال (شمسی)
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  مدیر انتقال‌دهنده و دلیل
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  عملیات
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const formattedDeletedAt = formatJalaliDateTimeFromIso(item.deleted_at, {
                  persianDigits: true,
                });
                const formattedDocDate = toPersianDigits(
                  item.document_date_jalali || formatJalaliDateFromIso(item.document_date),
                );
                const actorLabel =
                  item.deleted_by_display_name || item.deleted_by_user_id.slice(0, 8);

                return (
                  <tr
                    key={item.id}
                    data-testid="recycle-bin-row"
                    className={ADMIN_TBODY_ROW_CLASS}
                  >
                    {/* Col 1: Document Number, Source & Jalali Document Date */}
                    <td className={ADMIN_TD_CLASS}>
                      <div className="min-w-[140px] space-y-0.5">
                        <div
                          dir="ltr"
                          title={item.document_number}
                          className="tabular-cell truncate text-right font-semibold text-[var(--vault-workspace-text-primary)]"
                        >
                          {item.document_number}
                        </div>
                        <div
                          title={item.document_source}
                          className="max-w-[200px] truncate text-[11px] text-[var(--vault-workspace-text-secondary)]"
                        >
                          {item.document_source}
                        </div>
                        <div
                          dir="ltr"
                          className="tabular-cell text-right text-[10px] text-[var(--vault-workspace-text-muted)]"
                        >
                          {formattedDocDate}
                        </div>
                      </div>
                    </td>

                    {/* Col 2: Classification Badge */}
                    <td className={ADMIN_TD_CLASS}>
                      <ClassificationBadge level={item.classification_level} variant="dark" />
                    </td>

                    {/* Col 3: Original Folder Name + Stage 1 Path Snapshot */}
                    <td className={ADMIN_TD_CLASS}>
                      <div className="min-w-[120px] space-y-0.5">
                        <div className="font-medium text-[var(--vault-workspace-text-primary)]">
                          {item.folder_name}
                        </div>
                        {item.folder_path && (
                          <div
                            title={item.folder_path}
                            className="max-w-[200px] truncate text-[11px] text-[var(--vault-workspace-text-muted)]"
                          >
                            {item.folder_path}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Col 4: Version Count */}
                    <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                      <div className="flex flex-col gap-0.5">
                        <span
                          dir="ltr"
                          className="tabular-cell inline-flex w-fit items-center rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)]"
                        >
                          v{toPersianDigits(item.current_version_number)}
                        </span>
                        <span className="tabular-cell text-[10px] text-[var(--vault-workspace-text-muted)]">
                          {toPersianDigits(item.version_count)} نسخه
                        </span>
                      </div>
                    </td>

                    {/* Col 5: Solar Hijri (Jalali) Deletion Timestamp */}
                    <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                      <span
                        dir="ltr"
                        data-testid={`recycle-bin-deleted-at-${item.id}`}
                        className="tabular-cell inline-block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
                      >
                        {formattedDeletedAt}
                      </span>
                    </td>

                    {/* Col 6: Deleting Super Admin + Deletion Reason */}
                    <td className={ADMIN_TD_CLASS}>
                      <div className="min-w-[160px] max-w-[260px] space-y-0.5">
                        <div className="text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]">
                          {actorLabel}
                        </div>
                        <p
                          title={item.deletion_reason}
                          className="line-clamp-2 break-words text-[11px] leading-relaxed text-[var(--vault-workspace-text-muted)]"
                        >
                          {item.deletion_reason}
                        </p>
                      </div>
                    </td>

                    {/* Col 7: Distinct Row Actions (zero orange CTAs) */}
                    <td className={`${ADMIN_TD_CLASS} whitespace-nowrap`}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`recycle-bin-restore-${item.id}`}
                          onClick={() => setRestoringItem(item)}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-success)] transition hover:opacity-90 vault-focus-ring"
                        >
                          <RestoreIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>بازیابی سند</span>
                        </button>

                        <button
                          type="button"
                          data-testid={`recycle-bin-purge-${item.id}`}
                          onClick={() => setPurgingItem(item)}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--vault-semantic-danger)] transition hover:opacity-90 vault-focus-ring"
                        >
                          <TrashBinIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>امحای دائمی</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTableShell>

          {pagination && (
            <AdminPaginationBar
              pagination={pagination}
              onPageChange={(nextPage) => void loadRecycleBin(nextPage)}
              disabled={loading}
            />
          )}
        </div>
      )}

      {restoringItem && (
        <RestoreDocumentModal
          item={restoringItem}
          onClose={() => setRestoringItem(null)}
          onSubmit={handleRestoreSubmit}
          onUnauthorized={onUnauthorized}
        />
      )}

      {purgingItem && (
        <PermanentPurgeDocumentModal
          item={purgingItem}
          onClose={() => setPurgingItem(null)}
          onSubmit={handlePurgeSubmit}
          onUnauthorized={onUnauthorized}
        />
      )}
    </section>
  );
};
