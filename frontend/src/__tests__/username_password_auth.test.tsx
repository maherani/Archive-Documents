import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiClientError,
  ArchiveApiClient,
  type AdminSetPasswordResponse,
  type AuthStatusResponse,
  type ChangePasswordResponse,
  type LoginResponse,
  type MeResponse,
  type UserResponse,
} from "../api/client";
import App from "../App";
import { ARCHIVE_TOKEN_STORAGE_KEY, clearStoredToken } from "../auth/tokenStorage";
import { SuperAdminUsersTab } from "../components/admin/SuperAdminUsersTab";

const REGULAR_USER: UserResponse = {
  id: "11111111-1111-4111-8111-111111111111",
  external_subject: "oidc-alice",
  username: "alice_vault",
  display_name: "آلیس رضایی",
  email: "alice@example.local",
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-10T08:00:00Z",
};

const REGULAR_ME: MeResponse = {
  user: REGULAR_USER,
  groups: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "گروه مالی",
      is_group_admin: false,
    },
  ],
  administered_group_ids: [],
};

const NEW_USER: UserResponse = {
  id: "33333333-3333-4333-8333-333333333333",
  external_subject: "oidc-new-user",
  username: "m_ahmadi",
  display_name: "مریم احمدی",
  email: "m.ahmadi@example.local",
  is_super_admin: false,
  is_active: true,
  created_at: "2026-01-12T08:00:00Z",
};

function makeClient(overrides?: Partial<ArchiveApiClient>): ArchiveApiClient {
  const base = {
    getMe: vi.fn().mockResolvedValue(REGULAR_ME),
    login: vi.fn().mockResolvedValue({
      access_token: "avs_initial_token_1234567890abcdefghij",
      token_type: "bearer",
      expires_at: "2026-12-14T12:00:00Z",
      must_change_password: false,
      me: REGULAR_ME,
    } satisfies LoginResponse),
    getAuthStatus: vi.fn().mockResolvedValue({
      auth_method: "local_session",
      must_change_password: false,
      session_expires_at: "2026-12-14T12:00:00Z",
      me: REGULAR_ME,
    } satisfies AuthStatusResponse),
    logout: vi.fn().mockResolvedValue(undefined),
    changePassword: vi.fn().mockResolvedValue({
      access_token: "avs_rotated_token_1234567890abcdefghij",
      token_type: "bearer",
      expires_at: "2026-12-15T12:00:00Z",
      must_change_password: false,
      sessions_revoked_count: 2,
    } satisfies ChangePasswordResponse),
    adminSetUserPassword: vi.fn().mockResolvedValue({
      user_id: REGULAR_USER.id,
      must_change_password: true,
      password_updated_at: "2026-12-13T12:00:00Z",
      sessions_revoked_count: 1,
      lockout_cleared: true,
    } satisfies AdminSetPasswordResponse),
    listUsers: vi.fn().mockResolvedValue({
      items: [REGULAR_USER],
      pagination: { page: 1, page_size: 20, total_items: 1, total_pages: 1 },
    }),
    createUser: vi.fn().mockResolvedValue(NEW_USER),
    updateUser: vi.fn().mockResolvedValue(REGULAR_USER),
    listFolders: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    searchDocuments: vi.fn().mockResolvedValue({
      items: [],
      pagination: { page: 1, page_size: 20, total_items: 0, total_pages: 0 },
    }),
    ...overrides,
  };
  return base as unknown as ArchiveApiClient;
}

beforeEach(() => {
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearStoredToken();
  window.sessionStorage.clear();
  window.localStorage.clear();
  cleanup();
});

