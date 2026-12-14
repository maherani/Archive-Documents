import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import {
  ApiClientError,
  ArchiveApiClient,
  type AuditLogResponse,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type GroupMemberResponse,
  type GroupResponse,
  type MeResponse,
  type UserResponse,
} from "../api/client";
import { clearStoredToken, readStoredToken, writeStoredToken } from "../auth/tokenStorage";
import { GroupAdminPage } from "../pages/GroupAdminPage";
import { SuperAdminPage } from "../pages/SuperAdminPage";
import {
  AdminEmptyState,
  AdminErrorAlert,
  AdminKpiCard,
  AdminSkeletonRows,
  AdminUnderlineTabs,
  AuditOutcomeBadge,
  EffectivePermissionBadge,
  RequestStatusBadge,
} from "../components/admin/AdminUiPrimitives";
import { LegacyAdminShellWrapper } from "../components/LegacyAdminShellWrapper";
import {
  buildGroupAdminOccupancyMap,
  createRequestSequenceGuard,
  deriveUserGroupSummary,
  evaluateGroupAdminEligibility,
  filterEligibleUsersToAdd,
  GROUP_ADMIN_REMOVAL_GUIDANCE,
  validateAuditDateFilters,
} from "../utils/adminPanelHelpers";

const GROUP_FINANCE: GroupResponse = {
  id: "grp-finance-1",
  name: "گروه مالی",
  group_admin_user_id: "usr-admin-1",
  created_at: "2026-01-01T08:00:00Z",
};

const GROUP_LEGAL: GroupResponse = {
  id: "grp-legal-2",
  name: "گروه حقوقی",
  group_admin_user_id: null,
  created_at: "2026-01-02T08:00:00Z",
};

const USER_ADMIN_A: UserResponse = {
  id: "usr-admin-1",
  external_subject: "oidc-sub-admin-1",
  username: "finance_admin",
  display_name: "مدیر مالی",
  email: "finance@vault.local",
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-01T08:00:00Z",
  groups: [
    { id: GROUP_FINANCE.id, name: GROUP_FINANCE.name, is_group_admin: true },
    { id: GROUP_LEGAL.id, name: GROUP_LEGAL.name, is_group_admin: false },
  ],
};

const USER_MEMBER_B: UserResponse = {
  id: "usr-member-2",
  external_subject: "oidc-sub-member-2",
  username: "legal_member",
  display_name: "کارشناس حقوقی",
  email: null,
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-02T08:00:00Z",
  groups: [],
};

afterEach(() => {
  cleanup();
  clearStoredToken();
  vi.restoreAllMocks();
});

describe("Slice 5 — US1: Pure Admin Panel Helpers (R1–R4, Jalali Audit, Sequence Guard)", () => {
  it("enforces R4 exclusive single-group admin eligibility with Persian reason naming existing group", () => {
    const occupancy = buildGroupAdminOccupancyMap([GROUP_FINANCE, GROUP_LEGAL]);

    // Same group re-assignment is idempotent and allowed
    expect(evaluateGroupAdminEligibility(USER_ADMIN_A.id, GROUP_FINANCE.id, occupancy)).toEqual({
      eligible: true,
    });

    // Assigning same user to another group (or a new group with targetGroupId=null) is blocked
    const blockedForLegal = evaluateGroupAdminEligibility(
      USER_ADMIN_A.id,
      GROUP_LEGAL.id,
      occupancy,
    );
    expect(blockedForLegal.eligible).toBe(false);
    if (!blockedForLegal.eligible) {
      expect(blockedForLegal.existingGroup.id).toBe(GROUP_FINANCE.id);
      expect(blockedForLegal.reason).toContain("گروه مالی");
      expect(blockedForLegal.reason).toContain("حداکثر می‌تواند مدیر یک گروه باشد");
    }

    const blockedForNew = evaluateGroupAdminEligibility(USER_ADMIN_A.id, null, occupancy);
    expect(blockedForNew.eligible).toBe(false);

    // User administering zero groups is eligible
    expect(evaluateGroupAdminEligibility(USER_MEMBER_B.id, GROUP_LEGAL.id, occupancy)).toEqual({
      eligible: true,
    });
  });

  it("filters only eligible non-members for independent R2 addition and derives 0..N group summaries", () => {
    const currentMembers: GroupMemberResponse[] = [
      {
        user_id: USER_ADMIN_A.id,
        username: USER_ADMIN_A.username,
        display_name: USER_ADMIN_A.display_name,
        is_group_admin: true,
        assigned_at: "2026-01-01T09:00:00Z",
      },
    ];

    const eligible = filterEligibleUsersToAdd([USER_ADMIN_A, USER_MEMBER_B], currentMembers);
    expect(eligible.map((u) => u.id)).toEqual([USER_MEMBER_B.id]);

    const multiSummary = deriveUserGroupSummary(USER_ADMIN_A, [GROUP_FINANCE, GROUP_LEGAL]);
    expect(multiSummary.administeredGroup?.id).toBe(GROUP_FINANCE.id);
    expect(multiSummary.memberGroups).toHaveLength(2);

    const zeroSummary = deriveUserGroupSummary(USER_MEMBER_B, [GROUP_FINANCE, GROUP_LEGAL]);
    expect(zeroSummary.administeredGroup).toBeNull();
    expect(zeroSummary.memberGroups).toEqual([]);

    // Graceful fallback when legacy test mock omits `user.groups`
    const legacyUser: UserResponse = { ...USER_ADMIN_A, groups: undefined };
    const fallbackSummary = deriveUserGroupSummary(legacyUser, [GROUP_FINANCE, GROUP_LEGAL]);
    expect(fallbackSummary.administeredGroup?.id).toBe(GROUP_FINANCE.id);
    expect(fallbackSummary.memberGroups).toHaveLength(1);
  });

  it("validates Jalali audit date filters (rejects 1402/12/30 and inverted ranges; accepts leap 1403/12/30)", () => {
    const nonLeap = validateAuditDateFilters("1402/12/30", "");
    expect(nonLeap.ok).toBe(false);

    const inverted = validateAuditDateFilters("1403/06/15", "1403/06/01");
    expect(inverted.ok).toBe(false);

    const leapValid = validateAuditDateFilters("1403/12/01", "1403/12/30");
    expect(leapValid.ok).toBe(true);
    if (leapValid.ok) {
      expect(leapValid.fromFormatted).toBe("1403/12/01");
      expect(leapValid.toFormatted).toBe("1403/12/30");
    }
  });

  it("discards stale out-of-order async sequences cleanly via createRequestSequenceGuard", () => {
    const guard = createRequestSequenceGuard();
    const seq1 = guard.next();
    const seq2 = guard.next();
    expect(guard.isLatest(seq1)).toBe(false);
    expect(guard.isLatest(seq2)).toBe(true);
    guard.reset();
    expect(guard.isLatest(seq2)).toBe(false);
  });
});

