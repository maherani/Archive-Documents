/**
 * Typed HTTP client for Archive-Documents `/api/v1` endpoints (T060).
 *
 * Security boundaries:
 * - Zero hardcoded secrets, credentials, or tokens.
 * - Attaches caller-provided Bearer JWT and `X-Access-Path: UI_API`.
 * - Maps canonical API error responses (`401`, `403`, `404`, `409 VERSION_CONFLICT`, `413`,
 *   `415`, `422`, `500 INTEGRITY_VERIFICATION_FAILED`, `503 AUDIT_UNAVAILABLE`) to typed errors.
 */

export type ClassificationLevel = "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED";
export type PermissionLevel = "READ" | "WRITE";
export type EffectivePermission = "READ" | "WRITE" | "ADMIN";
export type FolderRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export type CalendarKind = "gregorian" | "jalali";

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface UserResponse {
  id: string;
  external_subject: string;
  username: string;
  display_name: string;
  email: string | null;
  is_super_admin: boolean;
  is_active: boolean;
  created_at: string;
  groups?: MeGroupSummary[];
}

export interface UserUpdateInput {
  display_name?: string;
  email?: string | null;
  is_active?: boolean;
  is_super_admin?: boolean;
}

export interface MeGroupSummary {
  id: string;
  name: string;
  is_group_admin: boolean;
}

export interface MeResponse {
  user: UserResponse;
  groups: MeGroupSummary[];
  administered_group_ids: string[];
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_at: string;
  must_change_password: boolean;
  me: MeResponse;
}

export interface AuthStatusResponse {
  auth_method: "local_session" | "oidc_jwt";
  must_change_password: boolean;
  session_expires_at: string | null;
  me: MeResponse;
}

export interface ChangePasswordResponse {
  access_token: string;
  token_type: "bearer";
  expires_at: string;
  must_change_password: false;
  sessions_revoked_count: number;
}

export interface AdminSetPasswordResponse {
  user_id: string;
  must_change_password: boolean;
  password_updated_at: string;
  sessions_revoked_count: number;
  lockout_cleared: boolean;
}

export interface GroupResponse {
  id: string;
  name: string;
  group_admin_user_id: string | null;
  created_at: string;
}

export interface GroupMemberResponse {
  user_id: string;
  username: string;
  display_name: string;
  is_group_admin: boolean;
  assigned_at: string;
}

export interface FolderResponse {
  id: string;
  parent_id: string | null;
  name: string;
  system_tags: string[];
  effective_permission: EffectivePermission;
  created_at: string;
}

export interface FolderTreeNodeResponse extends FolderResponse {
  depth: number;
  child_count: number;
  path_segments: string[];
}

export interface FolderTreeResponse {
  items: FolderTreeNodeResponse[];
  total_items: number;
}

export interface FolderRequestResponse {
  id: string;
  group_id: string;
  requested_by: string;
  parent_folder_id: string;
  proposed_name: string;
  approved_name: string | null;
  status: FolderRequestStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_reason: string | null;
  created_folder_id: string | null;
  created_at: string;
}

export interface FolderPermissionResponse {
  id: string;
  group_id: string;
  folder_id: string;
  permission_level: PermissionLevel;
  granted_by: string;
  granted_at: string;
}

