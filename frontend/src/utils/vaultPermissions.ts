import type { EffectivePermission, FolderResponse } from "../api/client";

export type UploadCapabilityMode = "active_folder" | "select_folder" | "read_only";

export interface UploadCapability {
  /** True iff the primary orange CTA («+ بارگذاری سند») may be rendered active and enabled. */
  canUpload: boolean;
  /**
   * - "active_folder": inside a writable folder or descendant subfolder inheriting write access.
   * - "select_folder": at vault root with >= 1 authorized writable folder (requires destination select).
   * - "read_only": inside a READ-only folder or strictly read-only user with zero writable folders.
   */
  mode: UploadCapabilityMode;
  /** Non-null only when mode === "active_folder". */
  targetFolder: FolderResponse | null;
  /** Deduplicated list of authorized WRITE/ADMIN folders available as upload destinations. */
  selectableFolders: FolderResponse[];
}

export interface ComputeUploadCapabilityParams {
  activeFolder: FolderResponse | null;
  breadcrumbs: readonly FolderResponse[];
  writableFoldersCatalog: readonly FolderResponse[];
}

/**
 * Returns true when the server-returned effective folder permission grants write capability.
 * UI checks mirror server RBAC strictly as UX hints; backend enforces all authorization.
 */
export function isWritablePermission(
  permission: EffectivePermission | null | undefined,
): boolean {
  return permission === "WRITE" || permission === "ADMIN";
}

/**
 * Deduplicates and collects authorized writable folders from incoming folder listings
 * without issuing any extra API requests.
 */
export function mergeWritableFoldersCatalog(
  existing: readonly FolderResponse[],
  incoming: readonly FolderResponse[],
): FolderResponse[] {
  const byId = new Map<string, FolderResponse>();
  for (const folder of existing) {
    if (isWritablePermission(folder.effective_permission)) {
      byId.set(folder.id, folder);
    }
  }
  for (const folder of incoming) {
    if (isWritablePermission(folder.effective_permission)) {
      byId.set(folder.id, folder);
    }
  }
  return Array.from(byId.values());
}

/**
 * Deterministic FR-007 inherited folder write-permission evaluator.
 *
 * Folder WRITE/ADMIN permissions in v0.1.0 inherit downward to all descendant subfolders,
 * and document upload requires an explicit destination `folder_id`:
 * - Inside an active folder: writable if the folder itself or any ancestor in `breadcrumbs`
 *   holds WRITE/ADMIN permission -> `mode: "active_folder"`; otherwise `mode: "read_only"`.
 * - At vault root (`activeFolder === null`): writable if at least one authorized WRITE/ADMIN
 *   folder exists in `writableFoldersCatalog` -> `mode: "select_folder"`; otherwise `mode: "read_only"`.
 */
export function computeUploadCapability({
  activeFolder,
  breadcrumbs,
  writableFoldersCatalog,
}: ComputeUploadCapabilityParams): UploadCapability {
  if (activeFolder !== null) {
    const activeWritable =
      isWritablePermission(activeFolder.effective_permission) ||
      breadcrumbs.some((crumb) => isWritablePermission(crumb.effective_permission));

    if (activeWritable) {
      return {
        canUpload: true,
        mode: "active_folder",
        targetFolder: activeFolder,
        selectableFolders: [activeFolder],
      };
    }

    return {
      canUpload: false,
      mode: "read_only",
      targetFolder: null,
      selectableFolders: [],
    };
  }

  const selectableFolders = mergeWritableFoldersCatalog([], writableFoldersCatalog);
  if (selectableFolders.length > 0) {
    return {
      canUpload: true,
      mode: "select_folder",
      targetFolder: null,
      selectableFolders,
    };
  }

  return {
    canUpload: false,
    mode: "read_only",
    targetFolder: null,
    selectableFolders: [],
  };
}