describe("Slice 5 — US1: ArchiveApiClient Parity & Persian 409 Error Mappings", () => {
  it("sends { user_id } in assignGroupAdmin, paginates listAdminGroupMembers, and serializes search/update/audit filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ items: [], pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "test-jwt-token",
    });

    await client.assignGroupAdmin("grp-1", "usr-9");
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/admin/groups/grp-1/admin",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ user_id: "usr-9" }),
      }),
    );

    await client.listUsers({ page: 1, page_size: 25, search: "احمدی" });
    const usersUrl = String(fetchMock.mock.calls.at(-1)?.[0]);
    expect(usersUrl).toContain("/api/v1/admin/users?");
    expect(usersUrl).toContain("page=1");
    expect(usersUrl).toContain("page_size=25");
    expect(usersUrl).toContain("search=");

    await client.listAdminGroupMembers("grp-1", { page: 2, page_size: 10 });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(
      "/api/v1/admin/groups/grp-1/members?page=2&page_size=10",
    );

    await client.updateUser("usr-9", { display_name: "نام جدید", is_active: false });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/admin/users/usr-9",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ display_name: "نام جدید", is_active: false }),
      }),
    );

    await client.updateGroup("grp-1", { name: "گروه جدید" });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/admin/groups/grp-1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ name: "گروه جدید" }),
      }),
    );

    await client.listAdminAuditLogs({
      action_type: "GROUP_ADMIN_ASSIGN",
      outcome: "DENIED",
      access_path: "UI_API",
      date_from: "1403/12/01",
      date_to: "1403/12/30",
      date_calendar: "jalali",
      page: 1,
      page_size: 20,
    });
    const auditUrl = String(fetchMock.mock.calls.at(-1)?.[0]);
    expect(auditUrl).toContain("/api/v1/admin/audit-logs?");
    expect(auditUrl).toContain("action_type=GROUP_ADMIN_ASSIGN");
    expect(auditUrl).toContain("outcome=DENIED");
    expect(auditUrl).toContain("access_path=UI_API");
    expect(auditUrl).toContain("date_from=1403%2F12%2F01");
    expect(auditUrl).toContain("date_to=1403%2F12%2F30");
    expect(auditUrl).toContain("date_calendar=jalali");
  });

  it("parses 409 GROUP_ADMIN_ALREADY_ASSIGNED and 409 GROUP_ADMIN_REMOVAL_BLOCKED into dedicated Persian messages", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: "Conflict",
        json: async () => ({
          code: "GROUP_ADMIN_ALREADY_ASSIGNED",
          message: "User is already assigned as Group Admin of another group.",
          request_id: "req-r4-1",
          existing_group_id: "grp-finance-1",
          existing_group_name: "گروه مالی",
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        statusText: "Conflict",
        json: async () => ({
          code: "GROUP_ADMIN_REMOVAL_BLOCKED",
          message: "Cannot remove current Group Admin.",
          request_id: "req-q2-1",
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const client = new ArchiveApiClient({ baseUrl: "/api/v1", getToken: () => "tok" });

    try {
      await client.assignGroupAdmin("grp-legal-2", "usr-admin-1");
      expect.unreachable("Expected R4 conflict");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.code).toBe("GROUP_ADMIN_ALREADY_ASSIGNED");
      expect(apiErr.existingGroupId).toBe("grp-finance-1");
      expect(apiErr.existingGroupName).toBe("گروه مالی");
      expect(apiErr.persianMessage).toContain("گروه مالی");
      expect(apiErr.persianMessage).toContain("حداکثر می‌تواند مدیر یک گروه باشد");
    }

    try {
      await client.removeGroupMember("grp-finance-1", "usr-admin-1");
      expect.unreachable("Expected Q2 guard conflict");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.code).toBe("GROUP_ADMIN_REMOVAL_BLOCKED");
      expect(apiErr.persianMessage).toContain(GROUP_ADMIN_REMOVAL_GUIDANCE);
    }
  });
});

describe("Slice 5 — US1: Dark LegacyAdminShellWrapper & Shared AdminUiPrimitives", () => {
  it("renders LegacyAdminShellWrapper with preserved testid, dark primary surface, and zero legacy light classes", () => {
    const { container } = render(
      <LegacyAdminShellWrapper
        title="پنل مدیر گروه"
        subtitle="پایش اعضا و پوشه‌های گروه"
        roleScopeLabel="مدیریت گروه"
      >
        <div>محتوای تیره پنل</div>
      </LegacyAdminShellWrapper>,
    );

    const wrapper = screen.getByTestId("legacy-admin-shell-wrapper");
    expect(wrapper).toHaveClass("bg-[var(--vault-surface-primary)]");
    expect(container.innerHTML).not.toContain("bg-slate-50");
    expect(container.innerHTML).not.toContain("bg-white");
    expect(container.innerHTML).not.toContain("text-slate-900");
  });

  it("renders dark Underline tabs, KPI cards, semantic badges, skeleton, empty, and recoverable error alerts", async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    const onRetry = vi.fn();

    render(
      <div>
        <AdminUnderlineTabs
          ariaLabel="بخش‌های مدیریتی"
          activeTab="users"
          onChange={onTabChange}
          tabs={[
            { id: "users", label: "کاربران سامانه", count: 12 },
            { id: "groups", label: "گروه‌ها و اعضا", count: 4 },
          ]}
        />
        <AdminKpiCard label="کل کاربران" value={12} hint="فعال" tone="info" />
        <EffectivePermissionBadge permission="WRITE" />
        <RequestStatusBadge status="PENDING" />
        <AuditOutcomeBadge outcome="DENIED" />
        <AdminSkeletonRows rows={2} label="بارگذاری آزمایشی" />
        <AdminEmptyState title="داده‌ای یافت نشد" description="توضیح آزمایشی" />
        <AdminErrorAlert message="خطای ارتباطی" onRetry={onRetry} />
      </div>,
    );

    const usersTab = screen.getByRole("tab", { name: /کاربران سامانه/ });
    const groupsTab = screen.getByRole("tab", { name: /گروه‌ها و اعضا/ });
    expect(usersTab).toHaveAttribute("aria-selected", "true");
    expect(groupsTab).toHaveAttribute("aria-selected", "false");

    await user.click(groupsTab);
    expect(onTabChange).toHaveBeenCalledWith("groups");

    await user.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    expect(screen.getByText("ویرایش و بارگذاری (WRITE)")).toBeInTheDocument();
    expect(screen.getByText("در انتظار بررسی")).toBeInTheDocument();
    expect(screen.getByText("مسدود/ردشده")).toBeInTheDocument();
    expect(screen.getByText("داده‌ای یافت نشد")).toBeInTheDocument();
  });
});