export interface DocumentResponse {
  id: string;
  folder_id: string;
  document_number: string;
  document_date: string;
  document_date_jalali: string;
  document_source: string;
  classification_level: ClassificationLevel;
  description: string | null;
  current_version_number: number;
  latest_version_id: string;
  system_tags: string[];
  uploaded_by: string;
  effective_permission: EffectivePermission;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersionResponse {
  id: string;
  document_id: string;
  version_number: number;
  original_filename: string;
  detected_content_type: string;
  size_bytes: number;
  sha256_digest: string;
  uploaded_by: string;
  created_at: string;
}

export type DocumentLifecycleWarning =
  | "FOLDER_PATH_CHANGED"
  | "FOLDER_HAS_NO_GROUP_PERMISSIONS";

export interface RecycleBinItemResponse {
  id: string;
  folder_id: string;
  folder_name: string;
  folder_path: string | null;
  document_number: string;
  document_source: string;
  classification_level: ClassificationLevel;
  document_date: string;
  document_date_jalali: string;
  current_version_number: number;
  version_count: number;
  deleted_at: string;
  deleted_by_user_id: string;
  deleted_by_display_name: string | null;
  deletion_reason: string;
}

export interface RestoreDocumentResult {
  document: DocumentResponse;
  warnings: DocumentLifecycleWarning[];
}

export interface PurgeDocumentResult {
  document_id: string;
  document_number: string;
  purged_version_count: number;
  blobs_removed: number;
  blobs_retained_shared: number;
  blobs_failed: number;
}

export interface AuditLogResponse {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_subject: string;
  actor_role_context: string;
  action_type: string;
  target_type: string | null;
  target_id: string | null;
  secondary_target_id: string | null;
  scope_folder_id: string | null;
  access_path: "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER";
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  reason_code: string;
  safe_details: Record<string, unknown>;
}

export interface DocumentSearchParams {
  q?: string;
  folder_id?: string;
  include_subfolders?: boolean;
  tags?: string[];
  document_number?: string;
  document_source?: string;
  classification_level?: ClassificationLevel | "";
  description?: string;
  document_date_from?: string;
  document_date_to?: string;
  date_calendar?: CalendarKind;
  page?: number;
  page_size?: number;
}

export interface DocumentUploadInput {
  folder_id: string;
  file: File;
  document_number: string;
  document_date: string;
  document_date_calendar: CalendarKind;
  document_source: string;
  classification_level: ClassificationLevel;
  description?: string;
}

export interface DocumentMetadataUpdateInput {
  document_number?: string;
  document_date?: string;
  document_date_calendar?: CalendarKind;
  document_source?: string;
  classification_level?: ClassificationLevel;
  description?: string | null;
}

export interface AuditLogSearchParams {
  actor_user_id?: string;
  action_type?: string;
  target_type?: string;
  access_path?: "UI_API" | "PROGRAMMATIC_API" | "BACKGROUND_WORKER" | "";
  outcome?: "SUCCESS" | "DENIED" | "FAILED" | "";
  date_from?: string;
  date_to?: string;
  date_calendar?: CalendarKind;
  page?: number;
  page_size?: number;
}

interface RawErrorPayload {
  code?: string;
  message?: string;
  request_id?: string;
  expected_version?: number;
  current_version?: number;
  existing_group_id?: string;
  existing_group_name?: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly expectedVersion: number | undefined;
  readonly currentVersion: number | undefined;
  readonly existingGroupId: string | undefined;
  readonly existingGroupName: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    expectedVersion?: number;
    currentVersion?: number;
    existingGroupId?: string;
    existingGroupName?: string;
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.expectedVersion = params.expectedVersion;
    this.currentVersion = params.currentVersion;
    this.existingGroupId = params.existingGroupId;
    this.existingGroupName = params.existingGroupName;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }

