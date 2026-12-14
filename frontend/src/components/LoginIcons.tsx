import React from "react";

interface IconProps {
  className?: string;
}

/**
 * Self-contained offline inline SVG icons for Slice 1 Login Page.
 * Zero external icon packages or runtime CDN dependencies.
 */

export const EyeIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M2.25 12s3.75-6.75 9.75-6.75S21.75 12 21.75 12s-3.75 6.75-9.75 6.75S2.25 12 2.25 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const EyeOffIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M3 3l18 18" />
    <path d="M10.58 10.58a2.75 2.75 0 0 0 3.84 3.84" />
    <path d="M9.88 5.09A10.45 10.45 0 0 1 12 4.88c6 0 9.75 7.12 9.75 7.12a16.86 16.86 0 0 1-3.36 4.28" />
    <path d="M6.61 6.61A16.56 16.56 0 0 0 2.25 12s3.75 7.12 9.75 7.12a10.44 10.44 0 0 0 4.39-.95" />
  </svg>
);

/**
 * RTL-oriented entry icon: door frame anchored on the left with entry arrow
 * pointing left, matching Persian right-to-left reading flow.
 */
export const LoginRtlIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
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
    <path d="M11 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20H11" />
    <path d="M20 12H9.5" />
    <path d="M13 8.5 9.5 12 13 15.5" />
  </svg>
);

export const AuthErrorIcon: React.FC<IconProps> = ({ className = "h-4 w-4" }) => (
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
    <circle cx="12" cy="12" r="9.25" />
    <path d="M12 8v4.5" />
    <path d="M12 16h.01" />
  </svg>
);

export const LoadingSpinnerIcon: React.FC<IconProps> = ({ className = "h-5 w-5" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`animate-spin ${className}`}
  >
    <circle
      cx="12"
      cy="12"
      r="9"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeOpacity="0.28"
    />
    <path
      d="M21 12a9 9 0 0 0-9-9"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </svg>
);
