import "@testing-library/jest-dom/vitest";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  ArchiveApiClient,
  type DocumentResponse,
  type FolderRequestResponse,
  type FolderResponse,
  type FolderTreeNodeResponse,
  type GroupMemberResponse,
  type GroupResponse,
  type MeResponse,
  type UserResponse,
} from "../api/client";
import { GroupAdminPage } from "../pages/GroupAdminPage";
import { SuperAdminPage } from "../pages/SuperAdminPage";
import { VaultPanelPage } from "../pages/VaultPanelPage";

const SUPER_ADMIN_USER: UserResponse = {
  id: "u-s9-sa",
  external_subject: "oidc-s9-sa",
  username: "s9_superadmin",
  display_name: "مدیر ارشد برش ۹",
  email: "sa9@archive.local",
  is_super_admin: true,
  is_active: true,
  created_at: "2026-01-01T08:00:00Z",
};

const GROUP_ADMIN_USER: UserResponse = {
  id: "u-s9-ga",
  external_subject: "oidc-s9-ga",
  username: "s9_groupadmin",
  display_name: "مدیر گروه مالی ۹",
  email: "ga9@archive.local",
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-02T08:00:00Z",
};

const REGULAR_USER: UserResponse = {
  id: "u-s9-reg",
  external_subject: "oidc-s9-reg",
  username: "s9_regular",
  display_name: "کاربر عادی ۹",
  email: "reg9@archive.local",
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-03T08:00:00Z",
};

const GROUP_FINANCE: GroupResponse = {
  id: "grp-s9-fin",
  name: "گروه مالی ۹",
  group_admin_user_id: GROUP_ADMIN_USER.id,
  created_at: "2026-01-01T09:00:00Z",
};

const GROUP_LEGAL: GroupResponse = {
  id: "grp-s9-leg",
  name: "گروه حقوقی ۹",
  group_admin_user_id: null,
  created_at: "2026-01-01T09:30:00Z",
};

const SA_ME: MeResponse = {
  user: SUPER_ADMIN_USER,
  groups: [],
  administered_group_ids: [],
};

const GA_ME: MeResponse = {
  user: GROUP_ADMIN_USER,
  groups: [
    { id: GROUP_FINANCE.id, name: GROUP_FINANCE.name, is_group_admin: true },
    { id: GROUP_LEGAL.id, name: GROUP_LEGAL.name, is_group_admin: false },
  ],
  administered_group_ids: [GROUP_FINANCE.id],
};

const REGULAR_ME: MeResponse = {
  user: REGULAR_USER,
  groups: [{ id: GROUP_FINANCE.id, name: GROUP_FINANCE.name, is_group_admin: false }],
  administered_group_ids: [],
};

function makeDeep5LevelTree(
  mode: "SUPER_ADMIN" | "GROUP_ADMIN",
): FolderTreeNodeResponse[] {
  const readOrAdmin = mode === "SUPER_ADMIN" ? "ADMIN" : "READ";
  const writeOrAdmin = mode === "SUPER_ADMIN" ? "ADMIN" : "WRITE";
  return [
    {
      id: "fld-l0",
      parent_id: null,
      name: "حوزه مالی",
      depth: 0,
      child_count: 1,
      path_segments: ["حوزه مالی"],
      system_tags: [],
      effective_permission: readOrAdmin,
      created_at: "2026-01-01T10:00:00Z",
    },
    {
      id: "fld-l1",
      parent_id: "fld-l0",
      name: "اداره قراردادها",
      depth: 1,
      child_count: 1,
      path_segments: ["حوزه مالی", "اداره قراردادها"],
      system_tags: ["حوزه مالی"],
      effective_permission: readOrAdmin,
      created_at: "2026-01-01T10:01:00Z",
    },
    {
      id: "fld-l2",
      parent_id: "fld-l1",
      name: "سال ۱۴۰۴",
      depth: 2,
      child_count: 1,
      path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴"],
      system_tags: ["حوزه مالی", "اداره قراردادها"],
      effective_permission: writeOrAdmin,
      created_at: "2026-01-01T10:02:00Z",
    },
    {
      id: "fld-l3",
      parent_id: "fld-l2",
      name: "فصل بهار",
      depth: 3,
      child_count: 1,
      path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار"],
      system_tags: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴"],
      effective_permission: writeOrAdmin,
      created_at: "2026-01-01T10:03:00Z",
    },
    {
      id: "fld-l4",
      parent_id: "fld-l3",
      name: "برگ کپی نهایی",
      depth: 4,
      child_count: 0,
      path_segments: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار", "برگ کپی نهایی"],
      system_tags: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار"],
      effective_permission: writeOrAdmin,
      created_at: "2026-01-01T10:04:00Z",
    },
    {
      id: "fld-r2",
      parent_id: null,
      name: "بایگانی مستقل",
      depth: 0,
      child_count: 0,
      path_segments: ["بایگانی مستقل"],
      system_tags: [],
      effective_permission: readOrAdmin,
      created_at: "2026-01-01T10:05:00Z",
    },
  ];
}

