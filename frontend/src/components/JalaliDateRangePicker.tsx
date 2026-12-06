import React from "react";

import { validateJalaliDateRange } from "../utils/jalali";
import { CalendarIcon } from "./WorkspaceIcons";

interface JalaliDateRangePickerProps {
  dateFrom: string;
  dateTo: string;
  onChangeFrom: (value: string) => void;
  onChangeTo: (value: string) => void;
}

/**
 * Dual Solar Hijri (Jalali) date-range input styled with locked Vault Dark Tokens
 * (`#151A23` inputs, `#232A36` borders, `#F1F5F9` `tabular-nums`, `#F26513` focus ring)
 * while preserving exact Persian accessible labels and live leap-year / inverted-range validation.
 */
export const JalaliDateRangePicker: React.FC<JalaliDateRangePickerProps> = ({
  dateFrom,
  dateTo,
  onChangeFrom,
  onChangeTo,
}) => {
  const validation = validateJalaliDateRange(dateFrom, dateTo);
  const hasError = !validation.ok;

  const inputBaseClass = `tabular-cell h-[35px] w-full rounded-[8px] border bg-[var(--vault-surface-elevated)] px-3 text-[12px] font-medium text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] transition vault-focus-ring ${
    hasError
      ? "border-[#EF4444]/60 focus:border-[#EF4444]"
      : "border-[var(--vault-border-divider)] focus:border-[#F26513]/70"
  }`;

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label
            htmlFor="jalali-date-from"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            <CalendarIcon className="h-3 w-3 shrink-0 text-[var(--vault-workspace-text-muted)]" />
            <span>از تاریخ سند (شمسی)</span>
          </label>
          <input
            id="jalali-date-from"
            type="text"
            dir="ltr"
            placeholder="1403/01/01"
            value={dateFrom}
            aria-invalid={hasError}
            onChange={(e) => onChangeFrom(e.target.value)}
            className={inputBaseClass}
          />
        </div>
        <div>
          <label
            htmlFor="jalali-date-to"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]"
          >
            <CalendarIcon className="h-3 w-3 shrink-0 text-[var(--vault-workspace-text-muted)]" />
            <span>تا تاریخ سند (شمسی)</span>
          </label>
          <input
            id="jalali-date-to"
            type="text"
            dir="ltr"
            placeholder="1403/12/30"
            value={dateTo}
            aria-invalid={hasError}
            onChange={(e) => onChangeTo(e.target.value)}
            className={inputBaseClass}
          />
        </div>
      </div>
      {!validation.ok && (
        <p
          role="alert"
          className="rounded-[8px] border border-[#EF4444]/30 bg-[var(--vault-semantic-danger-tint)] px-2.5 py-1.5 text-[11px] font-medium text-[#FCA5A5]"
        >
          {validation.error}
        </p>
      )}
    </div>
  );
};