  get persianMessage(): string {
    if (this.status === 401) {
      return "احراز هویت نامعتبر یا منقضی است. لطفاً مجدداً وارد شوید.";
    }
    if (this.status === 403 && this.code === "PASSWORD_CHANGE_REQUIRED") {
      return "تغییر رمز عبور پیش از دسترسی به سامانه الزامی است.";
    }
    if (this.status === 403) {
      return "شما مجوز انجام این عملیات را ندارید.";
    }
    if (this.status === 404) {
      return "منبع درخواستی یافت نشد یا در محدوده دسترسی شما نیست.";
    }
    if (this.status === 409 && this.code === "VERSION_CONFLICT") {
      return (
        `تعارض نسخه (VERSION_CONFLICT): نسخه مورد انتظار ` +
        `${this.expectedVersion ?? "?"} با نسخه فعلی ${this.currentVersion ?? "?"} مطابقت ندارد. ` +
        `لطفاً اطلاعات سند را تازه‌سازی کنید.`
      );
    }
    if (this.status === 409 && this.code === "GROUP_ADMIN_ALREADY_ASSIGNED") {
      if (this.existingGroupName) {
        return `این کاربر هم‌اکنون مدیر گروه «${this.existingGroupName}» است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.`;
      }
      return "این کاربر هم‌اکنون مدیر یک گروه دیگر است؛ هر کاربر حداکثر می‌تواند مدیر یک گروه باشد.";
    }
    if (this.status === 409 && this.code === "GROUP_ADMIN_REMOVAL_BLOCKED") {
      return "امکان حذف مدیر فعلی گروه وجود ندارد. ابتدا مدیریت گروه را لغو یا به عضو دیگری واگذار کنید، سپس کاربر را از گروه حذف نمایید.";
    }
    if (this.status === 409 && this.code === "DOCUMENT_ALREADY_SOFT_DELETED") {
      return "این سند پیش‌تر به سطل بازیافت منتقل شده است.";
    }
    if (this.status === 409 && this.code === "DOCUMENT_NOT_SOFT_DELETED") {
      return "این عملیات فقط برای اسناد موجود در سطل بازیافت مجاز است.";
    }
    if (this.status === 409 && this.code === "ORIGINAL_FOLDER_UNAVAILABLE") {
      return "پوشه مبدأ این سند در دسترس نیست؛ بازیابی انجام نشد.";
    }
    if (this.status === 409 && this.code === "DUPLICATE_FOLDER_NAME") {
      return "تعارض داده: پوشه‌ای با این نام در همین مسیر والد از قبل وجود دارد.";
    }
    if (this.status === 409 && this.code === "FOLDER_CYCLE_CONFLICT") {
      return "تعارض داده: امکان انتقال پوشه به داخل خودش یا زیرپوشه‌های آن وجود ندارد.";
    }
    if (this.status === 409) {
      return `تعارض داده: ${this.message}`;
    }
    if (this.status === 413) {
      return "حجم فایل از سقف مجاز سامانه بیشتر است.";
    }
    if (this.status === 415) {
      return "قالب واقعی فایل در بازرسی محتوایی مجاز نیست.";
    }
    if (this.status === 422 && this.code === "INVALID_CURRENT_PASSWORD") {
      return "رمز عبور فعلی نادرست است.";
    }
    if (this.status === 422 && this.code === "PASSWORD_POLICY_VIOLATION") {
      return "رمز عبور جدید با سیاست‌های امنیتی سامانه مطابقت ندارد.";
    }
    if (this.status === 422) {
      return `خطای اعتبارسنجی ورودی: ${this.message}`;
    }
    if (this.status === 429 || this.code === "TOO_MANY_REQUESTS") {
      if (this.retryAfterSeconds && this.retryAfterSeconds > 0) {
        return `تعداد تلاش‌های ورود از حد مجاز فراتر رفته است. لطفاً پس از ${this.retryAfterSeconds} ثانیه دوباره تلاش کنید.`;
      }
      return "تعداد تلاش‌های ورود از حد مجاز فراتر رفته است. لطفاً دقایقی دیگر دوباره تلاش کنید.";
    }
    if (this.status === 500 && this.code === "INTEGRITY_VERIFICATION_FAILED") {
      return "خطای یکپارچگی فایل (SHA-256): تحویل فایل متوقف شد و در گزارش ممیزی ثبت گردید.";
    }
    if (this.status === 503 && this.code === "AUDIT_UNAVAILABLE") {
      return "سرویس ثبت ممیزی در دسترس نیست؛ عملیات به‌صورت امن (Fail-Closed) متوقف شد.";
    }
    return this.message || "خطای غیرمنتظره در ارتباط با سرور رخ داد.";
  }
}

