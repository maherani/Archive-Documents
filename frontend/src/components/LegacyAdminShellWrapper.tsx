import React from "react";

export interface LegacyAdminShellWrapperProps {
  title: string;
  subtitle: string;
  roleScopeLabel: string;
  children: React.ReactNode;
}

/**
 * Dark-surface framing container for Slice 5 RBAC administration views
 * (`GroupAdminPage` and `SuperAdminPage`) inside the `#090B0F` authenticated App Shell.
 *
 * Preserves `data-testid="legacy-admin-shell-wrapper"` and `bg-[var(--vault-surface-primary)]`
 * for unmodified Slice 2 shell regression tests while rendering a seamless dark canvas.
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

      <div className="min-w-0 text-[var(--vault-workspace-text-primary)]">
        {children}
      </div>
    </section>
  );
};
