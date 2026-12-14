import React from "react";

import { LockIcon } from "./WorkspaceIcons";

interface SystemTagChipsProps {
  tags: readonly string[];
  onSelectTag?: (tag: string) => void;
  emptyText?: string;
  variant?: "light" | "dark";
}

/**
 * Displays locked, read-only hierarchical ancestor System Tags (`FR-026`, `FR-027`).
 * Never exposes tag deletion or manual editing controls.
 */
export const SystemTagChips: React.FC<SystemTagChipsProps> = ({
  tags,
  onSelectTag,
  emptyText = "بدون برچسب نیاکان (ریشه)",
  variant = "light",
}) => {
  if (tags.length === 0) {
    return (
      <span
        className={
          variant === "dark"
            ? "text-[11px] text-[var(--vault-workspace-text-muted)]"
            : "text-xs text-slate-400"
        }
      >
        {emptyText}
      </span>
    );
  }

  const interactiveClass =
    variant === "dark"
      ? "inline-flex max-w-[140px] items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[7px] py-[3px] text-[11px] font-normal text-[var(--vault-workspace-text-secondary)] transition hover:border-[#3E4A5E] hover:bg-[var(--vault-surface-active-pill)] hover:text-[var(--vault-workspace-text-primary)] vault-focus-ring"
      : "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800";

  const staticClass =
    variant === "dark"
      ? "inline-flex max-w-[140px] items-center gap-1 rounded-[6px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[7px] py-[3px] text-[11px] font-normal text-[var(--vault-workspace-text-secondary)]"
      : "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700";

  return (
    <div className="flex flex-wrap gap-1.5" aria-label="برچسب‌های سیستمی قفل‌شده">
      {tags.map((tag, idx) =>
        onSelectTag ? (
          <button
            key={`${tag}-${idx}`}
            type="button"
            onClick={() => onSelectTag(tag)}
            title={`${tag} — برچسب سیستمی قفل‌شده (فقط‌خواندنی) — کلیک برای افزودن به فیلتر AND`}
            className={interactiveClass}
          >
            {variant === "dark" ? (
              <LockIcon className="h-[10px] w-[10px] shrink-0 text-[var(--vault-workspace-text-muted)]" />
            ) : (
              <span aria-hidden="true">🔒</span>
            )}
            <span className={variant === "dark" ? "truncate" : undefined}>{tag}</span>
          </button>
        ) : (
          <span
            key={`${tag}-${idx}`}
            title={`${tag} — برچسب سیستمی قفل‌شده (فقط‌خواندنی)`}
            className={staticClass}
          >
            {variant === "dark" ? (
              <LockIcon className="h-[10px] w-[10px] shrink-0 text-[var(--vault-workspace-text-muted)]" />
            ) : (
              <span aria-hidden="true">🔒</span>
            )}
            <span className={variant === "dark" ? "truncate" : undefined}>{tag}</span>
          </span>
        ),
      )}
    </div>
  );
};