const GA_ME: MeResponse = {
  user: USER_ADMIN_A,
  groups: [{ id: GROUP_FINANCE.id, name: GROUP_FINANCE.name, is_group_admin: true }],
  administered_group_ids: [GROUP_FINANCE.id],
};

const GA_EMPTY_ME: MeResponse = {
  user: USER_MEMBER_B,
  groups: [],
  administered_group_ids: [],
};

const GA_FOLDERS: FolderResponse[] = [
  {
    id: "fld-finance-read",
    parent_id: "fld-root",
    name: "بایگانی اسناد مالی",
    system_tags: ["امور مالی", "۱۴۰۳"],
    effective_permission: "READ",
    created_at: "2026-01-05T08:00:00Z",
  },
  {
    id: "fld-finance-write",
    parent_id: "fld-root",
    name: "کارتابل قراردادهای جاری",
    system_tags: ["امور مالی", "قراردادها"],
    effective_permission: "WRITE",
    created_at: "2026-01-06T09:30:00Z",
  },
];

const GA_MEMBERS: GroupMemberResponse[] = [
  {
    user_id: USER_ADMIN_A.id,
    username: USER_ADMIN_A.username,
    display_name: USER_ADMIN_A.display_name,
    is_group_admin: true,
    assigned_at: "2026-01-01T08:30:00Z",
  },
  {
    user_id: USER_MEMBER_B.id,
    username: USER_MEMBER_B.username,
    display_name: USER_MEMBER_B.display_name,
    is_group_admin: false,
    assigned_at: "2026-01-03T11:15:00Z",
  },
];

const GA_REQUESTS: FolderRequestResponse[] = [
  {
    id: "req-1",
    group_id: GROUP_FINANCE.id,
    requested_by: USER_ADMIN_A.id,
    parent_folder_id: GA_FOLDERS[0].id,
    proposed_name: "اسناد حسابرسی ۱۴۰۴",
    approved_name: null,
    status: "PENDING",
    reviewed_by: null,
    reviewed_at: null,
    decision_reason: null,
    created_folder_id: null,
    created_at: "2026-02-01T10:00:00Z",
  },
];

const GA_ACTIVITY: AuditLogResponse[] = [
  {
    id: "aud-ga-1",
    occurred_at: "2026-02-02T12:00:00Z",
    actor_user_id: USER_ADMIN_A.id,
    actor_subject: "oidc-sub-admin-1",
    actor_role_context: "GROUP_ADMIN",
    action_type: "DOCUMENT_UPLOAD",
    target_type: "DOCUMENT",
    target_id: "doc-ga-1",
    secondary_target_id: null,
    scope_folder_id: GA_FOLDERS[0].id,
    access_path: "UI_API",
    outcome: "SUCCESS",
    reason_code: "OK",
    safe_details: {},
  },
];

const GA_DOCS: DocumentResponse[] = [
  {
    id: "doc-ga-1",
    folder_id: GA_FOLDERS[0].id,
    document_number: "FIN-1403-88",
    document_date: "2024-06-01",
    document_date_jalali: "1403/03/12",
    document_source: "اداره کل مالی",
    classification_level: "CONFIDENTIAL",
    description: "گزارش فصلی",
    current_version_number: 1,
    latest_version_id: "ver-ga-1",
    system_tags: ["امور مالی", "۱۴۰۳"],
    uploaded_by: USER_ADMIN_A.id,
    effective_permission: "READ",
    created_at: "2026-02-02T12:00:00Z",
    updated_at: "2026-02-02T12:00:00Z",
  },
];

function makeGroupAdminMockClient(
  overrides: Partial<Record<keyof ArchiveApiClient, unknown>> = {},
): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(GA_ME),
    listFolders: vi.fn().mockResolvedValue({
      items: GA_FOLDERS,
      pagination: { page: 1, page_size: 100, total_items: GA_FOLDERS.length, total_pages: 1 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: GA_DOCS,
      pagination: { page: 1, page_size: 20, total_items: GA_DOCS.length, total_pages: 1 },
    }),
    listGroupAdminMembers: vi.fn().mockResolvedValue({
      items: GA_MEMBERS,
      pagination: { page: 1, page_size: 20, total_items: GA_MEMBERS.length, total_pages: 1 },
    }),
    listFolderRequests: vi.fn().mockResolvedValue({
      items: GA_REQUESTS,
      pagination: { page: 1, page_size: 50, total_items: GA_REQUESTS.length, total_pages: 1 },
    }),
    submitFolderRequest: vi.fn().mockResolvedValue({
      ...GA_REQUESTS[0],
      id: "req-2",
      proposed_name: "صورت‌جلسات ۱۴۰۴",
    }),
    listGroupAdminActivity: vi.fn().mockResolvedValue({
      items: GA_ACTIVITY,
      pagination: { page: 1, page_size: 20, total_items: GA_ACTIVITY.length, total_pages: 1 },
    }),
    listGroupAdminDocuments: vi.fn().mockResolvedValue({
      items: GA_DOCS,
      pagination: { page: 1, page_size: 20, total_items: GA_DOCS.length, total_pages: 1 },
    }),
  };
  return { ...base, ...overrides } as unknown as ArchiveApiClient;
}

