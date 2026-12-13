import React, { useState } from "react";

import type { FolderResponse } from "../api/client";
import { formatSafeAdminError, isUnauthorizedError } from "../utils/adminPanelHelpers";
import { DarkModalShell } from "./DarkModalShell";
import { FolderIcon } from "./WorkspaceIcons";

export interface VaultCreateSubfolderModalProps {
  parentFolder: FolderResponse | null;
  parentBreadcrumbPath: string | null;
  onClose: () => void;
  onSubmit: (payload: { name: string; parent_id: string | null }) => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Contextual dark RTL direct folder/subfolder creation modal inside Vault Workspace (`SUPER_ADMIN`).
 *
 * Reuses locked `DarkModalShell` (`z-50`) and the 36 existing `Vault Dark Tokens`.
 */
export const VaultCreateSubfolderModal: React.FC<VaultCreateSubfolderModalProps> = ({
  parentFolder,
  parentBreadcrumbPath,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const [name, setName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const targetPathLabel =
    parentFolder !== null ? (parentBreadcrumbPath ?? parentFolder.name) : "سطح ریشه (Root)";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const cleanedName = name.trim();
    if (!cleanedName) {
      setError("وارد کردن نام پوشه الزامی است.");
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        name: cleanedName,
        parent_id: parentFolder?.id ?? null,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onClose();
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در ایجاد پوشه."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel={parentFolder ? "ایجاد زیرپوشه جدید" : "ایجاد پوشه جدید"}
      title={parentFolder ? "ایجاد زیرپوشه جدید در مسیر فعلی" : "ایجاد پوشه جدید در سطح ریشه"}
      subtitle={
        <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
          پوشه جدید به‌صورت مستقیم و با برچسب‌های سیستمی قفل‌شده نیاکان ایجاد می‌شود.
        </span>
      }
      headerIcon={<FolderIcon className="h-4 w-4" />}
      busy={busy}
      submitLabel={parentFolder ? "ایجاد زیرپوشه" : "ایجاد پوشه"}
      submittingLabel="در حال ایجاد پوشه..."
      onSubmit={handleSubmit}
      onClose={onClose}
      testId="vault-create-subfolder-modal"
    >
      {error && (
        <div
          role="alert"
          className="rounded-[9px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3 py-2 text-[12px] font-medium text-[var(--vault-error-text)]"
        >
          {error}
        </div>
      )}

      <div className="space-y-1">
        <span className="block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
          مسیر پوشه والد
        </span>
        <p
          data-testid="vault-create-subfolder-path"
          title={targetPathLabel}
          className="truncate rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        >
          {targetPathLabel}
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="vault-create-subfolder-name"
          className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        >
          نام پوشه *
        </label>
        <input
          id="vault-create-subfolder-name"
          type="text"
          placeholder="مثلاً: قراردادهای فصل بهار"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
        />
      </div>
    </DarkModalShell>
  );
};

export interface VaultRequestSubfolderModalProps {
  groupId: string;
  groupName: string;
  parentFolder: FolderResponse;
  parentBreadcrumbPath: string;
  onClose: () => void;
  onSubmit: (payload: {
    group_id: string;
    parent_folder_id: string;
    proposed_name: string;
  }) => Promise<void>;
  onUnauthorized?: (persianMessage?: string) => void;
}

/**
 * Contextual dark RTL subfolder creation request modal inside Vault Workspace (`GROUP_ADMIN`).
 *
 * Strictly scoped to a navigated non-root parent folder (`parent_folder_id` is never null).
 */
export const VaultRequestSubfolderModal: React.FC<VaultRequestSubfolderModalProps> = ({
  groupId,
  groupName,
  parentFolder,
  parentBreadcrumbPath,
  onClose,
  onSubmit,
  onUnauthorized,
}) => {
  const [proposedName, setProposedName] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const cleanedName = proposedName.trim();
    if (!cleanedName) {
      setError("وارد کردن نام پیشنهادی زیرپوشه الزامی است.");
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        group_id: groupId,
        parent_folder_id: parentFolder.id,
        proposed_name: cleanedName,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        onClose();
        onUnauthorized?.(err.persianMessage);
        return;
      }
      setError(formatSafeAdminError(err, "خطا در ثبت درخواست ایجاد زیرپوشه."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DarkModalShell
      ariaLabel="درخواست ایجاد زیرپوشه در مسیر فعلی"
      title="درخواست ایجاد زیرپوشه جدید"
      subtitle={
        <span className="text-[11px] text-[var(--vault-workspace-text-secondary)]">
          درخواست برای گروه «{groupName}» ثبت و جهت بررسی به مدیر ارشد ارسال می‌شود.
        </span>
      }
      headerIcon={<FolderIcon className="h-4 w-4" />}
      busy={busy}
      submitLabel="ارسال درخواست زیرپوشه"
      submittingLabel="در حال ارسال درخواست..."
      onSubmit={handleSubmit}
      onClose={onClose}
      testId="vault-request-subfolder-modal"
    >
      {error && (
        <div
          role="alert"
          className="rounded-[9px] border border-[var(--vault-error-border)] bg-[var(--vault-error-bg)] px-3 py-2 text-[12px] font-medium text-[var(--vault-error-text)]"
        >
          {error}
        </div>
      )}

      <div className="space-y-1">
        <span className="block text-[11px] font-medium text-[var(--vault-workspace-text-secondary)]">
          پوشه والد مجاز (غیرریشه)
        </span>
        <p
          data-testid="vault-request-subfolder-path"
          title={parentBreadcrumbPath}
          className="truncate rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 py-2 text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        >
          {parentBreadcrumbPath}
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="vault-request-subfolder-name"
          className="block text-[12px] font-semibold text-[var(--vault-workspace-text-primary)]"
        >
          نام پیشنهادی زیرپوشه *
        </label>
        <input
          id="vault-request-subfolder-name"
          type="text"
          placeholder="مثلاً: صورت‌جلسات فنی"
          value={proposedName}
          onChange={(e) => setProposedName(e.target.value)}
          className="h-[38px] w-full rounded-[8px] border border-[var(--vault-border-divider)] bg-[var(--vault-surface-elevated)] px-3 text-[12px] text-[var(--vault-workspace-text-primary)] placeholder:text-[var(--vault-workspace-text-muted)] vault-focus-ring"
        />
        <p className="text-[11px] text-[var(--vault-workspace-text-muted)]">
          پس از تأیید مدیر ارشد، زیرپوشه جدید زیر همین مسیر ایجاد خواهد شد.
        </p>
      </div>
    </DarkModalShell>
  );
};