export class ArchiveApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => string | null;

  constructor(options: { baseUrl?: string; getToken: () => string | null }) {
    this.baseUrl = (options.baseUrl ?? "/api/v1").replace(/\/+$/, "");
    this.getToken = options.getToken;
  }

  private buildHeaders(extra?: Record<string, string>, includeAuth = true): Headers {
    const headers = new Headers(extra);
    headers.set("X-Access-Path", "UI_API");
    if (includeAuth) {
      const token = this.getToken()?.trim();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }
    return headers;
  }

  private parseRetryAfterSeconds(response: Response): number | undefined {
    const raw = response.headers?.get("Retry-After");
    if (!raw) return undefined;
    const parsed = Number.parseInt(raw.trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit = {},
    options?: { skipAuth?: boolean },
  ): Promise<T> {
    const headers = this.buildHeaders(
      init.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : undefined,
      !options?.skipAuth,
    );

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      let payload: RawErrorPayload = {};
      try {
        payload = (await response.json()) as RawErrorPayload;
      } catch {
        payload = {};
      }
      throw new ApiClientError({
        status: response.status,
        code: payload.code ?? `HTTP_${response.status}`,
        message: payload.message ?? response.statusText,
        requestId: payload.request_id,
        expectedVersion: payload.expected_version,
        currentVersion: payload.current_version,
        existingGroupId: payload.existing_group_id,
        existingGroupName: payload.existing_group_name,
        retryAfterSeconds: this.parseRetryAfterSeconds(response),
      });
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  // Identity & Local Username/Password Authentication (Slice 8)
  getMe(): Promise<MeResponse> {
    return this.requestJson<MeResponse>("/me");
  }

  login(payload: {
    username: string;
    password: string;
    remember_me?: boolean;
  }): Promise<LoginResponse> {
    return this.requestJson<LoginResponse>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          username: payload.username,
          password: payload.password,
          remember_me: Boolean(payload.remember_me),
        }),
      },
      { skipAuth: true },
    );
  }

  getAuthStatus(): Promise<AuthStatusResponse> {
    return this.requestJson<AuthStatusResponse>("/auth/status");
  }

  logout(): Promise<void> {
    return this.requestJson<void>("/auth/logout", {
      method: "POST",
    });
  }

  changePassword(payload: {
    current_password: string;
    new_password: string;
  }): Promise<ChangePasswordResponse> {
    return this.requestJson<ChangePasswordResponse>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  adminSetUserPassword(
    userId: string,
    payload: { password: string; must_change_password?: boolean },
  ): Promise<AdminSetPasswordResponse> {
    return this.requestJson<AdminSetPasswordResponse>(`/admin/users/${userId}/password`, {
      method: "POST",
      body: JSON.stringify({
        password: payload.password,
        must_change_password: payload.must_change_password ?? true,
      }),
    });
  }

  // Folders
  listFolders(params?: {
    parent_id?: string;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<FolderResponse>> {
    const qs = new URLSearchParams();
    if (params?.parent_id) qs.set("parent_id", params.parent_id);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<FolderResponse>>(`/folders${suffix}`);
  }

  listUserFolderTree(params?: { writable_only?: boolean }): Promise<FolderTreeResponse> {
    const qs = new URLSearchParams();
    if (params?.writable_only) {
      qs.set("writable_only", "true");
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<FolderTreeResponse>(`/folders/tree${suffix}`);
  }

  listAdminFolderTree(): Promise<FolderTreeResponse> {
    return this.requestJson<FolderTreeResponse>("/admin/folders/tree");
  }

  listGroupAdminFolderTree(groupId: string): Promise<FolderTreeResponse> {
    return this.requestJson<FolderTreeResponse>(`/group-admin/groups/${groupId}/folders/tree`);
  }

  getFolder(folderId: string): Promise<FolderResponse> {
    return this.requestJson<FolderResponse>(`/folders/${folderId}`);
  }

  createFolderDirect(payload: {
    name: string;
    parent_id?: string | null;
  }): Promise<FolderResponse> {
    return this.requestJson<FolderResponse>("/admin/folders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateFolder(
    folderId: string,
    payload: { name?: string; parent_id?: string | null },
  ): Promise<FolderResponse> {
    return this.requestJson<FolderResponse>(`/admin/folders/${folderId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  // Folder Requests
  listFolderRequests(params?: {
    status?: FolderRequestStatus;
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<FolderRequestResponse>> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<FolderRequestResponse>>(`/folder-requests${suffix}`);
  }

  submitFolderRequest(payload: {
    group_id: string;
    parent_folder_id: string;
    proposed_name: string;
  }): Promise<FolderRequestResponse> {
    return this.requestJson<FolderRequestResponse>("/folder-requests", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  approveFolderRequest(
    requestId: string,
    payload?: { approved_name?: string | null; decision_reason?: string | null },
  ): Promise<FolderRequestResponse> {
    return this.requestJson<FolderRequestResponse>(`/admin/folder-requests/${requestId}/approve`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    });
  }

  rejectFolderRequest(
    requestId: string,
    payload: { decision_reason: string },
  ): Promise<FolderRequestResponse> {
    return this.requestJson<FolderRequestResponse>(`/admin/folder-requests/${requestId}/reject`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  // Folder Permissions
  listFolderPermissions(folderId: string): Promise<{ items: FolderPermissionResponse[] }> {
    return this.requestJson<{ items: FolderPermissionResponse[] }>(
      `/admin/folders/${folderId}/permissions`,
    );
  }

  setFolderPermission(
    folderId: string,
    groupId: string,
    permissionLevel: PermissionLevel,
  ): Promise<FolderPermissionResponse> {
    return this.requestJson<FolderPermissionResponse>(
      `/admin/folders/${folderId}/permissions/${groupId}`,
      {
        method: "PUT",
        body: JSON.stringify({ permission_level: permissionLevel }),
      },
    );
  }

  revokeFolderPermission(folderId: string, groupId: string): Promise<void> {
    return this.requestJson<void>(`/admin/folders/${folderId}/permissions/${groupId}`, {
      method: "DELETE",
    });
  }

  // Documents & Search
  searchDocuments(params: DocumentSearchParams = {}): Promise<PaginatedResponse<DocumentResponse>> {
    const qs = new URLSearchParams();
    if (params.q?.trim()) {
      qs.set("q", params.q.trim());
    }
    if (params.folder_id) qs.set("folder_id", params.folder_id);
    if (params.include_subfolders !== undefined) {
      qs.set("include_subfolders", String(params.include_subfolders));
    }
    if (params.tags) {
      for (const tag of params.tags) {
        if (tag.trim()) qs.append("tags", tag.trim());
      }
    }
    if (params.document_number?.trim()) {
      qs.set("document_number", params.document_number.trim());
    }
    if (params.document_source?.trim()) {
      qs.set("document_source", params.document_source.trim());
    }
    if (params.classification_level) {
      qs.set("classification_level", params.classification_level);
    }
    if (params.description?.trim()) {
      qs.set("description", params.description.trim());
    }
    if (params.document_date_from?.trim()) {
      qs.set("document_date_from", params.document_date_from.trim());
    }
    if (params.document_date_to?.trim()) {
      qs.set("document_date_to", params.document_date_to.trim());
    }
    if (params.date_calendar) {
      qs.set("date_calendar", params.date_calendar);
    }
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<DocumentResponse>>(`/documents${suffix}`);
  }

  getDocument(documentId: string): Promise<DocumentResponse> {
    return this.requestJson<DocumentResponse>(`/documents/${documentId}`);
  }

  uploadDocument(input: DocumentUploadInput): Promise<DocumentResponse> {
    const form = new FormData();
    form.append("file", input.file);
    form.append("document_number", input.document_number);
    form.append("document_date", input.document_date);
    form.append("document_date_calendar", input.document_date_calendar);
    form.append("document_source", input.document_source);
    form.append("classification_level", input.classification_level);
    if (input.description !== undefined && input.description.trim() !== "") {
      form.append("description", input.description.trim());
    }
    return this.requestJson<DocumentResponse>(`/folders/${input.folder_id}/documents`, {
      method: "POST",
      body: form,
    });
  }

  updateDocumentMetadata(
    documentId: string,
    payload: DocumentMetadataUpdateInput,
  ): Promise<DocumentResponse> {
    return this.requestJson<DocumentResponse>(`/documents/${documentId}/metadata`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  moveDocument(documentId: string, targetFolderId: string): Promise<DocumentResponse> {
    return this.requestJson<DocumentResponse>(`/admin/documents/${documentId}/move`, {
      method: "PATCH",
      body: JSON.stringify({ target_folder_id: targetFolderId }),
    });
  }

  listDocumentVersions(documentId: string): Promise<{ items: DocumentVersionResponse[] }> {
    return this.requestJson<{ items: DocumentVersionResponse[] }>(
      `/documents/${documentId}/versions`,
    );
  }

  uploadDocumentVersion(
    documentId: string,
    input: { file: File; expected_version: number },
  ): Promise<DocumentVersionResponse> {
    const form = new FormData();
    form.append("file", input.file);
    form.append("expected_version", String(input.expected_version));
    return this.requestJson<DocumentVersionResponse>(`/documents/${documentId}/versions`, {
      method: "POST",
      body: form,
    });
  }

  async downloadDocument(
    documentId: string,
    versionId?: string,
  ): Promise<{ blob: Blob; filename: string; sha256: string | null }> {
    const path = versionId
      ? `/documents/${documentId}/versions/${versionId}/download`
      : `/documents/${documentId}/download`;
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "GET",
      headers: this.buildHeaders(),
    });
    if (!response.ok) {
      let payload: RawErrorPayload = {};
      try {
        payload = (await response.json()) as RawErrorPayload;
      } catch {
        payload = {};
      }
      throw new ApiClientError({
        status: response.status,
        code: payload.code ?? `HTTP_${response.status}`,
        message: payload.message ?? response.statusText,
        requestId: payload.request_id,
      });
    }
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const asciiMatch = /filename="([^"]+)"/i.exec(disposition);
    const filename = utf8Match
      ? decodeURIComponent(utf8Match[1])
      : (asciiMatch?.[1] ?? `document-${documentId}`);
    return {
      blob,
      filename,
      sha256: response.headers.get("X-Content-SHA256"),
    };
  }

  // Super Admin Users & Groups
  listUsers(params?: {
    page?: number;
    page_size?: number;
    search?: string;
  }): Promise<PaginatedResponse<UserResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    if (params?.search?.trim()) qs.set("search", params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<UserResponse>>(`/admin/users${suffix}`);
  }

  createUser(payload: {
    external_subject: string;
    username: string;
    display_name: string;
    email?: string | null;
    is_super_admin?: boolean;
  }): Promise<UserResponse> {
    return this.requestJson<UserResponse>("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateUser(userId: string, payload: UserUpdateInput): Promise<UserResponse> {
    return this.requestJson<UserResponse>(`/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  listGroups(params?: {
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<GroupResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<GroupResponse>>(`/admin/groups${suffix}`);
  }

  createGroup(payload: {
    name: string;
    group_admin_user_id?: string | null;
  }): Promise<GroupResponse> {
    return this.requestJson<GroupResponse>("/admin/groups", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateGroup(groupId: string, payload: { name: string }): Promise<GroupResponse> {
    return this.requestJson<GroupResponse>(`/admin/groups/${groupId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  assignGroupAdmin(groupId: string, userId: string | null): Promise<GroupResponse> {
    return this.requestJson<GroupResponse>(`/admin/groups/${groupId}/admin`, {
      method: "PUT",
      body: JSON.stringify({ user_id: userId }),
    });
  }

  addGroupMember(groupId: string, userId: string): Promise<GroupMemberResponse> {
    return this.requestJson<GroupMemberResponse>(`/admin/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify({ user_id: userId }),
    });
  }

  removeGroupMember(groupId: string, userId: string): Promise<void> {
    return this.requestJson<void>(`/admin/groups/${groupId}/members/${userId}`, {
      method: "DELETE",
    });
  }

  listAdminGroupMembers(
    groupId: string,
    params?: { page?: number; page_size?: number },
  ): Promise<PaginatedResponse<GroupMemberResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<GroupMemberResponse>>(
      `/admin/groups/${groupId}/members${suffix}`,
    );
  }

  // Group Admin View-Only Scoped Endpoints
  listGroupAdminMembers(groupId: string): Promise<PaginatedResponse<GroupMemberResponse>> {
    return this.requestJson<PaginatedResponse<GroupMemberResponse>>(
      `/group-admin/groups/${groupId}/members`,
    );
  }

  listGroupAdminActivity(
    groupId: string,
    params?: { page?: number; page_size?: number },
  ): Promise<PaginatedResponse<AuditLogResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<AuditLogResponse>>(
      `/group-admin/groups/${groupId}/activity${suffix}`,
    );
  }

  listGroupAdminDocuments(
    groupId: string,
    params?: { page?: number; page_size?: number },
  ): Promise<PaginatedResponse<DocumentResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<DocumentResponse>>(
      `/group-admin/groups/${groupId}/documents${suffix}`,
    );
  }

  listAdminAuditLogs(
    params?: AuditLogSearchParams,
  ): Promise<PaginatedResponse<AuditLogResponse>> {
    const qs = new URLSearchParams();
    if (params?.actor_user_id?.trim()) qs.set("actor_user_id", params.actor_user_id.trim());
    if (params?.action_type?.trim()) qs.set("action_type", params.action_type.trim());
    if (params?.target_type?.trim()) qs.set("target_type", params.target_type.trim());
    if (params?.access_path) qs.set("access_path", params.access_path);
    if (params?.outcome) qs.set("outcome", params.outcome);
    if (params?.date_from?.trim()) qs.set("date_from", params.date_from.trim());
    if (params?.date_to?.trim()) qs.set("date_to", params.date_to.trim());
    if (params?.date_calendar) qs.set("date_calendar", params.date_calendar);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<AuditLogResponse>>(`/admin/audit-logs${suffix}`);
  }

  // Super Admin Two-Stage Document Lifecycle (Slice 7)
  softDeleteDocument(
    documentId: string,
    payload: { reason: string },
  ): Promise<RecycleBinItemResponse> {
    return this.requestJson<RecycleBinItemResponse>(
      `/admin/documents/${documentId}/soft-delete`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  }

  listRecycleBin(params?: {
    page?: number;
    page_size?: number;
  }): Promise<PaginatedResponse<RecycleBinItemResponse>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.page_size) qs.set("page_size", String(params.page_size));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.requestJson<PaginatedResponse<RecycleBinItemResponse>>(
      `/admin/documents/recycle-bin${suffix}`,
    );
  }

  restoreDocument(
    documentId: string,
    payload?: { note?: string | null },
  ): Promise<RestoreDocumentResult> {
    return this.requestJson<RestoreDocumentResult>(
      `/admin/documents/${documentId}/restore`,
      {
        method: "POST",
        body: JSON.stringify(payload ?? {}),
      },
    );
  }

  purgeDocument(
    documentId: string,
    payload: { reason: string; confirm_document_number: string },
  ): Promise<PurgeDocumentResult> {
    return this.requestJson<PurgeDocumentResult>(
      `/admin/documents/${documentId}/permanent-purge`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  }
}
