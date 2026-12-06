import React from "react";

import type { ClassificationLevel } from "../api/client";

export const CLASSIFICATION_LABELS: Record<ClassificationLevel, string> = {
  PUBLIC: "عادی",
  INTERNAL: "داخلی",
  CONFIDENTIAL: "محرمانه",
  RESTRICTED: "خیلی محرمانه",
};

const CLASSIFICATION_STYLES_LIGHT: Record<ClassificationLevel, string> = {
  PUBLIC: "bg-emerald-50 text-emerald-800 border-emerald-200",
  INTERNAL: "bg-sky-50 text-sky-800 border-sky-200",
  CONFIDENTIAL: "bg-amber-50 text-amber-900 border-amber-300",
  RESTRICTED: "bg-rose-50 text-rose-900 border-rose-300",
};

const CLASSIFICATION_STYLES_DARK: Record<ClassificationLevel, string> = {
  PUBLIC:
    "bg-[var(--vault-semantic-success-tint)] text-[var(--vault-semantic-success)] border-[#22C55E]/20",
  INTERNAL:
    "bg-[var(--vault-semantic-info-tint)] text-[var(--vault-semantic-info)] border-[#38BDF8]/20",
  CONFIDENTIAL:
    "bg-[var(--vault-semantic-warning-tint)] text-[var(--vault-semantic-warning)] border-[#F59E0B]/20",
  RESTRICTED:
    "bg-[var(--vault-semantic-danger-tint)] text-[var(--vault-semantic-danger)] border-[#EF4444]/20",
};

export const CLASSIFICATION_OPTIONS: readonly ClassificationLevel[] = [
  "PUBLIC",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
];

interface ClassificationBadgeProps {
  level: ClassificationLevel;
  variant?: "light" | "dark";
}

export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  level,
  variant = "light",
}) => {
  const paletteClass =
    variant === "dark"
      ? `px-[9px] py-[3px] text-[11px] font-semibold ${CLASSIFICATION_STYLES_DARK[level]}`
      : `px-2.5 py-0.5 text-xs font-medium ${CLASSIFICATION_STYLES_LIGHT[level]}`;

  return (
    <span
      title="برچسب سطح طبقه‌بندی صرفاً اطلاع‌رسانی و قابل جست‌وجو است (محدودکننده دسترسی نیست)"
      className={`inline-flex items-center rounded-full border ${paletteClass}`}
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
  variant?: "light" | "dark";
}

export const ClassificationSelect: React.FC<ClassificationSelectProps> = ({
  id,
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = "همه سطوح طبقه‌بندی",
  required = false,
  ariaLabel = "سطح طبقه‌بندی",
  variant = "light",
}) => {
  const selectClassName =
    variant === "dark"
      ? "h-[35px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-xs text-[var(--vault-workspace-text-primary)] vault-focus-ring"
      : "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";

  const optionClassName =
    variant === "dark" ? "bg-[#151A23] text-[#F1F5F9]" : undefined;

  return (
    <select
      id={id}
      aria-label={ariaLabel}
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value as ClassificationLevel | "")}
      className={selectClassName}
    >
      {allowEmpty && (
        <option value="" className={optionClassName}>
          {emptyLabel}
        </option>
      )}
      {CLASSIFICATION_OPTIONS.map((lvl) => (
        <option key={lvl} value={lvl} className={optionClassName}>
          {CLASSIFICATION_LABELS[lvl]}
        </option>
      ))}
    </select>
  );
};
