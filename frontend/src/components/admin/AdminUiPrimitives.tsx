import React from "react";

import type { EffectivePermission, FolderRequestStatus, PaginationMeta } from "../../api/client";
import {
  AUDIT_OUTCOME_META,
  EFFECTIVE_PERMISSION_META,
  REQUEST_STATUS_META,
  type SemanticTone,
} from "../../utils/adminPanelHelpers";
import { toPersianDigits } from "../../utils/persian";

/**
 * Shared dark RTL administration UI primitives for Slice 5 (`GroupAdminPage` & `SuperAdminPage`).
 *
 * Visual & governance contract:
 * - Consumes exclusively the 36 locked `Vault Dark Tokens` from `index.css` & `tailwind.config.ts`.
 * - Enforces crisp borderless-column high-density tables with `#12161E` sticky headers and
 *   `1px #232A36` horizontal row dividers.
 * - Keeps primary orange `#F26513` strictly to at most 1 CTA per active view/modal and the `2px`
 *   active `Underline` tab indicator.
 */

const TONE_CLASSES: Record<SemanticTone, string> = {
  success:
    "border-[#22C55E]/25 bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)]",
  info: "border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] text-[var(--vault-semantic-info)]",
  warning:
    "border-[#F59E0B]/25 bg-[var(--vault-semantic-warning-tint)] text-[var(--vault-semantic-warning)]",
  danger:
    "border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] text-[var(--vault-semantic-danger)]",
  neutral:
    "border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-secondary)]",
};

export interface AdminSemanticBadgeProps {
  label: string;
  tone: SemanticTone;
  title?: string;
  className?: string;
}