describe("Slice 8 — Username/Password Auth, Password Lifecycle & Admin Reset UI (T041)", () => {
  it("handles uniform 401, 429 Retry-After, 503 AUDIT_UNAVAILABLE, and >128-char client block on LoginPage", async () => {
    const user = userEvent.setup();
    const loginMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({ status: 401, code: "UNAUTHORIZED", message: "Bad creds" }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 429,
          code: "TOO_MANY_REQUESTS",
          message: "Rate limited",
          retryAfterSeconds: 35,
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit DB down",
        }),
      );

    const client = makeClient({ login: loginMock });
    render(<App apiClient={client} />);

    // 1. Oversized (> 128 chars) rejected client-side with 0 network calls
    await user.type(screen.getByLabelText("نام کاربری"), "alice_vault");
    await user.click(screen.getByLabelText("رمز عبور"));
    await user.paste("A".repeat(129));
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    expect(screen.getByRole("alert")).toHaveTextContent("۱۲۸");
    expect(loginMock).not.toHaveBeenCalled();

    // 2. Uniform 401 error without leaking password
    const pwInput = screen.getByLabelText("رمز عبور");
    await user.clear(pwInput);
    const wrongPw = "Wrong-Secret-2026!";
    await user.type(pwInput, wrongPw);
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    const alert401 = await screen.findByRole("alert");
    expect(alert401).toHaveTextContent("نام کاربری یا رمز عبور نادرست است.");
    expect(alert401.textContent).not.toContain(wrongPw);

    // 3. 429 TOO_MANY_REQUESTS with Persian Retry-After seconds
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    const alert429 = await screen.findByRole("alert");
    expect(alert429).toHaveTextContent("۳۵");

    // 4. 503 AUDIT_UNAVAILABLE
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));
    const alert503 = await screen.findByRole("alert");
    expect(alert503).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
  });

  it("enforces mandatory rotation on first login and browser reload, hiding AppShell until rotated and preserving Remember-Me tier", async () => {
    const user = userEvent.setup();
    const tempToken = "avs_temp_must_change_1234567890abcdef";
    const freshToken = "avs_fresh_rotated_token_1234567890abcdef";

    const client = makeClient({
      login: vi.fn().mockResolvedValue({
        access_token: tempToken,
        token_type: "bearer",
        expires_at: "2026-12-20T12:00:00Z",
        must_change_password: true,
        me: REGULAR_ME,
      } satisfies LoginResponse),
      changePassword: vi.fn().mockResolvedValue({
        access_token: freshToken,
        token_type: "bearer",
        expires_at: "2026-12-20T12:00:00Z",
        must_change_password: false,
        sessions_revoked_count: 1,
      } satisfies ChangePasswordResponse),
    });

    const firstMount = render(<App apiClient={client} />);
    await user.type(screen.getByLabelText("نام کاربری"), "alice_vault");
    await user.type(screen.getByLabelText("رمز عبور"), "V@ult-Temp-2026!");
    await user.click(screen.getByRole("checkbox", { name: "مرا به خاطر بسپار" }));
    await user.click(screen.getByRole("button", { name: "ورود به سامانه" }));

    // Mandatory screen shown, AppShell completely hidden, token persisted in localStorage
    expect(await screen.findByTestId("mandatory-password-change-screen")).toBeInTheDocument();
    expect(firstMount.container.querySelector("header")).toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(tempToken);
    firstMount.unmount();

    // Simulate browser reload -> GET /auth/status keeps MandatoryPasswordChangeScreen active
    const reloadClient = makeClient({
      getAuthStatus: vi.fn().mockResolvedValue({
        auth_method: "local_session",
        must_change_password: true,
        session_expires_at: "2026-12-20T12:00:00Z",
        me: REGULAR_ME,
      } satisfies AuthStatusResponse),
      changePassword: vi.fn().mockResolvedValue({
        access_token: freshToken,
        token_type: "bearer",
        expires_at: "2026-12-20T12:00:00Z",
        must_change_password: false,
        sessions_revoked_count: 1,
      } satisfies ChangePasswordResponse),
    });

    const secondMount = render(<App apiClient={reloadClient} />);
    const screenEl = await screen.findByTestId("mandatory-password-change-screen");
    expect(screenEl.querySelector("main")).toHaveClass("overflow-x-hidden", "overflow-y-auto");
    expect(secondMount.container.querySelector("header")).toBeNull();

    // Complete rotation
    await user.type(screen.getByLabelText("رمز عبور فعلی (موقت)"), "V@ult-Temp-2026!");
    await user.type(screen.getByLabelText("رمز عبور جدید"), "V@ult-Final-2026!");
    await user.type(screen.getByLabelText("تکرار رمز عبور جدید"), "V@ult-Final-2026!");
    await user.click(screen.getByRole("button", { name: "ثبت رمز عبور جدید و ورود به سامانه" }));

    // Enters AppShell and preserves Remember-Me localStorage tier with fresh token
    expect(await screen.findByText("آلیس رضایی")).toBeInTheDocument();
    expect(secondMount.container.querySelector("header")).not.toBeNull();
    expect(window.localStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(freshToken);
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("supports top-bar non-orange self-service password change modal and real server-revoked Sign-Out (including 503 alert)", async () => {
    const user = userEvent.setup();
    const initialToken = "avs_active_session_1234567890abcdef";
    const rotatedToken = "avs_after_self_change_1234567890abcdef";
    window.sessionStorage.setItem(ARCHIVE_TOKEN_STORAGE_KEY, initialToken);

    const changePwMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 422,
          code: "INVALID_CURRENT_PASSWORD",
          message: "Wrong current password",
        }),
      )
      .mockResolvedValueOnce({
        access_token: rotatedToken,
        token_type: "bearer",
        expires_at: "2026-12-15T12:00:00Z",
        must_change_password: false,
        sessions_revoked_count: 2,
      } satisfies ChangePasswordResponse);

    const logoutMock = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit unavailable",
        }),
      )
      .mockResolvedValueOnce(undefined);

    const client = makeClient({
      changePassword: changePwMock,
      logout: logoutMock,
    });

    render(<App apiClient={client} />);
    expect(await screen.findByText("آلیس رضایی")).toBeInTheDocument();

    // Top-bar trigger is secondary non-orange
    const changePwBtn = screen.getByRole("button", { name: "تغییر رمز عبور" });
    expect(changePwBtn).not.toHaveClass("vault-cta-orange");

    await user.click(changePwBtn);
    const dialog = screen.getByRole("dialog", { name: "تغییر رمز عبور حساب کاربری" });

    // Live checklist updates as user types a compliant password
    await user.type(within(dialog).getByLabelText("رمز عبور فعلی *"), "Wrong-Old-2026!");
    await user.type(within(dialog).getByLabelText("رمز عبور جدید *"), "V@ult-Rotated-2026!");
    await user.type(within(dialog).getByLabelText("تکرار رمز عبور جدید *"), "V@ult-Rotated-2026!");

    const checklist = within(dialog).getByTestId("password-policy-checklist");
    const metRows = checklist.querySelectorAll('[data-rule-met="true"]');
    expect(metRows.length).toBe(5);

    // 1. Server returns 422 INVALID_CURRENT_PASSWORD without leaking password
    await user.click(within(dialog).getByRole("button", { name: "ثبت رمز عبور جدید" }));
    const errAlert = await within(dialog).findByRole("alert");
    expect(errAlert).toHaveTextContent("رمز عبور فعلی نادرست است.");
    expect(errAlert.textContent).not.toContain("Wrong-Old-2026!");

    // 2. Retry succeeds -> closes modal and refreshes token in sessionStorage
    await user.click(within(dialog).getByRole("button", { name: "ثبت رمز عبور جدید" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(rotatedToken);

    // 3. Logout 503 fail-closed alert keeps user informed without silently swallowing error
    await user.click(screen.getByRole("button", { name: "خروج" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("سرویس ثبت ممیزی در دسترس نیست");
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBe(rotatedToken);

    // 4. Subsequent logout 204 clears storage and returns to LoginPage
    await user.click(screen.getByRole("button", { name: "خروج" }));
    expect(
      await screen.findByRole("heading", { name: "ورود به سامانه بایگانی اسناد سازمانی" }),
    ).toBeInTheDocument();
    expect(logoutMock).toHaveBeenCalledTimes(2);
    expect(window.sessionStorage.getItem(ARCHIVE_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it("SuperAdminUsersTab (Q2 = A): keeps create-user-modal at 0 password inputs, 1 orange CTA, and delivers per-row + post-create step-2 AdminSetPasswordModal", async () => {
    const user = userEvent.setup();
    const onUnauthorized = vi.fn();
    const adminSetMock = vi
      .fn()
      .mockResolvedValueOnce({
        user_id: NEW_USER.id,
        must_change_password: true,
        password_updated_at: "2026-12-13T12:00:00Z",
        sessions_revoked_count: 0,
        lockout_cleared: false,
      } satisfies AdminSetPasswordResponse)
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 503,
          code: "AUDIT_UNAVAILABLE",
          message: "Audit unavailable",
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: "UNAUTHORIZED",
          message: "Expired",
        }),
      );

    const client = makeClient({
      adminSetUserPassword: adminSetMock,
    });

    const { container } = render(
      <SuperAdminUsersTab
        client={client}
        groups={[]}
        onRefreshParent={vi.fn().mockResolvedValue(undefined)}
        onUnauthorized={onUnauthorized}
      />,
    );

    expect(await screen.findByText("آلیس رضایی")).toBeInTheDocument();

    // Strictly 1 orange CTA in Tab 1 (per-row password trigger is secondary non-orange)
    expect(container.querySelectorAll(".vault-cta-orange")).toHaveLength(1);
    const rowPwBtn = screen.getByRole("button", {
      name: `تنظیم / بازنشانی رمز عبور ${REGULAR_USER.display_name}`,
    });
    expect(rowPwBtn).not.toHaveClass("vault-cta-orange");

    // Create user modal has 0 password inputs
    await user.click(screen.getByRole("button", { name: "+ ایجاد کاربر جدید" }));
    const createDialog = screen.getByRole("dialog", { name: "ایجاد کاربر جدید سامانه" });
    expect(createDialog.querySelectorAll('input[type="password"]')).toHaveLength(0);

    await user.type(within(createDialog).getByLabelText("شناسه بیرونی (OIDC sub) *"), "oidc-new-user");
    await user.type(within(createDialog).getByLabelText("نام کاربری *"), "m_ahmadi");
    await user.type(within(createDialog).getByLabelText("نام نمایشی *"), "مریم احمدی");
    await user.click(within(createDialog).getByRole("button", { name: "ثبت کاربر جدید" }));

    // Non-blocking inline step-2 button appears without auto-blocking the table
    const step2Banner = await screen.findByTestId("post-create-password-step");
    const step2Btn = within(step2Banner).getByRole("button", { name: "تنظیم رمز عبور اولیه" });
    expect(step2Btn).not.toHaveClass("vault-cta-orange");

    await user.click(step2Btn);
    const initModal = screen.getByRole("dialog", { name: "تنظیم / بازنشانی رمز عبور مریم احمدی" });
    const forceCheckbox = within(initModal).getByRole("checkbox", {
      name: "الزام به تغییر رمز در اولین ورود",
    });
    expect(forceCheckbox).toBeChecked();

    await user.type(within(initModal).getByLabelText("رمز عبور جدید *"), "V@ult-Initial-2026!");
    await user.type(within(initModal).getByLabelText("تکرار رمز عبور جدید *"), "V@ult-Initial-2026!");
    await user.click(within(initModal).getByRole("button", { name: "ثبت رمز عبور کاربر" }));

    await waitFor(() => {
      expect(adminSetMock).toHaveBeenCalledWith(NEW_USER.id, {
        password: "V@ult-Initial-2026!",
        must_change_password: true,
      });
    });

    // Per-row reset button handles 503 alert then 401 -> onUnauthorized
    const freshRowPwBtn = await screen.findByRole("button", {
      name: `تنظیم / بازنشانی رمز عبور ${REGULAR_USER.display_name}`,
    });
    await user.click(freshRowPwBtn);
    const resetModal = screen.getByRole("dialog", {
      name: `تنظیم / بازنشانی رمز عبور ${REGULAR_USER.display_name}`,
    });
    await user.type(within(resetModal).getByLabelText("رمز عبور جدید *"), "V@ult-Reset-2026!");
    await user.type(
      within(resetModal).getByLabelText("تکرار رمز عبور جدید *"),
      "V@ult-Reset-2026!",
    );

    await user.click(within(resetModal).getByRole("button", { name: "ثبت رمز عبور کاربر" }));
    expect(await within(resetModal).findByRole("alert")).toHaveTextContent(
      "سرویس ثبت ممیزی در دسترس نیست",
    );

    await user.click(within(resetModal).getByRole("button", { name: "ثبت رمز عبور کاربر" }));
    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });

  it("ArchiveApiClient implements all 5 Slice 8 methods, parses Retry-After, and preserves locked 401 Persian substring", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const api = new ArchiveApiClient({
      baseUrl: "/api/v1",
      getToken: () => "avs_live_token_1234567890abcdef",
    });

    // 1. login (skips Authorization header)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "avs_new_1234567890abcdef",
          token_type: "bearer",
          expires_at: "2026-12-14T12:00:00Z",
          must_change_password: false,
          me: REGULAR_ME,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const loginRes = await api.login({
      username: "alice_vault",
      password: "V@ult-Pass-2026!",
      remember_me: true,
    });
    expect(loginRes.access_token).toBe("avs_new_1234567890abcdef");
    const loginHeaders = fetchSpy.mock.calls[0]?.[1]?.headers as Headers;
    expect(loginHeaders.get("Authorization")).toBeNull();

    // 2. getAuthStatus
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          auth_method: "local_session",
          must_change_password: true,
          session_expires_at: "2026-12-14T12:00:00Z",
          me: REGULAR_ME,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const statusRes = await api.getAuthStatus();
    expect(statusRes.must_change_password).toBe(true);

    // 3. logout (204)
    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.logout()).resolves.toBeUndefined();

    // 4. changePassword
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "avs_fresh_1234567890abcdef",
          token_type: "bearer",
          expires_at: "2026-12-15T12:00:00Z",
          must_change_password: false,
          sessions_revoked_count: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const chgRes = await api.changePassword({
      current_password: "V@ult-Old-2026!",
      new_password: "V@ult-New-2026!",
    });
    expect(chgRes.sessions_revoked_count).toBe(1);

    // 5. adminSetUserPassword
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user_id: REGULAR_USER.id,
          must_change_password: true,
          password_updated_at: "2026-12-13T12:00:00Z",
          sessions_revoked_count: 2,
          lockout_cleared: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const adminRes = await api.adminSetUserPassword(REGULAR_USER.id, {
      password: "V@ult-Reset-2026!",
    });
    expect(adminRes.lockout_cleared).toBe(true);

    // 6. 429 Retry-After parsing & 401 locked substring
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: "TOO_MANY_REQUESTS", message: "Slow down", request_id: "req-1" }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "45" },
        },
      ),
    );
    try {
      await api.login({ username: "alice_vault", password: "V@ult-Pass-2026!" });
      expect.unreachable("Expected 429 error");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.retryAfterSeconds).toBe(45);
      expect(apiErr.persianMessage).toContain("45");
    }

    const err401 = new ApiClientError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Invalid token",
    });
    expect(err401.persianMessage).toContain("احراز هویت نامعتبر یا منقضی است");
  });
});
