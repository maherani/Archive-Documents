import React from "react";

export interface LegacyAdminShellWrapperProps {
  title: string;
  subtitle: string;
  roleScopeLabel: string;
  children: React.ReactNode;
}

/**
 * Lightweight dark-surface framing container for deferred Slice 5 RBAC administration views
 * (`GroupAdminPage` and `SuperAdminPage`) inside the Slice 2 `#090B0F` authenticated App Shell.
 *
 * Keeps internal v0.1.0 forms, tables, and test selectors 100% unmodified and legible on a clean
 * inner light surface while softening visual transition until full dark redesign in Slice 5 (`FR-011`).
 */
export const LegacyAdminShellWrapper: React.FC<LegacyAdminShellWrapperProps> = ({
  title,
  subtitle,
  roleScopeLabel,
  children,
}) => {
  return (
    <section
      data-testid="legacy-admin-shell-wrapper"
      aria-label={title}
      className="space-y-4 rounded-[14px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-primary)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--vault-border-divider)] pb-3">
        <div className="min-w-0">
          <h2 className="text-[14px] font-bold text-[var(--vault-workspace-text-primary)]">
            {title}
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--vault-workspace-text-secondary)]">
            {subtitle}
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center rounded-full border border-[#38BDF8]/25 bg-[var(--vault-semantic-info-tint)] px-2.5 py-1 text-[10px] font-semibold text-[var(--vault-semantic-info)]">
          {roleScopeLabel}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl bg-slate-50 p-4 text-slate-900">
        {children}
      </div>
    </section>
  );
};
