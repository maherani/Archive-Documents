import React, { useCallback, useEffect, useRef, useState } from "react";

import {
  type ArchiveApiClient,
  type AuditLogResponse,
  type AuditLogSearchParams,
  type PaginationMeta,
} from "../../api/client";
import {
  ACCESS_PATH_LABELS,
  createRequestSequenceGuard,
  formatSafeAdminError,
  isUnauthorizedError,
  validateAuditDateFilters,
} from "../../utils/adminPanelHelpers";
import { formatJalaliDateTimeFromIso } from "../../utils/jalali";
import { DarkJalaliDateInput } from "../DarkJalaliDateInput";
import { AuditLogIcon, ShieldLockIcon } from "../WorkspaceIcons";
import {
  ADMIN_TBODY_ROW_CLASS,
  ADMIN_TD_CLASS,
  ADMIN_TH_CLASS,
  ADMIN_THEAD_ROW_CLASS,
  AdminEmptyState,
  AdminErrorAlert,
  AdminPaginationBar,
  AdminSemanticBadge,
  AdminSkeletonRows,
  AdminTableShell,
  AuditOutcomeBadge,
} from "./AdminUiPrimitives";

export interface SuperAdminAuditTabProps {
  client: ArchiveApiClient;
  onUnauthorized?: (persianMessage?: string) => void;
}

const DEFAULT_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: 25,
  total_items: 0,
  total_pages: 0,
};

/**
 * Super Admin Tab 3 — «گزارش‌های ممیزی» (`T028`).
 *
 * Strictly Append-Only & Immutable compliance audit log inspector:
 * - Prominent Persian immutability notice («گزارش ممیزی تغییرناپذیر و فقط‌افزودنی — Append-Only»).
 * - Strictly ZERO delete, edit, truncate, or purge controls anywhere in the DOM.
 * - Dark `DarkJalaliDateInput` date-range filter with strict client-side leap-year & range guard.
 * - `tabular-cell` + `dir="ltr"` isolation on Jalali timestamps, action types, HTTP status codes, and IDs.
 */
