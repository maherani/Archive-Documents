import React from "react";

interface SystemTagChipsProps {
  tags: readonly string[];
  onSelectTag?: (tag: string) => void;
  emptyText?: string;
}

/**
 * Displays locked, read-only hierarchical ancestor System Tags (`FR-026`, `FR-027`).
 * Never exposes tag deletion or manual editing controls.
 */
export const SystemTagChips: React.FC<SystemTagChipsProps> = ({
  tags,
  onSelectTag,
  emptyText = "بدون برچسب نیاکان (ریشه)",
}) => {
  if (tags.length === 0) {
    return <span className="text-xs text-slate-400">{emptyText}</span>;
  }

  return (
    <div className="flex flex-wrap gap-1.5" aria-label="برچسب‌های سیستمی قفل‌شده">
      {tags.map((tag, idx) =>
        onSelectTag ? (
          <button
            key={`${tag}-${idx}`}
            type="button"
            onClick={() => onSelectTag(tag)}
            title="برچسب سیستمی قفل‌شده (فقط‌خواندنی) — کلیک برای افزودن به فیلتر AND"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800"
          >
            <span aria-hidden="true">🔒</span>
            <span>{tag}</span>
          </button>
        ) : (
          <span
            key={`${tag}-${idx}`}
            title="برچسب سیستمی قفل‌شده (فقط‌خواندنی)"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
          >
            <span aria-hidden="true">🔒</span>
            <span>{tag}</span>
          </span>
        ),
      )}
    </div>
  );
};