describe("Slice 5 — US2: Dark RTL GroupAdminPage (Q3 = A)", () => {
  it("renders two-column dark RTL workspace with zero light classes, max 1 orange CTA, and live folder->member access matrix updates", async () => {
    const user = userEvent.setup();
    const client = makeGroupAdminMockClient();

    const { container } = render(<GroupAdminPage client={client} me={GA_ME} />);

    await screen.findByRole("button", { name: /بایگانی اسناد مالی/ });

    // Zero legacy light-mode utility classes anywhere in GroupAdminPage
    expect(container.innerHTML).not.toContain("bg-white");
    expect(container.innerHTML).not.toContain("bg-slate-50");
    expect(container.innerHTML).not.toContain("bg-indigo-600");
    expect(container.innerHTML).not.toContain("text-slate-900");

    // Strictly 1 orange primary CTA in the active view
    const orangeCtas = container.querySelectorAll(".vault-cta-orange");
    expect(orangeCtas).toHaveLength(1);
    expect(orangeCtas[0]).toHaveTextContent("+ درخواست ایجاد پوشه");

    // Single administered group header badge (R4)
    expect(screen.getByText("گروه تحت مدیریت: گروه مالی")).toBeInTheDocument();

    // Matrix initially reflects selected first folder (READ) with zero mutation buttons
    const matrixTable = screen.getByRole("table", {
      name: "جدول ماتریس سطح دسترسی اعضای گروه (فقط‌خواندنی)",
    });
    expect(within(matrixTable).getByText("finance_admin")).toBeInTheDocument();
    expect(within(matrixTable).getByText("legal_member")).toBeInTheDocument();
    expect(within(matrixTable).getAllByText("مشاهده (READ)")).toHaveLength(2);
    expect(within(matrixTable).queryByRole("button")).not.toBeInTheDocument();

    // Selecting the second folder updates the read-only member access matrix to WRITE
    await user.click(screen.getByRole("button", { name: /کارتابل قراردادهای جاری/ }));
    expect(within(matrixTable).getAllByText("ویرایش و بارگذاری (WRITE)")).toHaveLength(2);
  });

  it("opens DarkModalShell for POST /api/v1/folder-requests, validates blank input, submits cleanly, and handles 409 preserving input", async () => {
    const user = userEvent.setup();
    const submitFolderRequest = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "DUPLICATE_FOLDER_NAME",
          message: "Duplicate folder name under parent",
        }),
      )
      .mockResolvedValueOnce({
        ...GA_REQUESTS[0],
        id: "req-new-1",
        proposed_name: "بخشنامه‌های ۱۴۰۴",
      });

    const client = makeGroupAdminMockClient({ submitFolderRequest });
    render(<GroupAdminPage client={client} me={GA_ME} />);
    await screen.findByRole("button", { name: /بایگانی اسناد مالی/ });

    // Open DarkModalShell via sole orange CTA
    await user.click(screen.getByRole("button", { name: "+ درخواست ایجاد پوشه" }));
    const dialog = screen.getByRole("dialog", { name: "ثبت درخواست ایجاد زیرپوشه جدید" });
    expect(dialog).toHaveClass("z-50");
    expect(dialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    // Client-side non-blank validation blocks with 0 network calls
    await user.click(within(dialog).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("نام پیشنهادی زیرپوشه الزامی است");
    expect(submitFolderRequest).not.toHaveBeenCalled();

    // Enter name -> first attempt hits 409 DUPLICATE_FOLDER_NAME, preserves input in dark alert
    const nameInput = within(dialog).getByLabelText("نام پیشنهادی زیرپوشه *");
    await user.type(nameInput, "بخشنامه‌های ۱۴۰۴");
    await user.click(within(dialog).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("تعارض داده");
    expect(nameInput).toHaveValue("بخشنامه‌های ۱۴۰۴");

    // Retry submit succeeds -> closes modal and displays dark confirmation banner
    await user.click(within(dialog).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));
    await waitFor(() => {
      expect(submitFolderRequest).toHaveBeenCalledWith({
        group_id: GROUP_FINANCE.id,
        parent_folder_id: GA_FOLDERS[0].id,
        proposed_name: "بخشنامه‌های ۱۴۰۴",
      });
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "درخواست ایجاد پوشه برای بررسی و تأیید مدیر ارشد ثبت شد.",
    );

    // Re-open and confirm Escape closes cleanly
    await user.click(screen.getByRole("button", { name: "+ درخواست ایجاد پوشه" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("preserves accessible «اعضای گروه (فقط‌خواندنی)» button, renders read-only activity/documents, and handles empty administered_group_ids", async () => {
    const user = userEvent.setup();
    const client = makeGroupAdminMockClient();

    const { unmount } = render(<GroupAdminPage client={client} me={GA_ME} />);
    await screen.findByRole("button", { name: /بایگانی اسناد مالی/ });

    // Preserved native button role for locked v0.1.0 & Slice 2 regression tests
    await user.click(screen.getByRole("button", { name: "اعضای گروه (فقط‌خواندنی)" }));
    const rosterTable = await screen.findByRole("table", {
      name: "جدول اعضای گروه (فقط‌خواندنی)",
    });
    expect(within(rosterTable).getByText("finance_admin")).toBeInTheDocument();
    expect(within(rosterTable).queryByRole("button")).not.toBeInTheDocument();

    // Switch to group-scoped activity & documents
    await user.click(screen.getByRole("button", { name: "گزارش فعالیت و اسناد گروه" }));
    expect(await screen.findByText("DOCUMENT_UPLOAD")).toBeInTheDocument();
    expect(screen.getByText("FIN-1403-88")).toBeInTheDocument();
    expect(screen.getByText("محرمانه")).toBeInTheDocument();
    unmount();

    // Empty administered_group_ids shows dark empty notice and fires 0 API calls
    const idleClient = makeGroupAdminMockClient();
    render(<GroupAdminPage client={idleClient} me={GA_EMPTY_ME} />);
    expect(
      screen.getByText("شما به عنوان مدیر هیچ گروهی تعیین نشده‌اید."),
    ).toBeInTheDocument();
    expect(idleClient.listGroupAdminMembers).not.toHaveBeenCalled();
  });

  it("supports all 4 operational states (skeleton, error with retry, empty) and clears dual storage on 401 inside App", async () => {
    const user = userEvent.setup();

    let resolveDeferred!: (val: {
      items: GroupMemberResponse[];
      pagination: { page: number; page_size: number; total_items: number; total_pages: number };
    }) => void;

    const listGroupAdminMembers = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDeferred = resolve;
          }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit sink unavailable",
        }),
      )
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      });

    const client = makeGroupAdminMockClient({
      listGroupAdminMembers,
      listFolders: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 100, total_items: 0, total_pages: 0 },
      }),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
      }),
    });

    const { unmount } = render(<GroupAdminPage client={client} me={GA_ME} />);

    // 1. Dark Skeleton Shimmer while loading
    expect(
      screen.getByRole("status", { name: "در حال بارگذاری پوشه‌ها و ماتریس دسترسی..." }),
    ).toBeInTheDocument();

    resolveDeferred({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    });

    // 2. Persian Empty State when 0 folders & 0 members
    expect(await screen.findByText("پوشه مجازی برای این گروه یافت نشد.")).toBeInTheDocument();
    expect(screen.getByText("عضوی برای این گروه ثبت نشده است.")).toBeInTheDocument();
    unmount();

    // 3. Recoverable 503 AUDIT_UNAVAILABLE error -> Retry recovers cleanly
    const { unmount: unmountRetry } = render(<GroupAdminPage client={client} me={GA_ME} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
    await user.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    expect(await screen.findByText("پوشه مجازی برای این گروه یافت نشد.")).toBeInTheDocument();
    unmountRetry();

    // 4. 401 Unauthorized inside <App /> immediately clears dual token storage and returns to LoginPage
    writeStoredToken("ga-secret-jwt-token", true);
    expect(readStoredToken().token).toBe("ga-secret-jwt-token");

    const unauthClient = makeGroupAdminMockClient({
      listGroupAdminMembers: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Token expired",
        }),
      ),
    });

    render(<App apiClient={unauthClient} initialMe={GA_ME} />);
    await waitFor(() => expect(unauthClient.searchDocuments).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "پنل مدیر گروه" }));

    await waitFor(() => {
      expect(readStoredToken().token).toBe("");
      expect(window.sessionStorage.length).toBe(0);
      expect(window.localStorage.length).toBe(0);
    });
    expect(await screen.findByRole("button", { name: /ورود به سامانه/ })).toBeInTheDocument();
  });
});