const SAMPLE_DOC: DocumentResponse = {
  id: "doc-s9-1",
  folder_id: "fld-l4",
  document_number: "S9-1404-01",
  document_date: "2025-04-10",
  document_date_jalali: "1404/01/21",
  document_source: "اداره مالی",
  classification_level: "INTERNAL",
  description: "سند آزمایشی عمیق",
  current_version_number: 1,
  latest_version_id: "ver-s9-1",
  system_tags: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار", "برگ کپی نهایی"],
  uploaded_by: SUPER_ADMIN_USER.id,
  effective_permission: "WRITE",
  created_at: "2026-01-05T09:00:00Z",
  updated_at: "2026-01-05T09:00:00Z",
};

const GA_MEMBERS: GroupMemberResponse[] = [
  {
    user_id: GROUP_ADMIN_USER.id,
    username: GROUP_ADMIN_USER.username,
    display_name: GROUP_ADMIN_USER.display_name,
    is_group_admin: true,
    assigned_at: "2026-01-02T08:00:00Z",
  },
  {
    user_id: REGULAR_USER.id,
    username: REGULAR_USER.username,
    display_name: REGULAR_USER.display_name,
    is_group_admin: false,
    assigned_at: "2026-01-03T08:00:00Z",
  },
];

const DEEP_REQUEST: FolderRequestResponse = {
  id: "req-s9-deep-1",
  group_id: GROUP_FINANCE.id,
  requested_by: GROUP_ADMIN_USER.id,
  parent_folder_id: "fld-l4",
  proposed_name: "پیوست‌های متمم",
  approved_name: null,
  status: "PENDING",
  reviewed_by: null,
  reviewed_at: null,
  decision_reason: null,
  created_folder_id: null,
  created_at: "2026-02-01T10:00:00Z",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Slice 9 — ArchiveApiClient Deep Tree Contract & 409 Mappings (T020)", () => {
  it("calls hidden tree routes with Bearer + UI_API headers and maps 409 folder errors preserving 'تعارض داده'", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ items: makeDeep5LevelTree("SUPER_ADMIN"), total_items: 6 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ items: makeDeep5LevelTree("GROUP_ADMIN"), total_items: 6 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const client = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "tok-s9-test",
    });

    const saTree = await client.listAdminFolderTree();
    expect(saTree.total_items).toBe(6);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/admin/folders/tree",
      expect.objectContaining({ headers: expect.any(Headers) }),
    );
    const firstHeaders = fetchMock.mock.calls[0][1].headers as Headers;
    expect(firstHeaders.get("Authorization")).toBe("Bearer tok-s9-test");
    expect(firstHeaders.get("X-Access-Path")).toBe("UI_API");

    const gaTree = await client.listGroupAdminFolderTree(GROUP_FINANCE.id);
    expect(gaTree.total_items).toBe(6);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `/api/v1/group-admin/groups/${GROUP_FINANCE.id}/folders/tree`,
      expect.objectContaining({ headers: expect.any(Headers) }),
    );

    const dupErr = new ApiClientError({
      status: 409,
      code: "DUPLICATE_FOLDER_NAME",
      message: "Duplicate sibling",
    });
    expect(dupErr.persianMessage).toContain("تعارض داده");

    const cycleErr = new ApiClientError({
      status: 409,
      code: "FOLDER_CYCLE_CONFLICT",
      message: "Cycle detected",
    });
    expect(cycleErr.persianMessage).toContain("تعارض داده");
    expect(cycleErr.persianMessage).toContain("زیرپوشه‌های آن");
  });
});

