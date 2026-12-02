import React from "react";

import type { ClassificationLevel } from "../api/client";

export const CLASSIFICATION_LABELS: Record<ClassificationLevel, string> = {
  PUBLIC: "عادی",
  INTERNAL: "داخلی",
  CONFIDENTIAL: "محرمانه",
  RESTRICTED: "خیلی محرمانه",
};

const CLASSIFICATION_STYLES: Record<ClassificationLevel, string> = {
  PUBLIC: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INTERNAL: "bg-sky-50 text-sky-800 border-sky-200",
  CONFIDENTIAL: "bg-amber-50 text-amber-900 border-amber-300",
  RESTRICTED: "bg-rose-50 text-rose-900 border-rose-300",
};

export const CLASSIFICATION_OPTIONS: readonly ClassificationLevel[] = [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
];

interface ClassificationBadgeProps {
  level: ClassificationLevel;
}

export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({ level }) => {
  return (
    <span
      title="برچسب سطح طبقه‌بندی صرفاً اطلاع‌رسانی و قابل جست‌وجو است (محدودکننده دسترسی نیست)"
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${CLASSIFICATION_STYLES[level]}`}
    >
      {CLASSIFICATION_LABELS[level]}
    </span>
  );
};

interface ClassificationSelectProps {
  id?: string;
  value: ClassificationLevel | "";
  onChange: (value: ClassificationLevel | "") => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  required?: boolean;
  ariaLabel?: string;
}

export const ClassificationSelect: React.FC<ClassificationSelectProps> = ({
  id,
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = "همه سطوح طبقه‌بندی",
  required = false,
  ariaLabel = "سطح طبقه‌بندی",
}) => {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value as ClassificationLevel | "")}
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {CLASSIFICATION_OPTIONS.map((lvl) => (
        <option key={lvl} value={lvl}>
          {CLASSIFICATION_LABELS[lvl]}
        </option>
      ))}
    </select>
  );
};
