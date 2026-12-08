import React from "react";

import { parseJalaliDate } from "../utils/jalali";
import { CalendarIcon } from "./WorkspaceIcons";

export interface DarkJalaliDateInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
}

/**
 * Consistent dark RTL Solar Hijri (Jalali) text input (`Q3 = A`) shared by
 * `UploadDocumentModal` and `MetadataEditModal`, matching Slice 2's `JalaliDateRangePicker`
 * visual grammar with live strict leap-year feedback via `parseJalaliDate`.
 *
 * Intentionally emits polite inline field hint text bound via `aria-describedby` (rather than
 * a second `role="alert"`) so each modal keeps a single unambiguous `role="alert"` banner.
 */
export const DarkJalaliDateInput: React.FC<DarkJalaliDateInputProps> = ({
  id,
  label,
  value,
  onChange,
  disabled = false,
  required = true,
}) => {
  const trimmed = value.trim();
  const isInvalid = trimmed.length > 0 && parseJalaliDate(trimmed) === null;
  const hintId = `${id}-hint`;

  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[var(--vault-workspace-text-secondary)]"
      >
        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[var(--vault-workspace-text-muted)]" />
        <span>{label}</span>
      </label>

      <input
        id={id}
        type="text"
        dir="ltr"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        placeholder="1403/06/15"
        value={value}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? hintId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`tabular-cell h-[38px] w-full min-w-0 rounded-[8px] border bg-[var(--vault-surface-elevated)] px-3 text-[12px] font-medium text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition disabled:cursor-not-allowed disabled:opacity-60 vault-focus-ring ${
          isInvalid
            ? "border-[#EF4444]/60 focus:border-[#EF4444]"
            : "border-[var(--vault-border-divider)] focus:border-[#F26513]/70"
        }`}
      />

      {isInvalid && (
        <p
          id={hintId}
          data-testid={`${id}-invalid-hint`}
          className="mt-1 text-[11px] font-medium text-[var(--vault-error-text)]"
        >
          تاریخ شمسی نامعتبر است (قالب YYYY/MM/DD و رعایت سال کبیسه).
        </p>
      )}
    </div>
  );
};