describe("Slice 9 — SuperAdminPage Tab 4 Arbitrary-Depth Tree & Cycle-Safe Governance (T020)", () => {
  it("renders 5-level tree, supports collapse/search, per-row +زیرپوشه at intermediate & leaf, iterative depth N+2 creation, cycle-safe move, full-path selects, request parent path, and error resilience", async () => {
    const user = userEvent.setup();
    const dynamicTree = [...makeDeep5LevelTree("SUPER_ADMIN")];
    const onUnauthorized = vi.fn();

    const listAdminFolderTree = vi.fn().mockImplementation(async () => ({
      items: [...dynamicTree],
      total_items: dynamicTree.length,
    }));

    const createFolderDirect = vi
      .fn()
      // 1. First leaf attempt triggers 409 DUPLICATE_FOLDER_NAME
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: "DUPLICATE_FOLDER_NAME",
          message: "Duplicate",
        }),
      )
      // 2. Retry succeeds -> inserts depth-5 folder into dynamicTree
      .mockImplementationOnce(async (payload: { name: string; parent_id?: string | null }) => {
        const created: FolderTreeNodeResponse = {
          id: "fld-l5",
          parent_id: payload.parent_id ?? null,
          name: payload.name,
          depth: 5,
          child_count: 0,
          path_segments: [
            "حوزه مالی",
            "اداره قراردادها",
            "سال ۱۴۰۴",
            "فصل بهار",
            "برگ کپی نهایی",
            payload.name,
          ],
          system_tags: ["حوزه مالی", "اداره قراردادها", "سال ۱۴۰۴", "فصل بهار", "برگ کپی نهایی"],
          effective_permission: "ADMIN",
          created_at: "2026-02-02T10:00:00Z",
        };
        const leafIdx = dynamicTree.findIndex((n) => n.id === "fld-l4");
        dynamicTree[leafIdx] = { ...dynamicTree[leafIdx], child_count: 1 };
        dynamicTree.splice(leafIdx + 1, 0, created);
        return created;
      })
      // 3. Subsequent depth N+2 creation under fld-l5 succeeds
      .mockResolvedValueOnce({
        id: "fld-l6",
        parent_id: "fld-l5",
        name: "بند هفتم",
        system_tags: [],
        effective_permission: "ADMIN",
        created_at: "2026-02-02T10:05:00Z",
      })
      // 4. 503 AUDIT_UNAVAILABLE fail-closed error preserves input
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit DB down",
        }),
      )
      // 5. 401 triggers onUnauthorized
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Expired",
        }),
      );

    const client = {
      listUsers: vi.fn().mockResolvedValue({
        items: [SUPER_ADMIN_USER],
        pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
      }),
      listGroups: vi.fn().mockResolvedValue({
        items: [GROUP_FINANCE, GROUP_LEGAL],
        pagination: { page: 1, page_size: 100, total_items: 2, total_pages: 1 },
      }),
      listAdminFolderTree,
      listFolders: vi.fn(),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [DEEP_REQUEST],
        pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
      }),
      searchDocuments: vi.fn().mockResolvedValue({
        items: [SAMPLE_DOC],
        pagination: { page: 1, page_size: 50, total_items: 1, total_pages: 1 },
      }),
      listFolderPermissions: vi.fn().mockResolvedValue({ items: [] }),
      listRecycleBin: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      }),
      createFolderDirect,
      updateFolder: vi.fn(),
    } as unknown as ArchiveApiClient;

    const { container } = render(
      <SuperAdminPage client={client} onUnauthorized={onUnauthorized} />,
    );

    await screen.findByText("پنل مدیریت ارشد سامانه (Super Admin)");
    expect(listAdminFolderTree).toHaveBeenCalledTimes(1);
    expect(client.listFolders).not.toHaveBeenCalled();

    // Open Tab 4
    await user.click(screen.getByRole("tab", { name: /پوشه‌ها، مجوزها و درخواست‌ها/ }));
    expect(await screen.findByTestId("super-admin-governance-tab")).toBeInTheDocument();

    // Visual & CTA locks: strictly 1 .vault-cta-orange, zero legacy light classes
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(container.innerHTML).not.toContain("bg-white");
    expect(container.innerHTML).not.toContain("bg-slate-50");
    expect(container.innerHTML).not.toContain("bg-indigo-600");
    expect(container.innerHTML).not.toContain("text-slate-900");

    // 1. All 5 levels rendered in tree table + depth pills + overflow-x-auto wrapper
    const folderTable = screen.getByRole("table", { name: "جدول پوشه‌های سامانه" });
    expect(within(folderTable).getByText("برگ کپی نهایی")).toBeInTheDocument();
    expect(within(folderTable).getByText("لایه ۵")).toBeInTheDocument();

    // 2. Request approval queue shows resolved deep target parent path
    const requestTable = screen.getByRole("table", { name: "صف درخواست‌های ایجاد پوشه" });
    expect(
      within(requestTable).getByText(
        "والد: حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
      ),
    ).toBeInTheDocument();

    // 3. Full-path options appear in permissions & document-move selects
    const permSelect = screen.getByLabelText("انتخاب پوشه برای مجوز");
    expect(
      within(permSelect).getByRole("option", {
        name: "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
      }),
    ).toBeInTheDocument();
    const moveSelect = screen.getByLabelText("انتخاب پوشه مقصد سند");
    expect(
      within(moveSelect).getByRole("option", {
        name: "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
      }),
    ).toBeInTheDocument();

    // 4. Collapse root hides deep descendants; expand restores them
    const rootRow = within(folderTable).getByTitle("حوزه مالی").closest("tr")!;
    await user.click(within(rootRow).getByRole("button", { name: "بستن زیرپوشه‌ها" }));
    expect(within(folderTable).queryByText("برگ کپی نهایی")).not.toBeInTheDocument();
    await user.click(within(rootRow).getByRole("button", { name: "باز کردن زیرپوشه‌ها" }));
    expect(within(folderTable).getByText("برگ کپی نهایی")).toBeInTheDocument();

    // 5. Persian/Arabic normalized search retains ancestor chain
    const searchInput = screen.getByLabelText("جست‌وجو در درخت پوشه‌های سامانه");
    await user.type(searchInput, "كپي");
    expect(within(folderTable).getByTitle("حوزه مالی")).toBeInTheDocument();
    expect(within(folderTable).getByText("برگ کپی نهایی")).toBeInTheDocument();
    expect(within(folderTable).queryByText("بایگانی مستقل")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "پاک کردن جست‌وجوی پوشه‌ها" }));
    expect(within(folderTable).getByText("بایگانی مستقل")).toBeInTheDocument();

    // 6. Edit/move modal excludes self & all transitive descendants (cycle prevention)
    const midRow = within(folderTable).getByTitle("حوزه مالی / اداره قراردادها").closest("tr")!;
    await user.click(within(midRow).getByRole("button", { name: "ویرایش / جابه‌جایی" }));
    const editDialog = screen.getByRole("dialog", { name: "ویرایش پوشه اداره قراردادها" });
    const editParentSelect = within(editDialog).getByLabelText("پوشه والد جدید");
    // Ancestor & sibling branch remain selectable
    expect(within(editParentSelect).getByRole("option", { name: "حوزه مالی" })).toBeInTheDocument();
    expect(
      within(editParentSelect).getByRole("option", { name: "بایگانی مستقل" }),
    ).toBeInTheDocument();
    // Self and transitive descendants are strictly excluded
    expect(
      within(editParentSelect).queryByRole("option", { name: /اداره قراردادها/ }),
    ).not.toBeInTheDocument();
    expect(
      within(editParentSelect).queryByRole("option", { name: /برگ کپی نهایی/ }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // 7. Click per-row non-orange "+ زیرپوشه" on deepest leaf -> 409 preserves input -> retry creates depth N+1
    const leafRow = within(folderTable).getByText("برگ کپی نهایی").closest("tr")!;
    const leafAddBtn = within(leafRow).getByRole("button", { name: "+ زیرپوشه" });
    expect(leafAddBtn).not.toHaveClass("vault-cta-orange");
    await user.click(leafAddBtn);

    const createDialog = screen.getByRole("dialog", { name: "ایجاد مستقیم پوشه" });
    expect(within(createDialog).getByLabelText("پوشه والد (اختیاری — سطح ریشه)")).toHaveValue(
      "fld-l4",
    );
    expect(within(createDialog).getByTestId("sa-create-folder-parent-preview")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
    );

    const nameInput = within(createDialog).getByLabelText("نام پوشه *");
    await user.type(nameInput, "پیوست ششم");
    await user.click(within(createDialog).getByRole("button", { name: "ایجاد پوشه" }));

    // 409 preserves typed input
    expect(await within(createDialog).findByRole("alert")).toHaveTextContent("تعارض داده");
    expect(nameInput).toHaveValue("پیوست ششم");

    // Retry succeeds -> refreshes tree -> depth-5 "پیوست ششم" now appears with its own "+ زیرپوشه"
    await user.click(within(createDialog).getByRole("button", { name: "ایجاد پوشه" }));
    await waitFor(() => {
      expect(createFolderDirect).toHaveBeenCalledWith({
        name: "پیوست ششم",
        parent_id: "fld-l4",
      });
    });

    const refreshedFolderTable = await screen.findByRole("table", {
      name: "جدول پوشه‌های سامانه",
    });
    const newLeafRow = (await within(refreshedFolderTable).findByText("پیوست ششم")).closest(
      "tr",
    )!;
    expect(within(newLeafRow).getByText("لایه ۶")).toBeInTheDocument();

    // 8. Immediately create depth N+2 subfolder under the newly created depth-5 folder
    await user.click(within(newLeafRow).getByRole("button", { name: "+ زیرپوشه" }));
    const nextDialog = screen.getByRole("dialog", { name: "ایجاد مستقیم پوشه" });
    expect(within(nextDialog).getByLabelText("پوشه والد (اختیاری — سطح ریشه)")).toHaveValue(
      "fld-l5",
    );
    await user.type(within(nextDialog).getByLabelText("نام پوشه *"), "بند هفتم");
    await user.click(within(nextDialog).getByRole("button", { name: "ایجاد پوشه" }));
    await waitFor(() => {
      expect(createFolderDirect).toHaveBeenLastCalledWith({
        name: "بند هفتم",
        parent_id: "fld-l5",
      });
    });

    // 9. 503 Fail-Closed preserves input, then 401 triggers onUnauthorized
    await user.click(screen.getByRole("button", { name: "+ ایجاد پوشه مستقیم" }));
    const errDialog = screen.getByRole("dialog", { name: "ایجاد مستقیم پوشه" });
    const errNameInput = within(errDialog).getByLabelText("نام پوشه *");
    await user.type(errNameInput, "آزمایش خطا");
    await user.click(within(errDialog).getByRole("button", { name: "ایجاد پوشه" }));
    expect(await within(errDialog).findByRole("alert")).toHaveTextContent("Fail-Closed");
    expect(errNameInput).toHaveValue("آزمایش خطا");

    await user.click(within(errDialog).getByRole("button", { name: "ایجاد پوشه" }));
    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });
});

