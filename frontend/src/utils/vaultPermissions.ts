import type {
  DocumentResponse,
  EffectivePermission,
  FolderResponse,
  MeResponse,
} from "../api/client";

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

export interface InspectorCapabilities {
  /** True iff effective permission is WRITE or ADMIN. */
  canWrite: boolean;
  /** True strictly for Super Admin or the original uploader with WRITE/ADMIN. */
  canEditMetadata: boolean;
  /** Governs the sole #F26513 primary CTA in the Sticky Footer (max 1 orange CTA per persona). */
  footerPrimaryAction: "new_version" | "download";
  /** True iff Sticky Footer renders secondary «دانلود نسخه جاری» beside orange «+ بارگذاری نسخه جدید». */
  showSecondaryDownload: boolean;
  /** True iff effective permission is strictly READ. */
  isReadOnly: boolean;
  /** Persian permission label displayed in the sticky drawer header. */
  permissionBadgeLabel: string;
  /** Visual semantic tone for the header permission badge. */
  permissionBadgeTone: "muted" | "info";
}

/**
 * Pure Slice 3 RBAC capability evaluator (Q2 / FR-005 / FR-007 / FR-011).
 *
 * UI controls reflect server-verified `MeResponse` and `DocumentResponse.effective_permission`
 * strictly as UX hints while backend endpoints enforce all authorization checks:
 * - `WRITE`/`ADMIN`: primary orange footer CTA = «+ بارگذاری نسخه جدید» beside secondary «دانلود نسخه جاری».
 * - `READ`: all write/edit controls hidden; «دانلود نسخه جاری» promoted to the sole orange footer CTA.
 * - «ویرایش فراداده» inside Tab 1: visible strictly for Super Admin or original uploader with `WRITE`/`ADMIN`.
 */
export function computeInspectorCapabilities(
  me: MeResponse,
  document: Pick<DocumentResponse, "effective_permission" | "uploaded_by">,
): InspectorCapabilities {
  const canWrite = isWritablePermission(document.effective_permission);
  const canEditMetadata =
    me.user.is_super_admin || (document.uploaded_by === me.user.id && canWrite);

  const permissionBadgeLabel =
    document.effective_permission === "ADMIN"
      ? "دسترسی کامل (ADMIN)"
      : document.effective_permission === "WRITE"
        ? "قابل ویرایش (WRITE)"
        : "فقط‌خواندنی (READ)";

  return {
    canWrite,
    canEditMetadata,
    footerPrimaryAction: canWrite ? "new_version" : "download",
    showSecondaryDownload: canWrite,
    isReadOnly: !canWrite,
    permissionBadgeLabel,
    permissionBadgeTone: canWrite ? "info" : "muted",
  };
}