const SA_USER: UserResponse = {
  id: "usr-sa-root",
  external_subject: "oidc-sub-superadmin",
  username: "superadmin",
  display_name: "مدیر ارشد سامانه",
  email: "sa@vault.local",
  is_super_admin: true,
  is_active: true,
  created_at: "2026-01-01T07:00:00Z",
  groups: [],
};

const SA_ME: MeResponse = {
  user: SA_USER,
  groups: [],
  administered_group_ids: [],
};

function makeSuperAdminMockClient(
  overrides: Partial<Record<keyof ArchiveApiClient, unknown>> = {},
): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(SA_ME),
    listUsers: vi.fn().mockResolvedValue({
      items: [SA_USER, USER_ADMIN_A, USER_MEMBER_B],
      pagination: { page: 1, page_size: 20, total_items: 3, total_pages: 1 },
    }),
    createUser: vi.fn().mockResolvedValue({
      id: "usr-new-3",
      external_subject: "oidc-sub-new-3",
      username: "new_user",
      display_name: "کاربر جدید",
      email: "new@vault.local",
      is_super_admin: false,
      is_active: true,
      created_at: "2026-03-01T10:00:00Z",
      groups: [],
    }),
    updateUser: vi.fn().mockResolvedValue({
      ...USER_MEMBER_B,
      display_name: "کارشناس ارشد حقوقی",
      is_active: false,
    }),
    listGroups: vi.fn().mockResolvedValue({
      items: [GROUP_FINANCE, GROUP_LEGAL],
      pagination: { page: 1, page_size: 100, total_items: 2, total_pages: 1 },
    }),
    createGroup: vi.fn().mockResolvedValue({
      id: "grp-audit-3",
      name: "گروه حسابرسی",
      group_admin_user_id: USER_MEMBER_B.id,
      created_at: "2026-03-01T11:00:00Z",
    }),
    updateGroup: vi.fn().mockResolvedValue({
      ...GROUP_FINANCE,
      name: "گروه مالی و بودجه",
    }),
    listAdminGroupMembers: vi.fn().mockImplementation(async (groupId: string) => {
      if (groupId === GROUP_FINANCE.id) {
        return {
          items: GA_MEMBERS,
          pagination: { page: 1, page_size: 20, total_items: GA_MEMBERS.length, total_pages: 1 },
        };
      }
      return {
        items: [
          {
            user_id: USER_ADMIN_A.id,
            username: USER_ADMIN_A.username,
            display_name: USER_ADMIN_A.display_name,
            is_group_admin: false,
            assigned_at: "2026-01-04T09:00:00Z",
          },
        ],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      };
    }),
    addGroupMember: vi.fn().mockResolvedValue({
      user_id: SA_USER.id,
      username: SA_USER.username,
      display_name: SA_USER.display_name,
      is_group_admin: false,
      assigned_at: "2026-03-01T12:00:00Z",
    }),
    removeGroupMember: vi.fn().mockResolvedValue(undefined),
    assignGroupAdmin: vi.fn().mockResolvedValue({
      ...GROUP_FINANCE,
      group_admin_user_id: null,
    }),
    listFolders: vi.fn().mockResolvedValue({
      items: GA_FOLDERS,
      pagination: { page: 1, page_size: 100, total_items: GA_FOLDERS.length, total_pages: 1 },
    }),
    createFolderDirect: vi.fn().mockResolvedValue({
      id: "fld-new-1",
      parent_id: GA_FOLDERS[0].id,
      name: "زیرپوشه جدید",
      system_tags: ["امور مالی", "۱۴۰۳"],
      effective_permission: "ADMIN",
      created_at: "2026-03-02T09:00:00Z",
    }),
    updateFolder: vi.fn().mockResolvedValue({
      ...GA_FOLDERS[0],
      name: "بایگانی مالی به‌روزشده",
    }),
    listFolderPermissions: vi.fn().mockResolvedValue({
      items: [
        {
          id: "perm-1",
          group_id: GROUP_FINANCE.id,
          folder_id: GA_FOLDERS[0].id,
          permission_level: "READ",
          granted_by: SA_USER.id,
          granted_at: "2026-01-05T08:00:00Z",
        },
      ],
    }),
    setFolderPermission: vi.fn().mockResolvedValue({
      id: "perm-2",
      group_id: GROUP_LEGAL.id,
      folder_id: GA_FOLDERS[0].id,
      permission_level: "WRITE",
      granted_by: SA_USER.id,
      granted_at: "2026-03-02T09:30:00Z",
    }),
    revokeFolderPermission: vi.fn().mockResolvedValue(undefined),
    listFolderRequests: vi.fn().mockResolvedValue({
      items: GA_REQUESTS,
      pagination: { page: 1, page_size: 100, total_items: GA_REQUESTS.length, total_pages: 1 },
    }),
    approveFolderRequest: vi.fn().mockResolvedValue({
      ...GA_REQUESTS[0],
      status: "APPROVED",
      approved_name: "اسناد حسابرسی مصوب",
    }),
    rejectFolderRequest: vi.fn().mockResolvedValue({
      ...GA_REQUESTS[0],
      status: "REJECTED",
      decision_reason: "نام تکراری است",
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: GA_DOCS,
      pagination: { page: 1, page_size: 50, total_items: GA_DOCS.length, total_pages: 1 },
    }),
    moveDocument: vi.fn().mockResolvedValue({
      ...GA_DOCS[0],
      folder_id: GA_FOLDERS[1].id,
    }),
    listAdminAuditLogs: vi.fn().mockResolvedValue({
      items: [
        {
          ...GA_ACTIVITY[0],
          id: "aud-sa-1",
          action_type: "GROUP_ADMIN_ASSIGN",
          outcome: "DENIED",
          reason_code: "GROUP_ADMIN_ALREADY_ASSIGNED",
          safe_details: { http_status: 409, client_ip: "10.0.0.5" },
        },
      ],
      pagination: { page: 1, page_size: 25, total_items: 1, total_pages: 1 },
    }),
  };
  return { ...base, ...overrides } as unknown as ArchiveApiClient;
}