describe("Slice 9 — GroupAdminPage Single-Group Deep Tree & Deep Subfolder Requests (T020)", () => {
  it("loads strictly single-group deep tree, updates read-only matrix on deep leaf click, submits deep requests via per-node button, resolves parent paths, and handles 404/409/503/401", async () => {
    const user = userEvent.setup();
    const gaTree = makeDeep5LevelTree("GROUP_ADMIN");
    const onUnauthorized = vi.fn();

    const listGroupAdminFolderTree = vi.fn().mockResolvedValue({
      items: gaTree,
      total_items: gaTree.length,
    });
    const submitFolderRequest = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit unavailable",
        }),
      )
      .mockResolvedValueOnce({
        ...DEEP_REQUEST,
        id: "req-s9-new",
        parent_folder_id: "fld-l4",
        proposed_name: "زیرپوشه عمیق مصوب",
      })
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Expired",
        }),
      );

    const client = {
      listGroupAdminMembers: vi.fn().mockResolvedValue({
        items: GA_MEMBERS,
        pagination: { page: 1, page_size: 20, total_items: GA_MEMBERS.length, total_pages: 1 },
      }),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [DEEP_REQUEST],
        pagination: { page: 1, page_size: 50, total_items: 1, total_pages: 1 },
      }),
      listGroupAdminFolderTree,
      listFolders: vi.fn(),
      submitFolderRequest,
    } as unknown as ArchiveApiClient;

    const { container } = render(
      <GroupAdminPage client={client} me={GA_ME} onUnauthorized={onUnauthorized} />,
    );

    await screen.findByRole("button", { name: /برگ کپی نهایی/ });
    expect(listGroupAdminFolderTree).toHaveBeenCalledWith(GROUP_FINANCE.id);
    expect(client.listFolders).not.toHaveBeenCalled();

    // Strictly 1 orange CTA & zero legacy light classes
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    expect(container.innerHTML).not.toContain("bg-white");
    expect(container.innerHTML).not.toContain("bg-slate-50");

    // Clicking deepest leaf updates read-only matrix from READ -> WRITE and shows full path chip
    const matrixTable = screen.getByRole("table", {
      name: "جدول ماتریس سطح دسترسی اعضای گروه (فقط‌خواندنی)",
    });
    expect(within(matrixTable).getAllByText("مشاهده (READ)")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /برگ کپی نهایی/ }));
    expect(within(matrixTable).getAllByText("ویرایش و بارگذاری (WRITE)")).toHaveLength(2);
    expect(within(matrixTable).queryByRole("button")).not.toBeInTheDocument();

    // Request status table renders resolved deep parent path
    const statusTable = screen.getByRole("table", { name: "جدول وضعیت درخواست‌های ایجاد پوشه" });
    expect(
      within(statusTable).getByText(
        "والد: حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
      ),
    ).toBeInTheDocument();

    // Collapse & expand tree in GroupAdminPage
    const folderList = screen.getByRole("list", { name: "فهرست پوشه‌های مجاز گروه" });
    const rootLi = within(folderList).getByRole("button", { name: /حوزه مالی/ }).closest("li")!;
    await user.click(within(rootLi).getByRole("button", { name: "بستن زیرپوشه‌ها" }));
    expect(within(folderList).queryByRole("button", { name: /برگ کپی نهایی/ })).not.toBeInTheDocument();
    await user.click(within(rootLi).getByRole("button", { name: "باز کردن زیرپوشه‌ها" }));
    expect(within(folderList).getByRole("button", { name: /برگ کپی نهایی/ })).toBeInTheDocument();

    // Click per-node non-orange "درخواست زیرپوشه" on deepest leaf
    const leafLi = within(folderList)
      .getByRole("button", { name: /برگ کپی نهایی/ })
      .closest("li")!;
    const leafReqBtn = within(leafLi).getByRole("button", { name: "درخواست زیرپوشه" });
    expect(leafReqBtn).not.toHaveClass("vault-cta-orange");
    await user.click(leafReqBtn);

    const dialog = screen.getByRole("dialog", { name: "ثبت درخواست ایجاد زیرپوشه جدید" });
    const parentSelect = within(dialog).getByLabelText("پوشه والد مجاز (غیرریشه) *");
    expect(parentSelect).toHaveValue("fld-l4");
    // Root option is NEVER offered to Group Admin
    expect(within(parentSelect).queryByRole("option", { name: /Root/i })).not.toBeInTheDocument();
    expect(within(dialog).getByTestId("ga-req-parent-preview")).toHaveTextContent(
      "حوزه مالی / اداره قراردادها / سال ۱۴۰۴ / فصل بهار / برگ کپی نهایی",
    );

    // 503 preserves input -> retry succeeds
    const proposedInput = within(dialog).getByLabelText("نام پیشنهادی زیرپوشه *");
    await user.type(proposedInput, "زیرپوشه عمیق مصوب");
    await user.click(within(dialog).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Fail-Closed");
    expect(proposedInput).toHaveValue("زیرپوشه عمیق مصوب");

    await user.click(within(dialog).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));
    await waitFor(() => {
      expect(submitFolderRequest).toHaveBeenCalledWith({
        group_id: GROUP_FINANCE.id,
        parent_folder_id: "fld-l4",
        proposed_name: "زیرپوشه عمیق مصوب",
      });
    });
    expect(await screen.findByRole("status")).toBeInTheDocument();

    // Intermediate node quick request triggers 401 -> invokes onUnauthorized
    const refreshedFolderList = await screen.findByRole("list", {
      name: "فهرست پوشه‌های مجاز گروه",
    });
    const midLi = within(refreshedFolderList)
      .getByRole("button", { name: /اداره قراردادها/ })
      .closest("li")!;
    await user.click(within(midLi).getByRole("button", { name: "درخواست زیرپوشه" }));
    const dialog2 = await screen.findByRole("dialog", {
      name: "ثبت درخواست ایجاد زیرپوشه جدید",
    });
    expect(within(dialog2).getByLabelText("پوشه والد مجاز (غیرریشه) *")).toHaveValue("fld-l1");
    await user.type(within(dialog2).getByLabelText("نام پیشنهادی زیرپوشه *"), "آزمایش ۴۰۱");
    await user.click(within(dialog2).getByRole("button", { name: "ارسال درخواست ایجاد پوشه" }));
    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });

  it("falls back cleanly to listFolders when legacy partial mock omits listGroupAdminFolderTree", async () => {
    const legacyFolders: FolderResponse[] = [
      {
        id: "fld-legacy-1",
        parent_id: "fld-external",
        name: "پوشه سازگار قدیمی",
        system_tags: [],
        effective_permission: "READ",
        created_at: "2026-01-01T08:00:00Z",
      },
    ];
    const listFolders = vi.fn().mockResolvedValue({
      items: legacyFolders,
      pagination: { page: 1, page_size: 100, total_items: 1, total_pages: 1 },
    });

    const client = {
      listGroupAdminMembers: vi.fn().mockResolvedValue({
        items: GA_MEMBERS,
        pagination: { page: 1, page_size: 20, total_items: 2, total_pages: 1 },
      }),
      listFolderRequests: vi.fn().mockResolvedValue({
        items: [],
        pagination: { page: 1, page_size: 50, total_items: 0, total_pages: 0 },
      }),
      listFolders,
    } as unknown as ArchiveApiClient;

    render(<GroupAdminPage client={client} me={GA_ME} />);
    expect(await screen.findByRole("button", { name: /پوشه سازگار قدیمی/ })).toBeInTheDocument();
    expect(listFolders).toHaveBeenCalledWith({ page: 1, page_size: 100 });
  });
});

