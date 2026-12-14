import React from "react";

export interface WorkspaceIconProps {
  className?: string;
}

/**
 * Self-contained offline inline SVG icons for Slice 2 App Shell & Vault Workspace.
 * Zero external icon packages or runtime CDN dependencies.
 */

export const VaultIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="3" y="4" width="18" height="4.5" rx="1.5" />
    <path d="M4.5 8.5v9.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5" />
    <path d="M9.5 13h5" />
  </svg>
);

export const FolderIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M3.5 6.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6.5Z" />
  </svg>
);

export const FolderOpenIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1.5H6.2a2 2 0 0 0-1.9 1.4L3.5 15V7Z" />
    <path d="M4.3 11.9A2 2 0 0 1 6.2 10.5h13.6a1.5 1.5 0 0 1 1.45 1.88l-1.35 5.2a2 2 0 0 1-1.94 1.42H5.5a2 2 0 0 1-2-2l.8-5.1Z" />
  </svg>
);

export const GroupAdminIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
    <circle cx="16.5" cy="9.5" r="2.25" />
    <path d="M16 14.2a4.5 4.5 0 0 1 4.5 4.8" />
  </svg>
);

export const SuperAdminIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 3.25 19 6.2v5.4c0 4.45-2.95 7.95-7 9.15-4.05-1.2-7-4.7-7-9.15V6.2l7-2.95Z" />
    <path d="m9.25 12.1 1.85 1.85 3.65-3.8" />
  </svg>
);

export const SidebarCollapseIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M15 4.5v15" />
    <path d="m9.5 9.5 2.5 2.5-2.5 2.5" />
  </svg>
);

export const SidebarExpandIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M15 4.5v15" />
    <path d="M11.5 9.5 9 12l2.5 2.5" />
  </svg>
);

export const MenuIcon: React.FC<WorkspaceIconProps> = ({ className = "h-5 w-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 7h16" />
    <path d="M4 12h16" />
    <path d="M4 17h16" />
  </svg>
);

export const CloseIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M6 6l12 12" />
    <path d="M18 6 6 18" />
  </svg>
);

export const SearchIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="11" cy="11" r="6.75" />
    <path d="m19.5 19.5-3.6-3.6" />
  </svg>
);

export const ChevronLeftIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />
  </svg>
);

export const ChevronDownIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </svg>
);

export const LogoutIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M13 4.5h4.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H13" />
    <path d="M14.5 12H4.5" />
    <path d="m8 8.5-3.5 3.5L8 15.5" />
  </svg>
);

export const PlusIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.1}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);

export const TagIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.2 12.6 12.6 20.2a2 2 0 0 1-2.83 0L4 14.4V4h10.4l5.8 5.77a2 2 0 0 1 0 2.83Z" />
    <circle cx="8.5" cy="8.5" r="1.25" />
  </svg>
);

export const CalendarIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M8 3.25V6.5" />
    <path d="M16 3.25V6.5" />
    <path d="M3.5 10h17" />
  </svg>
);

export const CheckIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

export const LockIcon: React.FC<WorkspaceIconProps> = ({ className = "h-2.5 w-2.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="5" y="11" width="14" height="9.5" rx="2" />
    <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
  </svg>
);

export const FileDocIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5L14 3.5Z" />
    <path d="M14 3.5v5h5" />
    <path d="M9 13h6" />
    <path d="M9 16.5h4" />
  </svg>
);

export const DownloadIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 4.5v10.5" />
    <path d="m8 11.5 4 4 4-4" />
    <path d="M4.5 19h15" />
  </svg>
);

export const VersionsIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.75V12l3 1.75" />
  </svg>
);

export const UploadVersionIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 15.5V5" />
    <path d="m8 8.5 4-4 4 4" />
    <path d="M4.5 19h15" />
  </svg>
);

export const EditMetadataIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M15.8 4.6a2.1 2.1 0 0 1 3 3L9.2 17.2l-4.2 1.2 1.2-4.2 9.6-9.6Z" />
  </svg>
);

export const RefreshIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4.5v4.25h-4.25" />
  </svg>
);