export const AdminSemanticBadge: React.FC<AdminSemanticBadgeProps> = ({
  label,
  tone,
  title,
  className = "",
}) => (
  <span
    title={title}
    className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight ${TONE_CLASSES[tone]} ${className}`}
  >
    <span className="truncate">{label}</span>
  </span>
);

export const EffectivePermissionBadge: React.FC<{ permission: EffectivePermission }> = ({
  permission,
}) => {
  const meta = EFFECTIVE_PERMISSION_META[permission];
  return <AdminSemanticBadge label={meta.label} tone={meta.tone} />;
};

export const RequestStatusBadge: React.FC<{ status: FolderRequestStatus }> = ({ status }) => {
  const meta = REQUEST_STATUS_META[status] ?? { label: status, tone: "neutral" as const };
  return <AdminSemanticBadge label={meta.label} tone={meta.tone} />;
};

export const AuditOutcomeBadge: React.FC<{ outcome: "SUCCESS" | "DENIED" | "FAILED" }> = ({
  outcome,
}) => {
  const meta = AUDIT_OUTCOME_META[outcome] ?? { label: outcome, tone: "neutral" as const };
  return <AdminSemanticBadge label={meta.label} tone={meta.tone} />;
};

export interface AdminPanelHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  headingLevel?: "h1" | "h2";
}

export const AdminPanelHeader: React.FC<AdminPanelHeaderProps> = ({
  title,
  subtitle,
  badge,
  action,
  headingLevel = "h1",
}) => {
  const HeadingTag = headingLevel;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-4 py-3.5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <HeadingTag className="text-[15px] font-bold text-[var(--vault-workspace-text-primary)]">
            {title}
          </HeadingTag>
          {badge}
        </div>
        {subtitle && (
          <p className="text-[12px] text-[var(--vault-workspace-text-secondary)]">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
};

export interface AdminKpiCardProps {
  label: string;
  value: number | string;
  hint?: string;
  tone?: SemanticTone;
}

export const AdminKpiCard: React.FC<AdminKpiCardProps> = ({
  label,
  value,
  hint,
  tone = "neutral",
}) => {
  const accentTextClass =
    tone === "success"
      ? "text-[var(--vault-semantic-success)]"
      : tone === "info"
        ? "text-[var(--vault-semantic-info)]"
        : tone === "warning"
          ? "text-[var(--vault-semantic-warning)]"
          : tone === "danger"
            ? "text-[var(--vault-semantic-danger)]"
            : "text-[var(--vault-workspace-text-primary)]";

  return (
    <div className="min-w-0 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-3">
      <div className="truncate text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
        {label}
      </div>
      <div className={`tabular-cell mt-1 text-[18px] font-bold leading-tight ${accentTextClass}`}>
        {typeof value === "number" ? toPersianDigits(String(value)) : value}
      </div>
      {hint && (
        <div className="mt-1 truncate text-[10px] text-[var(--vault-workspace-text-muted)]">
          {hint}
        </div>
      )}
    </div>
  );
};

export interface AdminUnderlineTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface AdminUnderlineTabsProps<T extends string> {
  ariaLabel: string;
  tabs: readonly AdminUnderlineTabItem<T>[];
  activeTab: T;
  onChange: (tabId: T) => void;
}

export function AdminUnderlineTabs<T extends string>({
  ariaLabel,
  tabs,
  activeTab,
  onChange,
}: AdminUnderlineTabsProps<T>): React.ReactElement {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-1 overflow-x-auto border-b border-[var(--vault-border-divider)]"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-3.5 py-2.5 text-[12px] font-semibold transition vault-focus-ring ${
              isActive
                ? "text-[var(--vault-workspace-text-primary)]"
                : "text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`tabular-cell rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  isActive
                    ? "bg-[var(--vault-accent-orange-tint-12)] text-[var(--vault-accent-orange-start)]"
                    : "bg-[var(--vault-surface-elevated)] text-[var(--vault-workspace-text-muted)]"
                }`}
              >
                {toPersianDigits(String(tab.count))}
              </span>
            )}
            {isActive && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-[var(--vault-accent-orange-start)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface AdminSkeletonRowsProps {
  rows?: number;
  label?: string;
}

export const AdminSkeletonRows: React.FC<AdminSkeletonRowsProps> = ({
  rows = 4,
  label = "در حال بارگذاری اطلاعات...",
}) => (
  <div
    role="status"
    aria-label={label}
    className="space-y-2.5 rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-4"
  >
    <span className="sr-only">{label}</span>
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="vault-skeleton-shimmer h-9 w-full rounded-[8px] border border-[var(--vault-border-divider)]/60"
      />
    ))}
  </div>
);

export interface AdminEmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const AdminEmptyState: React.FC<AdminEmptyStateProps> = ({
  title,
  description,
  action,
}) => (
  <div className="flex flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-4 py-8 text-center">
    <p className="text-[13px] font-semibold text-[var(--vault-workspace-text-primary)]">{title}</p>
    {description && (
      <p className="max-w-md text-[12px] text-[var(--vault-workspace-text-muted)]">{description}</p>
    )}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export interface AdminErrorAlertProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export const AdminErrorAlert: React.FC<AdminErrorAlertProps> = ({
  message,
  onRetry,
  retryLabel = "تلاش مجدد",
}) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--vault-error-border)] bg-[var(--vault-semantic-danger-tint)] px-3.5 py-2.5 text-[12px] text-[var(--vault-error-text)]"
  >
    <span className="min-w-0 flex-1 leading-relaxed">{message}</span>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-[8px] border border-[var(--vault-error-border)] bg-[var(--vault-surface-elevated)] px-3 py-1 text-[11px] font-semibold text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] vault-focus-ring"
      >
        {retryLabel}
      </button>
    )}
  </div>
);

export const AdminNoticeBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    className="rounded-[10px] border border-[#22C55E]/30 bg-[var(--vault-semantic-success-tint)] px-3.5 py-2.5 text-[12px] font-medium text-[var(--vault-semantic-success)]"
  >
    {message}
  </div>
);

export const AdminWarningBanner: React.FC<{ message: string; action?: React.ReactNode }> = ({
  message,
  action,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#F59E0B]/30 bg-[var(--vault-semantic-warning-tint)] px-3.5 py-2.5 text-[12px] text-[var(--vault-semantic-warning)]">
    <span className="min-w-0 flex-1 leading-relaxed">{message}</span>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export interface AdminTableShellProps {
  ariaLabel: string;
  children: React.ReactNode;
}

export const AdminTableShell: React.FC<AdminTableShellProps> = ({ ariaLabel, children }) => (
  <div className="min-w-0 overflow-hidden rounded-[12px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)]">
    <div className="overflow-x-auto">
      <table aria-label={ariaLabel} className="w-full min-w-full border-collapse text-right">
        {children}
      </table>
    </div>
  </div>
);

export const ADMIN_THEAD_ROW_CLASS =
  "sticky top-0 z-10 border-b border-[var(--vault-border-divider)] bg-[var(--vault-surface-table-header)] text-[11px] font-semibold text-[var(--vault-workspace-text-secondary)]";

export const ADMIN_TH_CLASS = "whitespace-nowrap px-3.5 py-2.5 text-right font-semibold";

export const ADMIN_TBODY_ROW_CLASS =
  "border-b border-[var(--vault-border-divider)] last:border-b-0 transition hover:bg-[var(--vault-surface-active-pill)]/60";

export const ADMIN_TD_CLASS =
  "px-3.5 py-2.5 align-middle text-[12px] text-[var(--vault-workspace-text-primary)]";

export interface AdminPaginationBarProps {
  pagination: PaginationMeta;
  onPageChange: (nextPage: number) => void;
  disabled?: boolean;
}

export const AdminPaginationBar: React.FC<AdminPaginationBarProps> = ({
  pagination,
  onPageChange,
  disabled = false,
}) => {
  const totalPages = Math.max(pagination.total_pages, 1);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3.5 py-2 text-[11px] text-[var(--vault-workspace-text-secondary)]">
      <div className="tabular-cell">
        مجموع <strong className="text-[var(--vault-workspace-text-primary)]">{toPersianDigits(String(pagination.total_items))}</strong> مورد — صفحه{" "}
        <strong className="text-[var(--vault-workspace-text-primary)]">{toPersianDigits(String(pagination.page))}</strong> از{" "}
        <strong className="text-[var(--vault-workspace-text-primary)]">{toPersianDigits(String(totalPages))}</strong>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
          className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
        >
          قبلی
        </button>
        <button
          type="button"
          disabled={disabled || pagination.page >= totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
          className="rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--vault-workspace-text-primary)] transition hover:bg-[var(--vault-surface-active-pill)] disabled:cursor-not-allowed disabled:opacity-45 vault-focus-ring"
        >
          بعدی
        </button>
      </div>
    </div>
  );
};
