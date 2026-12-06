import React from "react";

import type { ClassificationLevel } from "../api/client";
import type { UploadCapability } from "../utils/vaultPermissions";
import { EyeReadOnlyIcon } from "./WorkspaceIcons";

export interface VaultToolbarProps {
  classificationFilter: ClassificationLevel | "";
  onClassificationChange: (next: ClassificationLevel | "") => void;
  uploadCapability: UploadCapability;
  onOpenUpload: () => void;
}

interface ClassificationTabOption {
  value: ClassificationLevel | "";
  label: string;
  dotColorClass?: string;
}

const CLASSIFICATION_TABS: readonly ClassificationTabOption[] = [
  { value: "", label: "همه اسناد" },
  { value: "PUBLIC", label: "عادی", dotColorClass: "bg-[var(--vault-semantic-success)]" },
  { value: "INTERNAL", label: "داخلی", dotColorClass: "bg-[var(--vault-semantic-info)]" },
  {
    value: "CONFIDENTIAL",
    label: "محرمانه",
    dotColorClass: "bg-[var(--vault-semantic-warning)]",
  },
  {
    value: "RESTRICTED",
    label: "خیلی محرمانه",
    dotColorClass: "bg-[var(--vault-semantic-danger)]",
  },
];

/**
 * Dark Vault Workspace Toolbar (locked nodes 25:64 & 27:210):
 * - Segmented Pill tabs mapped directly to server-backed `classification_level`.
 * - Enforces FR-002 / FR-007 single orange CTA rule: renders at most one `#F26513`
 *   primary button («+ بارگذاری سند») when upload is authorized, or a muted Read-Only
 *   indicator pill when the user/folder is strictly read-only.
 */
export const VaultToolbar: React.FC<VaultToolbarProps> = ({
  classificationFilter,
  onClassificationChange,
  uploadCapability,
  onOpenUpload,
}) => {
  return (
    <div
      data-testid="vault-toolbar"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      {/* Classification Segmented Pill Track (horizontally scrollable on narrow mobile) */}
      <div
        role="tablist"
        aria-label="فیلتر سطح طبقه‌بندی اسناد"
        className="flex max-w-full items-center gap-[4px] overflow-x-auto rounded-[10px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] p-[4px]"
      >
        {CLASSIFICATION_TABS.map((tab) => {
          const isActive = classificationFilter === tab.value;
          return (
            <button
              key={tab.value || "ALL"}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onClassificationChange(tab.value)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-[12px] py-[6px] text-[12px] transition vault-focus-ring ${
                isActive
                  ? "bg-[var(--vault-surface-active-pill)] font-semibold text-[var(--vault-workspace-text-primary)] shadow-sm"
                  : "font-medium text-[var(--vault-workspace-text-secondary)] hover:text-[var(--vault-workspace-text-primary)]"
              }`}
            >
              {tab.dotColorClass && (
                <span
                  aria-hidden="true"
                  className={`h-[6px] w-[6px] shrink-0 rounded-full ${tab.dotColorClass}`}
                />
              )}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Single Primary Orange CTA OR Muted Read-Only Indicator (FR-007 & SC-006) */}
      <div className="flex shrink-0 items-center justify-end">
        {uploadCapability.canUpload ? (
          <button
            type="button"
            data-testid="vault-primary-upload-cta"
            data-primary-cta="true"
            onClick={onOpenUpload}
            title={
              uploadCapability.mode === "active_folder" && uploadCapability.targetFolder
                ? `بارگذاری سند جدید در «${uploadCapability.targetFolder.name}»`
                : "بارگذاری سند جدید با انتخاب پوشه مقصد مجاز"
            }
            className="vault-cta-orange vault-focus-ring inline-flex h-[38px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-[16px] text-[12px] font-semibold text-white transition sm:w-auto sm:text-[13px]"
          >
            <span>+ بارگذاری سند</span>
          </button>
        ) : (
          <div
            data-testid="vault-readonly-indicator"
            className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-[9px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-[12px] py-[7px] text-[11px] font-medium leading-4 text-[var(--vault-workspace-text-muted)]"
          >
            <EyeReadOnlyIcon className="h-3.5 w-3.5 shrink-0" />
            <span>دسترسی فقط‌خواندنی (READ) — امکان بارگذاری غیرفعال است</span>
          </div>
        )}
      </div>
    </div>
  );
};
