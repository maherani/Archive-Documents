import React from "react";

import { validateJalaliDateRange } from "../utils/jalali";

interface JalaliDateRangePickerProps {
  dateFrom: string;
  dateTo: string;
  onChangeFrom: (value: string) => void;
  onChangeTo: (value: string) => void;
}

/**
 * Dual Solar Hijri (Jalali) date-range input with live leap-year and inverted-range validation.
 */
export const JalaliDateRangePicker: React.FC<JalaliDateRangePickerProps> = ({
  dateFrom,
  dateTo,
  onChangeFrom,
  onChangeTo,
}) => {
  const validation = validateJalaliDateRange(dateFrom, dateTo);

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="jalali-date-from" className="mb-1 block text-xs font-medium text-slate-600">
            از تاریخ سند (شمسی)
          </label>
          <input
            id="jalali-date-from"
            type="text"
            dir="ltr"
            placeholder="1403/01/01"
            value={dateFrom}
            onChange={(e) => onChangeFrom(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <div>
          <label htmlFor="jalali-date-to" className="mb-1 block text-xs font-medium text-slate-600">
            تا تاریخ سند (شمسی)
          </label>
          <input
            id="jalali-date-to"
            type="text"
            dir="ltr"
            placeholder="1403/12/30"
            value={dateTo}
            onChange={(e) => onChangeTo(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>
      </div>
      {!validation.ok && (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {validation.error}
        </p>
      )}
    </div>
  );
};