describe("Slice 9 — VaultPanelPage Contextual Deep Subfolder Modals & Role Guards (T020)", () => {
  function makeVaultClient(
    overrides: Partial<Record<keyof ArchiveApiClient, unknown>> = {},
  ): ArchiveApiClient {
    const rootFolder: FolderResponse = {
      id: "v-root",
      parent_id: null,
      name: "حوزه مالی",
      system_tags: [],
      effective_permission: "WRITE",
      created_at: "2026-01-01T08:00:00Z",
    };
    const deepLeaf: FolderResponse = {
      id: "v-leaf",
      parent_id: "v-root",
      name: "برگ نهایی",
      system_tags: ["حوزه مالی"],
      effective_permission: "WRITE",
      created_at: "2026-01-01T08:01:00Z",
    };

    const listFolders = vi.fn().mockImplementation(async (params?: { parent_id?: string }) => {
      if (!params?.parent_id) {
        return {
          items: [rootFolder],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        };
      }
      if (params.parent_id === "v-root") {
        return {
          items: [deepLeaf],
          pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
        };
      }
      return {
        items: [],
        pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
      };
    });

    return {
      listFolders,
      searchDocuments: vi.fn().mockResolvedValue({
        items: [SAMPLE_DOC],
        pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
      }),
      listDocumentVersions: vi.fn().mockResolvedValue({ items: [] }),
      createFolderDirect: vi.fn().mockResolvedValue({
        id: "v-created",
        parent_id: "v-leaf",
        name: "زیرپوشه متنی",
        system_tags: [],
        effective_permission: "ADMIN",
        created_at: "2026-02-01T08:00:00Z",
      }),
      submitFolderRequest: vi.fn().mockResolvedValue(DEEP_REQUEST),
      ...overrides,
    } as unknown as ArchiveApiClient;
  }

  it("SUPER_ADMIN can create folders at root and deep leaves, refreshes subfolders, and coordinates Escape with DocumentInspectorDrawer", async () => {
    const user = userEvent.setup();
    const client = makeVaultClient();

    const { container } = render(<VaultPanelPage client={client} me={SA_ME} />);
    const browserSection = screen.getByRole("region", { name: "مرورگر پوشه‌های مجاز" });
    await within(browserSection).findByRole("button", { name: "حوزه مالی" });
    expect(client.listFolders).toHaveBeenCalledTimes(1);

    // At root: sees non-orange "+ ایجاد پوشه"
    const rootCreateBtn = within(browserSection).getByRole("button", { name: "+ ایجاد پوشه" });
    expect(rootCreateBtn).not.toHaveClass("vault-cta-orange");
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);

    // Navigate two levels deep to leaf "برگ نهایی"
    await user.click(within(browserSection).getByRole("button", { name: "حوزه مالی" }));
    await user.click(await within(browserSection).findByRole("button", { name: "برگ نهایی" }));

    // Inside deep leaf: button updates to "+ ایجاد زیرپوشه"
    const subCreateBtn = await within(browserSection).findByRole("button", {
      name: "+ ایجاد زیرپوشه",
    });
    expect(subCreateBtn).not.toHaveClass("vault-cta-orange");

    // Open DocumentInspectorDrawer first, then open subfolder modal -> Escape closes ONLY modal!
    await user.click(screen.getAllByText(SAMPLE_DOC.document_number)[0]);
    expect(await screen.findByTestId("document-inspector-panel")).toBeInTheDocument();

    await user.click(subCreateBtn);
    const modal = screen.getByRole("dialog", { name: "ایجاد زیرپوشه جدید" });
    expect(within(modal).getByTestId("vault-create-subfolder-path")).toHaveTextContent(
      "حوزه مالی / برگ نهایی",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "ایجاد زیرپوشه جدید" })).not.toBeInTheDocument();
    expect(screen.getByTestId("document-inspector-panel")).toBeInTheDocument();

    // Re-open, check blank validation (0 network calls), then submit deep leaf creation
    await user.click(subCreateBtn);
    const modal2 = screen.getByRole("dialog", { name: "ایجاد زیرپوشه جدید" });
    await user.click(within(modal2).getByRole("button", { name: "ایجاد زیرپوشه" }));
    expect(within(modal2).getByRole("alert")).toHaveTextContent("وارد کردن نام پوشه الزامی است");
    expect(client.createFolderDirect).not.toHaveBeenCalled();

    await user.type(within(modal2).getByLabelText("نام پوشه *"), "زیرپوشه برگ");
    await user.click(within(modal2).getByRole("button", { name: "ایجاد زیرپوشه" }));
    await waitFor(() => {
      expect(client.createFolderDirect).toHaveBeenCalledWith({
        name: "زیرپوشه برگ",
        parent_id: "v-leaf",
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent("زیرپوشه برگ");
  });

  it("GROUP_ADMIN sees '+ درخواست زیرپوشه' strictly inside navigated subfolder (hidden at root) and submits audited request", async () => {
    const user = userEvent.setup();
    const client = makeVaultClient();

    render(<VaultPanelPage client={client} me={GA_ME} />);
    const browserSection = screen.getByRole("region", { name: "مرورگر پوشه‌های مجاز" });
    await within(browserSection).findByRole("button", { name: "حوزه مالی" });

    // Strictly hidden at vault root!
    expect(screen.queryByRole("button", { name: "+ درخواست زیرپوشه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ ایجاد پوشه" })).not.toBeInTheDocument();

    // Enter subfolder -> deep leaf
    await user.click(within(browserSection).getByRole("button", { name: "حوزه مالی" }));
    await user.click(await within(browserSection).findByRole("button", { name: "برگ نهایی" }));

    const reqBtn = await within(browserSection).findByRole("button", {
      name: "+ درخواست زیرپوشه",
    });
    expect(reqBtn).not.toHaveClass("vault-cta-orange");
    await user.click(reqBtn);

    const modal = screen.getByRole("dialog", { name: "درخواست ایجاد زیرپوشه در مسیر فعلی" });
    expect(within(modal).getByTestId("vault-request-subfolder-path")).toHaveTextContent(
      "حوزه مالی / برگ نهایی",
    );
    await user.type(within(modal).getByLabelText("نام پیشنهادی زیرپوشه *"), "درخواست عمیق");
    await user.click(within(modal).getByRole("button", { name: "ارسال درخواست زیرپوشه" }));

    await waitFor(() => {
      expect(client.submitFolderRequest).toHaveBeenCalledWith({
        group_id: GROUP_FINANCE.id,
        parent_folder_id: "v-leaf",
        proposed_name: "درخواست عمیق",
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent("درخواست عمیق");
  });

  it("regular user sees strictly zero folder create/request triggers at root or inside subfolders", async () => {
    const user = userEvent.setup();
    const client = makeVaultClient();

    render(<VaultPanelPage client={client} me={REGULAR_ME} />);
    const browserSection = screen.getByRole("region", { name: "مرورگر پوشه‌های مجاز" });
    await within(browserSection).findByRole("button", { name: "حوزه مالی" });
    expect(screen.queryByRole("button", { name: "+ ایجاد پوشه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ ایجاد زیرپوشه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ درخواست زیرپوشه" })).not.toBeInTheDocument();

    await user.click(within(browserSection).getByRole("button", { name: "حوزه مالی" }));
    await within(browserSection).findByRole("button", { name: "برگ نهایی" });
    expect(screen.queryByRole("button", { name: "+ ایجاد پوشه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ ایجاد زیرپوشه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ درخواست زیرپوشه" })).not.toBeInTheDocument();
  });
});