describe("Slice 5 — US3: Dark RTL SuperAdminPage Four-Tab Underline, Tab 1 Users & Tab 4 Governance", () => {
  it("renders preserved heading, 4 dark Underline tabs, Tab 1 search + zero-password create + edit user, and 0 legacy light classes", async () => {
    const user = userEvent.setup();
    const client = makeSuperAdminMockClient();

    const { container } = render(<SuperAdminPage client={client} />);

    expect(
      await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)"),
    ).toBeInTheDocument();

    // 4 locked Underline tabs
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(tabs[0]).toHaveTextContent("کاربران سامانه");
    expect(tabs[1]).toHaveTextContent("گروه‌ها و اعضا");
    expect(tabs[2]).toHaveTextContent("گزارش‌های ممیزی");
    expect(tabs[3]).toHaveTextContent("پوشه‌ها، مجوزها و درخواست‌ها");
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");

    // Zero legacy light classes & strictly 1 orange CTA in Tab 1
    expect(container.innerHTML).not.toContain("bg-white");
    expect(container.innerHTML).not.toContain("bg-slate-50");
    expect(container.innerHTML).not.toContain("bg-indigo-600");
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    // 0..N group pills & exclusive Group Admin pill shown
    expect(await screen.findByText("مدیر مالی")).toBeInTheDocument();
    expect(screen.getByText("گروه مالی (مدیر)")).toBeInTheDocument();
    expect(screen.getByText("گروه حقوقی")).toBeInTheDocument();
    expect(screen.getAllByText("بدون گروه (۰)").length).toBeGreaterThanOrEqual(1);

    // Server-backed search (?search=)
    await user.type(screen.getByLabelText("جست‌وجوی کاربران سامانه"), "finance_admin");
    await user.click(screen.getByRole("button", { name: "جست‌وجو" }));
    await waitFor(() => {
      expect(client.listUsers).toHaveBeenCalledWith(
        expect.objectContaining({ search: "finance_admin", page: 1, page_size: 20 }),
      );
    });

    // Open Create User DarkModalShell — strictly ZERO password inputs!
    await user.click(screen.getByRole("button", { name: "+ ایجاد کاربر جدید" }));
    const createDialog = screen.getByRole("dialog", { name: "ایجاد کاربر جدید سامانه" });
    expect(createDialog.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(createDialog.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    await user.type(within(createDialog).getByLabelText("شناسه بیرونی (OIDC sub) *"), "oidc-sub-new-3");
    await user.type(within(createDialog).getByLabelText("نام کاربری *"), "new_user");
    await user.type(within(createDialog).getByLabelText("نام نمایشی *"), "کاربر جدید");
    await user.click(within(createDialog).getByRole("button", { name: "ثبت کاربر جدید" }));

    await waitFor(() => {
      expect(client.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          external_subject: "oidc-sub-new-3",
          username: "new_user",
          display_name: "کاربر جدید",
          is_super_admin: false,
        }),
      );
    });

    // Edit user via PATCH /admin/users/{id}
    const editButtons = await screen.findAllByRole("button", { name: "ویرایش" });
    await user.click(editButtons[2]);
    const editDialog = screen.getByRole("dialog", { name: /ویرایش کاربر/ });
    const displayInput = within(editDialog).getByLabelText("نام نمایشی *");
    await user.clear(displayInput);
    await user.type(displayInput, "کارشناس ارشد حقوقی");
    await user.click(within(editDialog).getByRole("button", { name: "ذخیره تغییرات" }));

    await waitFor(() => {
      expect(client.updateUser).toHaveBeenCalledWith(
        USER_MEMBER_B.id,
        expect.objectContaining({ display_name: "کارشناس ارشد حقوقی" }),
      );
    });
  });

  it("renders Tab 4 («پوشه‌ها، مجوزها و درخواست‌ها») preserving folder create/rename, permissions grant/revoke, request review, and document move", async () => {
    const user = userEvent.setup();
    const client = makeSuperAdminMockClient();

    const { container } = render(<SuperAdminPage client={client} />);
    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");

    await user.click(screen.getByRole("tab", { name: /پوشه‌ها، مجوزها و درخواست‌ها/ }));
    expect(await screen.findByTestId("super-admin-governance-tab")).toBeInTheDocument();
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(container.innerHTML).not.toContain("bg-white");

    // 1. Direct folder creation via DarkModalShell
    await user.click(screen.getByRole("button", { name: "+ ایجاد پوشه مستقیم" }));
    const folderDialog = screen.getByRole("dialog", { name: "ایجاد مستقیم پوشه" });
    await user.type(within(folderDialog).getByLabelText("نام پوشه *"), "زیرپوشه جدید");
    await user.click(within(folderDialog).getByRole("button", { name: "ایجاد پوشه" }));
    await waitFor(() => {
      expect(client.createFolderDirect).toHaveBeenCalledWith({
        name: "زیرپوشه جدید",
        parent_id: null,
      });
    });

    // 2. Grant & revoke group-to-folder permission
    await user.selectOptions(screen.getByLabelText("انتخاب گروه برای مجوز"), GROUP_LEGAL.id);
    await user.selectOptions(screen.getByLabelText("سطح مجوز گروه"), "WRITE");
    await user.click(screen.getByRole("button", { name: "ثبت مجوز" }));
    await waitFor(() => {
      expect(client.setFolderPermission).toHaveBeenCalledWith(
        GA_FOLDERS[0].id,
        GROUP_LEGAL.id,
        "WRITE",
      );
    });

    await user.click(await screen.findByRole("button", { name: "لغو مجوز" }));
    await waitFor(() => {
      expect(client.revokeFolderPermission).toHaveBeenCalledWith(
        GA_FOLDERS[0].id,
        GROUP_FINANCE.id,
      );
    });

    // 3. Approve pending folder creation request with adjusted name
    await user.type(
      screen.getByLabelText(`نام اصلاح‌شده برای ${GA_REQUESTS[0].proposed_name}`),
      "اسناد حسابرسی مصوب",
    );
    await user.click(screen.getByRole("button", { name: "تأیید" }));
    await waitFor(() => {
      expect(client.approveFolderRequest).toHaveBeenCalledWith(GA_REQUESTS[0].id, {
        approved_name: "اسناد حسابرسی مصوب",
        decision_reason: null,
      });
    });

    // 4. Single-document move
    await user.selectOptions(screen.getByLabelText("انتخاب سند برای انتقال"), GA_DOCS[0].id);
    await user.selectOptions(screen.getByLabelText("انتخاب پوشه مقصد سند"), GA_FOLDERS[1].id);
    await user.click(screen.getByRole("button", { name: "انتقال سند" }));
    await waitFor(() => {
      expect(client.moveDocument).toHaveBeenCalledWith(GA_DOCS[0].id, GA_FOLDERS[1].id);
    });
  });
});

