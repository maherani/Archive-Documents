import React from "react";

import defaultBrandLogo3d from "../assets/brand-logo-3d.png";

export interface BrandLogoSlotProps {
  /** Renders 72×72 (`desktop`), 64×64 (`mobile`), 36×36 (`sidebar`), or 30×30 (`topbar`) 3D logo slot. */
  size?: "desktop" | "mobile" | "sidebar" | "topbar";
  /** Optional path/URL to override the default offline 3D brand logo asset. */
  logoSrc?: string;
  /** Accessible Persian alt text applied to the brand logo image. */
  logoAlt?: string;
  /** Optional custom SVG/React node replacing the default 3D logo image. */
  customEmblem?: React.ReactNode;
  /** Optional positioning/sizing override classes (e.g., responsive top-edge card straddle). */
  className?: string;
}

/**
 * Independent, single-point swappable 3D brand logo slot (FR-003, locked design node 13:21).
 *
 * Renders the offline transparent 3D brand logo (`brand-logo-3d.png`) directly over the
 * card's ambient orange glow without adding a redundant outer square frame, while keeping
 * `logoSrc` and `customEmblem` props for single-point swapping.
 */
export const BrandLogoSlot: React.FC<BrandLogoSlotProps> = ({
  size = "desktop",
  logoSrc = defaultBrandLogo3d,
  logoAlt = "نشان سامانه بایگانی اسناد سازمانی",
  customEmblem,
  className = "",
}) => {
  const sizeClasses =
    size === "mobile"
      ? "h-16 w-16"
      : size === "sidebar"
        ? "h-9 w-9"
        : size === "topbar"
          ? "h-[30px] w-[30px]"
          : "h-[72px] w-[72px]";
  const resolvedLogoSrc = logoSrc || defaultBrandLogo3d;

  return (
    <div
      data-testid="brand-logo-slot"
      data-logo-size={size}
      className={`vault-logo-tile relative flex shrink-0 select-none items-center justify-center ${sizeClasses} ${className}`.trim()}
    >
      {customEmblem ? (
        customEmblem
      ) : (
        <img
          src={resolvedLogoSrc}
          alt={logoAlt}
          className="h-full w-full object-contain"
          draggable={false}
        />
      )}
    </div>
  );
};
