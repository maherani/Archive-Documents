import {
  ApiClientError,
  type EffectivePermission,
  type FolderRequestStatus,
  type GroupMemberResponse,
  type GroupResponse,
  type MeGroupSummary,
  type UserResponse,
} from "../api/client";
import { validateJalaliDateRange, type JalaliRangeValidation } from "./jalali";
import { isUnauthorizedError } from "./modalValidation";

/**
 * Pure, DOM-free governance helpers for Slice 5 Admin Panels (`GroupAdminPage` & `SuperAdminPage`).
 *
 * Enforces UI-side `R1`–`R4` membership/admin eligibility rules, strict Jalali audit filter
 * validation, canonical Persian semantic badge metadata, monotonic stale-response guards,
 * and safe non-leaking Persian error resolution.
 */

export { isUnauthorizedError };

export type SemanticTone = "success" | "info" | "warning" | "danger" | "neutral";

export interface SemanticBadgeMeta {
  label: string;
  tone: SemanticTone;
}

export type GroupAdminEligibility =
  | { eligible: true }
  | { eligible: false; existingGroup: GroupResponse; reason: string };

export const GROUP_ADMIN_REMOVAL_GUIDANCE =
  "ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید.";

export const REQUEST_STATUS_META: Record<FolderRequestStatus, SemanticBadgeMeta> = {
  PENDING: { label: "در انتظار بررسی", tone: "warning" },
  APPROVED: { label: "تأیید شده", tone: "success" },
  REJECTED: { label: "رد شده", tone: "danger" },
};

export const AUDIT_OUTCOME_META: Record<"SUCCESS" | "DENIED" | "FAILED", SemanticBadgeMeta> = {
  SUCCESS: { label: "موفق", tone: "success" },
  DENIED: { label: "مسدود/ردشده", tone: "warning" },
  FAILED: { label: "ناموفق", tone: "danger" },
};

export const ACCESS_PATH_LABELS: Record<
  "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER",
  string
> = {
  UI_API: "رابط کاربری",
  PROGRAMMATIC_API: "رابط برنامه‌نویسی",
  BACKGROUND_WORKER: "پردازش پس‌زمینه",
};

export const EFFECTIVE_PERMISSION_META: Record<EffectivePermission, SemanticBadgeMeta> = {
  READ: { label: "مشاهده (READ)", tone: "neutral" },
  WRITE: { label: "ویرایش و بارگذاری (WRITE)", tone: "info" },
  ADMIN: { label: "مدیریت کامل (ADMIN)", tone: "success" },
};

/**
 * Maps every user who currently administers a group (`group_admin_user_id !== null`)
 * to that `GroupResponse` for O(1) `R4` exclusivity checks.
 */
export function buildGroupAdminOccupancyMap(
  groups: readonly GroupResponse[],
): Map<string, GroupResponse> {
  const occupancy = new Map<string, GroupResponse>();
  for (const group of groups) {
    if (group.group_admin_user_id) {
      occupancy.set(group.group_admin_user_id, group);
    }
  }
  return occupancy;
}

/**
 * Evaluates whether `userId` may be assigned as Group Admin of `targetGroupId` under `R4`:
 * - Eligible when the user administers zero groups OR already administers `targetGroupId` itself.
 * - Blocked when the user administers a different group, returning that group & Persian reason.
 */
export function evaluateGroupAdminEligibility(
  userId: string,
  targetGroupId: string | null,
  occupancy: ReadonlyMap<string, GroupResponse>,
): GroupAdminEligibility {
  const existingGroup = occupancy.get(userId);
  if (!existingGroup || (targetGroupId !== null && existingGroup.id === targetGroupId)) {
    return { eligible: true };
  }
  return {
    eligible: false,
    existingGroup,
    reason: `این کاربر هم‌اکنون مدیر گروه «${existingGroup.name}» است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.`,
  };
}

/**
 * Filters users to only those NOT currently enrolled in `currentMembers` for independent `R2` add.
 */
export function filterEligibleUsersToAdd(
  users: readonly UserResponse[],
  currentMembers: readonly GroupMemberResponse[],
): UserResponse[] {
  const memberIds = new Set(currentMembers.map((m) => m.user_id));
  return users.filter((u) => !memberIds.has(u.id));
}

/**
 * Derives a user's administered group (at most 1 under `R4`) and `0..N` member group pills (`R3`),
 * falling back gracefully when partial legacy test mocks omit `user.groups`.
 */
export function deriveUserGroupSummary(
  user: UserResponse,
  groups: readonly GroupResponse[],
): { administeredGroup: GroupResponse | null; memberGroups: MeGroupSummary[] } {
  const administeredGroup = groups.find((g) => g.group_admin_user_id === user.id) ?? null;

  if (Array.isArray(user.groups)) {
    return {
      administeredGroup,
      memberGroups: user.groups,
    };
  }

  if (administeredGroup) {
    return {
      administeredGroup,
      memberGroups: [
        {
          id: administeredGroup.id,
          name: administeredGroup.name,
          is_group_admin: true,
        },
      ],
    };
  }

  return {
    administeredGroup: null,
    memberGroups: [],
  };
}

/**
 * Validates Solar Hijri (Jalali) audit date range inputs client-side prior to network dispatch.
 * Rejects non-leap Esfand 30 (e.g., `1402/12/30`) and inverted ranges (`dateFrom > dateTo`).
 */
export function validateAuditDateFilters(
  dateFrom: string,
  dateTo: string,
): JalaliRangeValidation {
  return validateJalaliDateRange(dateFrom, dateTo);
}

/**
 * Monotonic request sequence guard to discard stale out-of-order async responses.
 */
export interface RequestSequenceGuard {
  next(): number;
  isLatest(seq: number): boolean;
  reset(): void;
}

export function createRequestSequenceGuard(): RequestSequenceGuard {
  let latest = 0;
  return {
    next(): number {
      latest += 1;
      return latest;
    },
    isLatest(seq: number): boolean {
      return seq === latest;
    },
    reset(): void {
      latest += 1;
    },
  };
}

/**
 * Resolves any API or network rejection into a safe Persian message without echoing
 * sensitive tokens or raw non-localized exception strings.
 */
export function formatSafeAdminError(err: unknown, fallbackMessage: string): string {
  if (err instanceof ApiClientError) {
    return err.persianMessage;
  }
  return fallbackMessage;
}