describe("Slice 5 — US4: Tab 2 («گروه‌ها و اعضا») Enforcing R1–R4, Q2 = A & Zero Move/Transfer Controls", () => {
  it("enforces R1 independent remove + Q2=A guidance, R2 eligible non-member add, R4 UI+server block, clear-admin, and strictly zero transfer flows", async () => {
    const user = userEvent.setup();
    const removeGroupMember = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "GROUP_ADMIN_REMOVAL_BLOCKED",
          message: "Cannot remove current Group Admin",
        }),
      )
      .mockResolvedValueOnce(undefined);

    const client = makeSuperAdminMockClient({ removeGroupMember });

    const { container } = render(<SuperAdminPage client={client} />);
    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");

    await user.click(screen.getByRole("tab", { name: /گروه‌ها و اعضا/ }));
    expect(await screen.findByTestId("super-admin-groups-tab")).toBeInTheDocument();

    // Strictly 1 orange CTA and ZERO move/transfer controls anywhere
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(container.textContent).not.toContain("انتقال کاربر");
    expect(container.textContent).not.toContain("جابه‌جایی عضو");

    // Live members of GROUP_FINANCE loaded via GET /api/v1/admin/groups/{id}/members
    const membersTable = await screen.findByRole("table", {
      name: "جدول اعضای گروه انتخاب‌شده",
    });
    expect(within(membersTable).getByText("finance_admin")).toBeInTheDocument();
    expect(within(membersTable).getByText("legal_member")).toBeInTheDocument();

    // Q2 = A two-step Persian guidance shown for Group Admin row
    expect(screen.getByText(new RegExp(GROUP_ADMIN_REMOVAL_GUIDANCE))).toBeInTheDocument();

    // Clicking «حذف از گروه» on Group Admin row surfaces mapped 409 GROUP_ADMIN_REMOVAL_BLOCKED alert
    const removeButtons = within(membersTable).getAllByRole("button", { name: "حذف از گروه" });
    await user.click(removeButtons[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(GROUP_ADMIN_REMOVAL_GUIDANCE);

    // Clicking «حذف از گروه» on regular member removes independently (R1)
    await user.click(removeButtons[1]);
    await waitFor(() => {
      expect(removeGroupMember).toHaveBeenCalledWith(GROUP_FINANCE.id, USER_MEMBER_B.id);
    });

    // R2: Add-member select excludes existing members (only SA_USER is eligible for GROUP_FINANCE)
    const addSelect = screen.getByLabelText("انتخاب کاربر برای افزودن به گروه");
    const addOptions = Array.from(addSelect.querySelectorAll("option")).map((o) => o.value);
    expect(addOptions).toContain(SA_USER.id);
    expect(addOptions).not.toContain(USER_ADMIN_A.id);
    expect(addOptions).not.toContain(USER_MEMBER_B.id);

    await user.selectOptions(addSelect, SA_USER.id);
    await user.click(screen.getByRole("button", { name: "افزودن عضو به گروه" }));
    await waitFor(() => {
      expect(client.addGroupMember).toHaveBeenCalledWith(GROUP_FINANCE.id, SA_USER.id);
    });

    // Clear Group Admin (user_id: null) restores eligibility (R4)
    await user.click(screen.getByRole("button", { name: "لغو مدیریت گروه" }));
    await waitFor(() => {
      expect(client.assignGroupAdmin).toHaveBeenCalledWith(GROUP_FINANCE.id, null);
    });

    // Switch to GROUP_LEGAL: R4 disables USER_ADMIN_A with Persian reason naming «گروه مالی»
    await user.click(screen.getByRole("button", { name: /گروه حقوقی/ }));
    await waitFor(() => {
      expect(client.listAdminGroupMembers).toHaveBeenCalledWith(
        GROUP_LEGAL.id,
        expect.objectContaining({ page: 1 }),
      );
    });

    const adminSelect = screen.getByLabelText("انتخاب مدیر گروه");
    const blockedOption = adminSelect.querySelector(
      `option[value="${USER_ADMIN_A.id}"]`,
    ) as HTMLOptionElement;
    expect(blockedOption).toBeDisabled();
    expect(blockedOption.textContent).toContain("گروه مالی");
    expect(blockedOption.textContent).toContain("غیرمجاز");

    // Create Group DarkModalShell ALSO blocks USER_ADMIN_A under R4
    await user.click(screen.getByRole("button", { name: "+ ایجاد گروه جدید" }));
    const groupModal = screen.getByRole("dialog", { name: "ایجاد گروه جدید" });
    const modalAdminSelect = within(groupModal).getByLabelText("مدیر یکتای گروه (اختیاری)");
    const modalBlockedOpt = modalAdminSelect.querySelector(
      `option[value="${USER_ADMIN_A.id}"]`,
    ) as HTMLOptionElement;
    expect(modalBlockedOpt).toBeDisabled();
    expect(modalBlockedOpt.textContent).toContain("گروه مالی");
  });

  it("maps server-side 409 GROUP_ADMIN_ALREADY_ASSIGNED cleanly and discards stale out-of-order group member responses", async () => {
    const user = userEvent.setup();

    let resolveSlowFinance!: (val: {
      items: GroupMemberResponse[];
      pagination: { page: number; page_size: number; total_items: number; total_pages: number };
    }) => void;

    const listAdminGroupMembers = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlowFinance = resolve;
          }),
      )
      .mockResolvedValueOnce({
        items: [
          {
            user_id: USER_MEMBER_B.id,
            username: "fresh_legal_only",
            display_name: "عضو تازه حقوقی",
            is_group_admin: false,
            assigned_at: "2026-02-01T10:00:00Z",
          },
        ],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      });

    const assignGroupAdmin = vi.fn().mockRejectedValue(
      new ApiClientError({
        status: 409,
        code: "GROUP_ADMIN_ALREADY_ASSIGNED",
        message: "Already admin",
        existingGroupId: GROUP_FINANCE.id,
        existingGroupName: "گروه مالی",
      }),
    );

    const client = makeSuperAdminMockClient({ listAdminGroupMembers, assignGroupAdmin });
    render(<SuperAdminPage client={client} />);
    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");

    await user.click(screen.getByRole("tab", { name: /گروه‌ها و اعضا/ }));
    // Immediately switch to GROUP_LEGAL while GROUP_FINANCE response is still pending
    await user.click(await screen.findByRole("button", { name: /گروه حقوقی/ }));
    expect(await screen.findByText("fresh_legal_only")).toBeInTheDocument();

    // Now resolve the older slower GROUP_FINANCE response — it MUST NOT overwrite GROUP_LEGAL!
    resolveSlowFinance({
      items: GA_MEMBERS,
      pagination: { page: 1, page_size: 20, total_items: GA_MEMBERS.length, total_pages: 1 },
    });
    await waitFor(() => {
      expect(screen.getByText("fresh_legal_only")).toBeInTheDocument();
      expect(screen.queryByText("finance_admin")).not.toBeInTheDocument();
    });

    // Server 409 GROUP_ADMIN_ALREADY_ASSIGNED (e.g. concurrent race) surfaces dark Persian alert
    await user.selectOptions(screen.getByLabelText("انتخاب مدیر گروه"), USER_MEMBER_B.id);
    await user.click(screen.getByRole("button", { name: "انتصاب مدیر گروه" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("گروه مالی");
  });
});