export const SuperAdminAuditTab: React.FC<SuperAdminAuditTabProps> = ({
  client,
  onUnauthorized,
}) => {
  const [logs, setLogs] = useState<AuditLogResponse[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(DEFAULT_PAGINATION);
  const [page, setPage] = useState<number>(1);

  // Filter draft controls
  const [actionTypeDraft, setActionTypeDraft] = useState<string>("");
  const [outcomeDraft, setOutcomeDraft] = useState<"" | "SUCCESS" | "DENIED" | "FAILED">("");
  const [accessPathDraft, setAccessPathDraft] = useState<
    "" | "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER"
  >("");
  const [dateFromDraft, setDateFromDraft] = useState<string>("");
  const [dateToDraft, setDateToDraft] = useState<string>("");

  // Applied server query filters
  const [appliedFilters, setAppliedFilters] = useState<AuditLogSearchParams>({});

  const [loading, setLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGuardRef = useRef(createRequestSequenceGuard());

  const loadAuditLogs = useCallback(async () => {
    const seq = loadGuardRef.current.next();
    setLoading(true);
    setError(null);
    try {
      const res =
        typeof client.listAdminAuditLogs === "function"
          ? await client.listAdminAuditLogs({
              ...appliedFilters,
              page,
              page_size: 25,
            })
          : { items: [], pagination: DEFAULT_PAGINATION };

      if (!loadGuardRef.current.isLatest(seq)) return;
      setLogs(res.items);
      setPagination(res.pagination ?? DEFAULT_PAGINATION);
    } catch (err) {
      if (!loadGuardRef.current.isLatest(seq)) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در بارگذاری گزارش‌های ممیزی سامانه."));
    } finally {
      if (loadGuardRef.current.isLatest(seq)) {
        setLoading(false);
      }
    }
  }, [appliedFilters, client, onUnauthorized, page]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const dateCheck = validateAuditDateFilters(dateFromDraft, dateToDraft);
    if (!dateCheck.ok) {
      setValidationError(dateCheck.error);
      return;
    }

    const nextParams: AuditLogSearchParams = {};
    if (actionTypeDraft.trim()) nextParams.action_type = actionTypeDraft.trim();
    if (outcomeDraft) nextParams.outcome = outcomeDraft;
    if (accessPathDraft) nextParams.access_path = accessPathDraft;
    if (dateCheck.fromFormatted) {
      nextParams.date_from = dateCheck.fromFormatted;
      nextParams.date_calendar = "jalali";
    }
    if (dateCheck.toFormatted) {
      nextParams.date_to = dateCheck.toFormatted;
      nextParams.date_calendar = "jalali";
    }

    setPage(1);
    setAppliedFilters(nextParams);
  };

  const handleResetFilters = () => {
    setActionTypeDraft("");
    setOutcomeDraft("");
    setAccessPathDraft("");
    setDateFromDraft("");
    setDateToDraft("");
    setValidationError(null);
    setPage(1);
    setAppliedFilters({});
  };

  return (
    <div data-testid="super-admin-audit-tab" className="min-w-0 space-y-4">
      {/* Strictly Append-Only Immutability Banner */}
      <div
        data-testid="audit-append-only-banner"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#38BDF8]/30 bg-[var(--vault-semantic-info-tint)] px-4 py-3"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <ShieldLockIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--vault-semantic-info)]" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-[12px] font-bold text-[var(--vault-semantic-info)]">
              گزارش ممیزی تغییرناپذیر و فقط‌افزودنی — Append-Only
            </p>
            <p className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
              تمامی رویدادها با سیاست امن Fail-Closed و قفل تغییرناپذیری پایگاه‌داده ثبت می‌شوند و هیچ عملیات ویرایش، حذف یا پاک‌سازی روی آن‌ها وجود ندارد.
            </p>
          </div>
        </div>

        <AdminSemanticBadge label="فقط‌افزودنی (Append-Only)" tone="info" />
      </div>

      {/* Dark Audit Filter Form */}
      <form
        noValidate
        onSubmit={handleApplyFilters}
        className="space-y-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-4"
      >
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="sa-audit-action-type"
              className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
            >
              نوع رویداد (action_type)
            </label>
            <input
              id="sa-audit-action-type"
              type="text"
              dir="ltr"
              placeholder="GROUP_ADMIN_ASSIGN"
              value={actionTypeDraft}
              onChange={(e) => setActionTypeDraft(e.target.value)}
              className="tabular-cell h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="sa-audit-outcome"
              className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
            >
              نتیجه رویداد
            </label>
            <select
              id="sa-audit-outcome"
              value={outcomeDraft}
              onChange={(e) =>
                setOutcomeDraft(e.target.value as "" | "SUCCESS" | "DENIED" | "FAILED")
              }
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                همه نتایج
              </option>
              <option value="SUCCESS" className="bg-[#151A23] text-[#F1F5F9]">
                موفق (SUCCESS)
              </option>
              <option value="DENIED" className="bg-[#151A23] text-[#F1F5F9]">
                مسدود/ردشده (DENIED)
              </option>
              <option value="FAILED" className="bg-[#151A23] text-[#F1F5F9]">
                ناموفق (FAILED)
              </option>
            </select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="sa-audit-access-path"
              className="block text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
            >
              مسیر دسترسی
            </label>
            <select
              id="sa-audit-access-path"
              value={accessPathDraft}
              onChange={(e) =>
                setAccessPathDraft(
                  e.target.value as "" | "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER",
                )
              }
              className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] vault-focus-ring"
            >
              <option value="" className="bg-[#151A23] text-[#F1F5F9]">
                همه مسیرها
              </option>
              <option value="UI_API" className="bg-[#151A23] text-[#F1F5F9]">
                رابط کاربری (UI_API)
              </option>
              <option value="PROGRAMMATIC_API" className="bg-[#151A23] text-[#F1F5F9]">
                رابط برنامه‌نویسی (PROGRAMMATIC_API)
              </option>
              <option value="BACKGROUND_WORKER" className="bg-[#151A23] text-[#F1F5F9]">
                پردازش پس‌زمینه (BACKGROUND_WORKER)
              </option>
            </select>
          </div>

          <DarkJalaliDateInput
            id="sa-audit-date-from"
            label="از تاریخ (شمسی)"
            value={dateFromDraft}
            onChange={setDateFromDraft}
            required={false}
          />

          <DarkJalaliDateInput
            id="sa-audit-date-to"
            label="تا تاریخ (شمسی)"
            value={dateToDraft}
            onChange={setDateToDraft}
            required={false}
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleResetFilters}
            className="h-[36px] rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-3.5 text-[12px] font-semibold text-[var(--vault-workspace-text-secondary)] transition hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
          >
            پاک‌سازی فیلترها
          </button>

          {/* Sole Orange #F26513 Primary CTA for Tab 3 */}
          <button
            type="submit"
            data-primary-cta="true"
            className="vault-cta-orange inline-flex h-[36px] items-center gap-1.5 rounded-[10px] px-4 text-[12px] font-bold text-[var(--vault-workspace-text-primary)] transition vault-focus-ring"
          >
            <AuditLogIcon className="h-3.5 w-3.5 shrink-0" />
            <span>اعمال فیلتر</span>
          </button>
        </div>
      </form>

      {validationError && <AdminErrorAlert message={validationError} />}
      {error && <AdminErrorAlert message={error} onRetry={() => void loadAuditLogs()} />}

      {/* High-Density Immutable Audit Log Table */}
      {loading ? (
        <AdminSkeletonRows rows={5} label="در حال بارگذاری گزارش‌های ممیزی..." />
      ) : logs.length === 0 ? (
        <AdminEmptyState
          title="رکورد ممیزی با فیلتر انتخاب‌شده یافت نشد."
          description="می‌توانید بازه تاریخ جلالی یا فیلترهای رویداد را گسترش دهید."
        />
      ) : (
        <div className="min-w-0 space-y-3">
          <AdminTableShell ariaLabel="گزارش ممیزی کل سامانه">
            <thead>
              <tr className={ADMIN_THEAD_ROW_CLASS}>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  زمان (شمسی)
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  کنشگر / نقش
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  رویداد
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  مسیر دسترسی
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  نتیجه
                </th>
                <th scope="col" className={ADMIN_TH_CLASS}>
                  کد دلیل / جزئیات امن
                </th>
              </tr>
            </thead>
            <tbody>
              {logs.map((entry) => {
                const httpStatus =
                  typeof entry.safe_details?.http_status === "number"
                    ? entry.safe_details.http_status
                    : null;
                const clientIp =
                  typeof entry.safe_details?.client_ip === "string"
                    ? entry.safe_details.client_ip
                    : null;
                return (
                  <tr key={entry.id} className={ADMIN_TBODY_ROW_CLASS}>
                    <td className={ADMIN_TD_CLASS}>
                      <span
                        dir="ltr"
                        className="tabular-cell whitespace-nowrap text-[11px] text-[var(--vault-workspace-text-secondary)]"
                      >
                        {formatJalaliDateTimeFromIso(entry.occurred_at, { persianDigits: true })}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="min-w-0 space-y-0.5">
                        <div
                          dir="ltr"
                          title={entry.actor_subject}
                          className="tabular-cell max-w-[150px] truncate font-mono text-[11px]"
                        >
                          {entry.actor_subject}
                        </div>
                        <div className="text-[10px] text-[var(--vault-workspace-text-muted)]">
                          {entry.actor_role_context}
                        </div>
                      </div>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <span dir="ltr" className="tabular-cell font-mono text-[11px]">
                        {entry.action_type}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
                        {ACCESS_PATH_LABELS[entry.access_path] ?? entry.access_path}
                      </span>
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <AuditOutcomeBadge outcome={entry.outcome} />
                    </td>
                    <td className={ADMIN_TD_CLASS}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          dir="ltr"
                          className="tabular-cell font-mono text-[11px] text-[var(--vault-workspace-text-secondary)]"
                        >
                          {entry.reason_code}
                        </span>
                        {httpStatus !== null && (
                          <span
                            dir="ltr"
                            className="tabular-cell rounded border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--vault-workspace-text-muted)]"
                          >
                            HTTP {httpStatus}
                          </span>
                        )}
                        {clientIp && (
                          <span
                            dir="ltr"
                            className="tabular-cell font-mono text-[10px] text-[var(--vault-workspace-text-muted)]"
                          >
                            {clientIp}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTableShell>

          {pagination.total_items > 0 && (
            <AdminPaginationBar
              pagination={pagination}
              onPageChange={(nextPage) => setPage(nextPage)}
              disabled={loading}
            />
          )}
        </div>
      )}
    </div>
  );
};