export const InboxEmptyIcon: React.FC<WorkspaceIconProps> = ({ className = "h-6 w-6" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 13.5 6.4 6a2 2 0 0 1 1.9-1.4h7.4a2 2 0 0 1 1.9 1.4l2.4 7.5v4.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.5Z" />
    <path d="M4 13.5h4.5l1.5 2.25h4l1.5-2.25H20" />
  </svg>
);

export const ErrorAlertIcon: React.FC<WorkspaceIconProps> = ({ className = "h-6 w-6" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 4 3.5 19h17L12 4Z" />
    <path d="M12 10v4" />
    <path d="M12 16.75h.01" />
  </svg>
);

export const EyeReadOnlyIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M2.25 12s3.75-6.5 9.75-6.5S21.75 12 21.75 12s-3.75 6.5-9.75 6.5S2.25 12 2.25 12Z" />
    <circle cx="12" cy="12" r="2.75" />
  </svg>
);

export const FilterIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 5.5h16l-6.2 7.2v5.3l-3.6 1.5v-6.8L4 5.5Z" />
  </svg>
);

export const CopyIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
  </svg>
);

export const SpinnerIcon: React.FC<WorkspaceIconProps> = ({ className = "h-3.5 w-3.5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    aria-hidden="true"
    className={`animate-spin motion-reduce:animate-none ${className}`}
  >
    <circle cx="12" cy="12" r="9" strokeOpacity={0.25} />
    <path d="M21 12a9 9 0 0 0-9-9" />
  </svg>
);

export const UploadCloudIcon: React.FC<WorkspaceIconProps> = ({ className = "h-5 w-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M7.5 18.5h9.25a3.75 3.75 0 0 0 .55-7.46A5.5 5.5 0 0 0 6.5 9.5a4 4 0 0 0 1 9Z" />
    <path d="M12 16v-6" />
    <path d="m9.5 12.25 2.5-2.5 2.5 2.5" />
  </svg>
);

export const UserPlusIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="9.5" cy="8" r="3.25" />
    <path d="M3.5 19a6 6 0 0 1 12 0" />
    <path d="M18.5 8.5v5" />
    <path d="M16 11h5" />
  </svg>
);

export const UserRemoveIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="9.5" cy="8" r="3.25" />
    <path d="M3.5 19a6 6 0 0 1 12 0" />
    <path d="M16 11h5" />
  </svg>
);

export const ShieldLockIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M12 3.25 19 6.2v5.4c0 4.45-2.95 7.95-7 9.15-4.05-1.2-7-4.7-7-9.15V6.2l7-2.95Z" />
    <rect x="9.25" y="11" width="5.5" height="4.25" rx="1" />
    <path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" />
  </svg>
);

export const AuditLogIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M6.5 3.75h8.25L19 8v12.25a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.25V5.25a1.5 1.5 0 0 1 1.5-1.5Z" />
    <path d="M14.5 3.75V8H19" />
    <path d="M8.5 12h7" />
    <path d="M8.5 15.5h5" />
  </svg>
);

export const TrashBinIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4.5 6.5h15" />
    <path d="M9.5 6.5V4.75A1.25 1.25 0 0 1 10.75 3.5h2.5a1.25 1.25 0 0 1 1.25 1.25V6.5" />
    <path d="M6.5 6.5 7.4 18.7a1.75 1.75 0 0 0 1.74 1.55h5.72a1.75 1.75 0 0 0 1.74-1.55L17.5 6.5" />
    <path d="M10 10.5v5.75" />
    <path d="M14 10.5v5.75" />
  </svg>
);

export const RestoreIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 12a8 8 0 1 0 2.34-5.66" />
    <path d="M4 4.5v4.25h4.25" />
    <path d="M12 8.25V12l2.75 1.75" />
  </svg>
);

export const KeyIcon: React.FC<WorkspaceIconProps> = ({ className = "h-4 w-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.85}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <circle cx="8" cy="14.5" r="4" />
    <path d="m11.1 11.4 8.4-8.4" />
    <path d="m17 5.5 2.5 2.5" />
    <path d="m14.5 8 2 2" />
  </svg>
);