describe("Slice 5 — US5: Strictly Append-Only Audit Tab, Jalali Filters, Error Resilience & 401 Dual-Storage Clear", () => {
  it("renders Append-Only Audit Log tab with zero edit/delete buttons, validates Jalali dates client-side, and dispatches valid leap-year filters", async () => {
    const user = userEvent.setup();
    const client = makeSuperAdminMockClient();

    const { container } = render(<SuperAdminPage client={client} />);
    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");

    await user.click(screen.getByRole("tab", { name: "گزارش‌های ممیزی" }));
    const auditTab = await screen.findByTestId("super-admin-audit-tab");

    // Prominent Append-Only banner & zero delete/edit/purge controls
    expect(within(auditTab).getByTestId("audit-append-only-banner")).toHaveTextContent("Append-Only");
    expect(within(auditTab).queryByRole("button", { name: /حذف|ویرایش|پاک کردن گزارش/ })).not.toBeInTheDocument();
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(container.innerHTML).not.toContain("bg-white");

    // Table renders tabular-cell timestamps, action_type, HTTP status & client IP in dir="ltr"
    expect(await within(auditTab).findByText("GROUP_ADMIN_ASSIGN")).toBeInTheDocument();
    expect(within(auditTab).getByText("مسدود/ردشده")).toBeInTheDocument();
    expect(within(auditTab).getByText("HTTP 409")).toBeInTheDocument();
    expect(within(auditTab).getByText("10.0.0.5")).toBeInTheDocument();

    const initialCallCount = (client.listAdminAuditLogs as ReturnType<typeof vi.fn>).mock.calls.length;

    // Invalid non-leap 1402/12/30 blocked client-side with 0 additional network calls
    const fromInput = within(auditTab).getByLabelText("از تاریخ (شمسی)");
    const toInput = within(auditTab).getByLabelText("تا تاریخ (شمسی)");
    await user.type(fromInput, "1402/12/30");
    await user.click(within(auditTab).getByRole("button", { name: "اعمال فیلتر" }));
    expect(await within(auditTab).findByRole("alert")).toHaveTextContent("تاریخ شروع شمسی نامعتبر است");
    expect((client.listAdminAuditLogs as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      initialCallCount,
    );

    // Inverted range blocked client-side with 0 additional network calls
    await user.clear(fromInput);
    await user.type(fromInput, "1403/08/10");
    await user.type(toInput, "1403/08/01");
    await user.click(within(auditTab).getByRole("button", { name: "اعمال فیلتر" }));
    expect(await within(auditTab).findByRole("alert")).toHaveTextContent("بازه تاریخ نامعتبر است");
    expect((client.listAdminAuditLogs as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      initialCallCount,
    );

    // Valid leap-year 1403/12/30 + outcome + access_path dispatches with date_calendar: "jalali"
    await user.clear(fromInput);
    await user.clear(toInput);
    await user.type(fromInput, "1403/12/01");
    await user.type(toInput, "1403/12/30");
    await user.selectOptions(within(auditTab).getByLabelText("نتیجه رویداد"), "DENIED");
    await user.selectOptions(within(auditTab).getByLabelText("مسیر دسترسی"), "UI_API");
    await user.click(within(auditTab).getByRole("button", { name: "اعمال فیلتر" }));

    await waitFor(() => {
      expect(client.listAdminAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          outcome: "DENIED",
          access_path: "UI_API",
          date_from: "1403/12/01",
          date_to: "1403/12/30",
          date_calendar: "jalali",
          page: 1,
          page_size: 25,
        }),
      );
    });
  });

  it("handles 503 AUDIT_UNAVAILABLE with Retry and clears dual token storage on 401 inside App for SuperAdminPage", async () => {
    const user = userEvent.setup();

    const listAdminAuditLogs = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit sink unavailable",
        }),
      )
      .mockResolvedValueOnce({
        items: [],
        pagination: { page: 1, page_size: 25, total_items: 0, total_pages: 0 },
      });

    const retryClient = makeSuperAdminMockClient({ listAdminAuditLogs });
    const { unmount } = render(<SuperAdminPage client={retryClient} />);
    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");
    await user.click(screen.getByRole("tab", { name: "گزارش‌های ممیزی" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
    await user.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    expect(
      await screen.findByText("رکورد ممیزی با فیلتر انتخاب‌شده یافت نشد."),
    ).toBeInTheDocument();
    unmount();

    // 401 Unauthorized inside <App /> on SuperAdminPage immediately clears dual storage
    writeStoredToken("sa-secret-jwt-token", true);
    expect(readStoredToken().token).toBe("sa-secret-jwt-token");

    const unauthClient = makeSuperAdminMockClient({
      listUsers: vi.fn().mockRejectedValue(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Session expired",
        }),
      ),
    });

    render(<App apiClient={unauthClient} initialMe={SA_ME} />);
    await waitFor(() => expect(unauthClient.searchDocuments).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "پنل مدیر ارشد" }));

    await waitFor(() => {
      expect(readStoredToken().token).toBe("");
      expect(window.sessionStorage.length).toBe(0);
      expect(window.localStorage.length).toBe(0);
    });
    expect(await screen.findByRole("button", { name: /ورود به سامانه/ })).toBeInTheDocument();
  });
});
