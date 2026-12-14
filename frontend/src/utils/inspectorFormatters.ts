import type { DocumentResponse, FolderResponse } from "../api/client";
import { toPersianDigits } from "./persian";

export interface UploaderDisplay {
  /** True iff `uploadedBy` matches the authenticated actor's user ID. */
  isCurrentUser: boolean;
  /** «شما» for the current actor; strictly the muted 8-character short ID for others. */
  primaryLabel: string;
  /** Full 36-character UUID exposed strictly for optional copy when `isCurrentUser === false`. */
  copyableFullId: string | null;
}

export interface FormattedFileSize {
  /** Human-readable Persian file size with Persian decimal separator (e.g. «۲٫۴ مگابایت»). */
  readable: string;
  /** Exact comma-separated byte count in Persian digits (e.g. «۲,۵۱۶,۵۸۲ بایت»). */
  exactBytes: string;
}

const VAULT_ROOT_LABEL = "ریشه پوشه‌های مجاز";

/**
 * Clean honest `uploaded_by` projection (Q3 / FR-008):
 * - Renders «شما» when `uploadedBy === currentUserId`.
 * - Renders strictly the first 8 characters as primary display text for other users
 *   alongside an optional copy payload for the full 36-character UUID, issuing zero extra API calls.
 */
export function formatUploaderIdentity(
  uploadedBy: string,
  currentUserId: string,
): UploaderDisplay {
  const trimmed = uploadedBy.trim();
  if (trimmed !== "" && trimmed === currentUserId.trim()) {
    return {
      isCurrentUser: true,
      primaryLabel: "شما",
      copyableFullId: null,
    };
  }

  return {
    isCurrentUser: false,
    primaryLabel: trimmed.slice(0, 8),
    copyableFullId: trimmed || null,
  };
}

/**
 * Formats a byte count into Persian human-readable units (`بایت` / `کیلوبایت` / `مگابایت` / `گیگابایت`)
 * alongside the exact comma-separated byte count in Persian digits (`tabular-nums`).
 */
export function formatPersianFileSize(sizeBytes: number): FormattedFileSize {
  const safeBytes = Number.isFinite(sizeBytes) && sizeBytes >= 0 ? Math.floor(sizeBytes) : 0;
  const exactBytes = `${toPersianDigits(safeBytes.toLocaleString("en-US"))} بایت`;

  if (safeBytes < 1024) {
    return {
      readable: `${toPersianDigits(safeBytes)} بایت`,
      exactBytes,
    };
  }

  const units = ["کیلوبایت", "مگابایت", "گیگابایت"] as const;
  let value = safeBytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const fixed = value.toFixed(1).replace(/\.0$/, "");
  const persianNumber = toPersianDigits(fixed).replace(".", "٫");

  return {
    readable: `${persianNumber} ${units[unitIndex]}`,
    exactBytes,
  };
}

/**
 * Derives an honest read-only folder path («مسیر پوشه») strictly from existing client context
 * (active workspace breadcrumbs matching `document.folder_id`, or ordered ancestor `system_tags`)
 * without issuing any extra folder-lookup API calls.
 */
export function deriveDocumentFolderPath(
  document: Pick<DocumentResponse, "folder_id" | "system_tags">,
  breadcrumbs: readonly FolderResponse[],
): string {
  const activeCrumb = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;
  if (activeCrumb && activeCrumb.id === document.folder_id) {
    return [VAULT_ROOT_LABEL, ...breadcrumbs.map((crumb) => crumb.name)].join(" / ");
  }

  if (document.system_tags.length > 0) {
    return [VAULT_ROOT_LABEL, ...document.system_tags].join(" / ");
  }

  return VAULT_ROOT_LABEL;
}

/**
 * Copies text safely without throwing in restricted or non-clipboard browser environments.
 * Prefers `navigator.clipboard.writeText`, falling back to a temporary `<textarea>` +
 * `document.execCommand("copy")` inside `try/catch`. Returns `true` on success, `false` otherwise.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) {
    return false;
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback when clipboard permission is denied.
    }
  }

  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    return false;
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    return document.execCommand("copy") === true;
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
