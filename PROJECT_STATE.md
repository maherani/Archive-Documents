# Archive-Documents — Project State / وضعیت پروژه سامانه آرشیو اسناد

> **Bilingual State Log** — Maintained in accordance with Constitution Principle VII (updated with every commit to reflect actual project status, completed work, changes made, known issues, and next steps).
>
> **گزارش دوزبانه وضعیت پروژه** — مطابق اصل هفتم قانون اساسی، با هر Commit به‌روزرسانی می‌شود تا وضعیت واقعی پروژه، موارد تکمیل‌شده، تغییرات انجام‌شده، مشکلات شناخته‌شده و مراحل بعدی را منعکس کند.

---

## English

### Overview

- **Project:** Archive-Documents (Standalone Enterprise Document Archiving System)
- **Methodology:** Strict Spec-Driven Development (SDD) via GitHub Spec Kit
- **Architecture Principle:** Standalone Archive Box — completely independent custom core, logically isolated and independently operated data/runtime, contract-only external & AI integration, 100% tech-agnostic governance
- **Current Phase:** Feature 001 Implementation — Phase 7 / US5 Complete (`T058`–`T066`: RTL/Jalali Tabular User Panel & Core Metadata/Tag Search on branch `001-core-archival-vault`); **STOPPED at Gate 3 Human Approval Checkpoint (End of Phase 7 / US5)** awaiting review and commit approval before Phase 8 (`T067`–`T073`: US6)
- **Last Updated:** 2026-12-02

### Completed

- Configured persistent WSL DNS and verified GitHub connectivity
- Created WSL project directory and Python `.venv`
- Installed `uv` and `specify-cli`
- Initialized `.specify/` and `.agents/` workspace structure for Antigravity
- Authored and ratified the bilingual (English / Persian), 100% tech-agnostic Project Constitution (`v1.1.0`) in `.specify/memory/constitution.md` covering all 7 core principles, quality gates, and governance rules
- Removed stray untracked files (`Write-Host`, `where.exe`) from the repository root
- Aligned `.specify/templates/tasks-template.md` with Constitution `v1.1.0` (mandatory scope & regression tests, explicit project-owner human approval checkpoints per increment/phase, Security & Audit Verification checks, and per-commit documentation/`PROJECT_STATE.md` sync)
- Committed Phase 0 baseline (`00c5216`)
- Finalized, clarified (6/6 domain clarifications), validated (`16/16` checklist), and committed Feature 001 specification on branch `001-core-archival-vault` (`a62a154`)
- Finalized and committed Feature 001 technical plan, research rationale, PostgreSQL 16 data model, OpenAPI 3.1.0 contract, and quickstart guide (`9731a57`)
- Generated Feature 001 task breakdown (`tasks.md`), resolved all 6 `/speckit.analyze` findings (`F1`–`F6`; `CRITICAL = 0`, `HIGH = 0`), and committed (`9444dd1`)
- Completed and committed Feature 001 Phase 1 (`T001`–`T008`: Setup & Isolated Runtime Skeleton, Docker Compose network segmentation, non-root images, Nginx proxy, backend/frontend scaffolds) (`90f3b55`)
- Completed and committed Feature 001 Phase 2A (`T009`–`T015`: PostgreSQL 16 role separation, fail-closed runtime config, async SQLAlchemy 2.0 & Alembic env, 13 ORM models / 107 fields, initial migration + immutability triggers, domain models & Persian/Arabic normalization) (`7fe05e0`)
- Completed and committed Feature 001 Phase 2B (`T016`–`T029`: Jalali validation, storage/identity ports, sensitive-data log redaction, `LocalIsolatedStorageBackend`, `OidcJwtTokenVerifier`/`DevLocalJwtIssuer`, fail-closed `AuditService`, `AuthorizationService`, idempotent audited Super Admin bootstrap CLI, FastAPI wiring, and 29 live PostgreSQL 16 tests) (`189abcf`)
- Completed and committed Feature 001 Phase 3 / US1 (`T030`–`T037`: Users, Groups, Group Admin auto-membership & removal guard, strict per-group `404` anti-leakage boundary, `/health`, `/me`, `/admin/users*`, `/admin/groups*`, `/group-admin/groups/{id}/members`, and 35 passing live PostgreSQL 16 tests) (`b80a5f5`)
- Completed and committed Feature 001 Phase 4 / US2 (`T038`–`T044`: Folder hierarchy & materialized `folder_closure` subtree moves, Group Admin folder creation request workflow with Super Admin approval/rename & rejection, inherited `READ`/`WRITE` group-to-folder permissions, and 41 passing live PostgreSQL 16 tests) (`9896d1f`)
- Completed and committed Feature 001 Phase 5 / US3 (`T045`–`T052`: Atomic multipart upload with `libmagic`/OOXML/ODF inspection, 50 MB runtime ceiling, informational `classification_level`, uploader/Super Admin metadata edit, row-locked `expected_version` optimistic concurrency versioning, pre-flight SHA-256 verified downloads, and 50 passing live PostgreSQL 16 tests) (`70054b0`)
- Completed and committed Feature 001 Phase 6 / US4 (`T053`–`T057`: Deterministic zero-AI ancestor-path System Tagging, locked read-only tags, atomic rename & subtree move descendant re-tagging, Super Admin `PATCH /api/v1/admin/documents/{document_id}/move`, and 55 passing live PostgreSQL 16 tests) (`eb32f30`)

### Recent Changes

- Executed Feature 001 **Phase 7 ONLY (`T058`–`T066`: User Story 5 — RTL/Jalali Tabular User Panel & Core Metadata/Tag Search)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T058`–`T066` as `[X]` in `specs/001-core-archival-vault/tasks.md` (`T067`–`T073` untouched):
  - Implemented backend authorized document search (`GET /api/v1/documents`) joining `folder_closure` → `group_folder_permissions` → `group_memberships` BEFORE `COUNT(*)` and pagination (zero item/total-count leakage), supporting multi-tag logical `AND` (`HAVING COUNT(DISTINCT st.label_normalized) = :tag_count`), Persian/Arabic normalized filters across all 5 upload metadata fields, Jalali/ISO inclusive date ranges with strict leap-year & inverted-range `422` validation, deterministic ordering (`created_at DESC, id ASC`), fail-closed `DOCUMENT_LIST_SEARCH` auditing, and hardened `get_by_id_for_update` with `populate_existing=True` (`backend/app/infrastructure/db/repositories/document_repo.py`, `backend/app/application/document_service.py`, `backend/app/api/v1/schemas_documents.py`, `backend/app/api/v1/documents.py`) (`T059`)
  - Authored backend US5 search contract & live PostgreSQL 16 integration tests (`backend/tests/integration/test_us5_search_and_filtering.py`) (`T058`)
  - Built frontend Persian/Arabic normalizer, offline `jalaali-js` Solar Hijri utilities with strict leap-year & range validation, native RTL Tailwind styles, and typed `/api/v1` HTTP client with zero hardcoded secrets (`frontend/src/utils/persian.ts`, `frontend/src/utils/jalali.ts`, `frontend/src/index.css`, `frontend/src/api/client.ts`, `frontend/src/types/jalaali-js.d.ts`) (`T060`)
  - Built reusable RTL UI components (`ClassificationBadge.tsx`, `SystemTagChips.tsx`, `JalaliDateRangePicker.tsx`, `DocumentModals.tsx` including `409 VERSION_CONFLICT` UX & immutable version drawer, `TabularDataGrid.tsx` in `frontend/src/components/`) (`T061`)
  - Implemented role-scoped RTL/Jalali pages and app shell (`VaultPanelPage.tsx`, `GroupAdminPage.tsx`, `SuperAdminPage.tsx`, `App.tsx`, `main.tsx`) (`T062`–`T064`)
  - Authored frontend Vitest + React Testing Library automated tests (`frontend/src/__tests__/persian_jalali.test.ts`, `frontend/src/__tests__/vault_panel.test.tsx`) (`T065`)
  - Verified all Phase 7 backend & frontend gates (`T066`): backend live `postgres:16-alpine` `pytest` **`57 passed`** (`2` new US5 tests + `55` Phases 2–6 regression tests; `0` failed, `0` skipped), `ruff check` clean, `mypy --strict` (`55` source files, `0` issues); frontend `npx tsc --noEmit` (`0` errors), `vitest --run` **`11 passed`** (`2` test files, `0` failed), production `vite build` clean (`2.10s`), and zero hardcoded secrets / trailing whitespace
- Synchronized `PROJECT_STATE.md` (English / Persian) for Phase 7 / US5 Human Approval Checkpoint

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(In progress — Phases 1–6 committed [`90f3b55`, `7fe05e0`, `189abcf`, `b80a5f5`, `9896d1f`, `70054b0`, `eb32f30`]; Phase 7 / US5 `T058`–`T066` implemented and verified with 57 backend live PostgreSQL 16 tests + 11 frontend Vitest/RTL tests + production Vite build; awaiting Gate 3 human approval before Phase 8 `T067`–`T073` US6)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 7 / US5 (`T058`–`T066`) files and commit on branch `001-core-archival-vault`.
2. After explicit human approval and commit, begin **Phase 8 (`T067`–`T073`: User Story 6 — Complete Audit Log Visibility, Security Redlines, Full Regression & Standalone E2E Verification)** via `/speckit-implement`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — تکمیل فاز ۷ / US5 (`T058`–`T066`: پنل جدولی فارسی/جلالی و جست‌وجوی هسته روی تگ‌ها و فراداده‌ها روی شاخه `001-core-archival-vault`)؛ **توقف در نقطه تأیید انسانی گیت ۳ (پایان فاز ۷ / US5)** در انتظار بازبینی و تأیید Commit پیش از فاز ۸ (`T067`–`T073`: US6)
- **آخرین به‌روزرسانی:** 2026-12-02

### موارد تکمیل‌شده

- پیکربندی پایدار DNS در محیط WSL و راستی‌آزمایی اتصال به GitHub
- ایجاد پوشه پروژه در WSL و محیط مجازی Python (`.venv`)
- نصب ابزارهای `uv` و `specify-cli`
- مقداردهی اولیه ساختار `.specify/` و `.agents/` برای Antigravity
- تدوین و تصویب قانون اساسی دوزبانه (انگلیسی / فارسی) و ۱۰۰٪ مستقل از تکنولوژی پروژه (`v1.1.0`) در `.specify/memory/constitution.md` شامل هر ۷ اصل بنیادین، گیت‌های کیفیت و قواعد حاکمیتی
- حذف فایل‌های اضافی و ردیابی‌نشده (`Write-Host` و `where.exe`) از ریشه مخزن
- هم‌راستاسازی `.specify/templates/tasks-template.md` با قانون اساسی `v1.1.0` (تست‌های اجباری متناسب با دامنه و رگرسیون، نقاط کنترل تأیید صریح مالک پروژه/انسان در پایان هر گام و فاز، راستی‌آزمایی امنیت و ممیزی، و همگام‌سازی مستندات و `PROJECT_STATE.md` پیش از هر Commit)
- ثبت Commit پایه فاز ۰ (`00c5216`)
- نهایی‌سازی، شفاف‌سازی (۶ از ۶ ابهام دامنه‌ای)، راستی‌آزمایی چک‌لیست (`16/16`) و ثبت Commit مشخصات قابلیت ۰۰۱ روی شاخه `001-core-archival-vault` (`a62a154`)
- نهایی‌سازی و ثبت Commit طرح فنی، توجیه پژوهش، مدل داده PostgreSQL 16، قرارداد OpenAPI 3.1.0 و راهنمای راه‌اندازی قابلیت ۰۰۱ (`9731a57`)
- تولید فهرست وظایف قابلیت ۰۰۱ (`tasks.md`)، رفع کامل هر ۶ یافته `/speckit.analyze` (`F1`–`F6` با وضعیت `CRITICAL = 0` و `HIGH = 0`) و ثبت Commit (`9444dd1`)
- تکمیل و ثبت Commit فاز ۱ قابلیت ۰۰۱ (`T001`–`T008`: راه‌اندازی و اسکلت ایزوله زمان اجرا، تفکیک شبکه‌های Docker Compose، کانتینرهای غیرریشه، Nginx و اسکلت بک‌اند/فرانت‌اند) (`90f3b55`)
- تکمیل و ثبت Commit فاز 2A قابلیت ۰۰۱ (`T009`–`T015`: جداسازی نقش‌های PostgreSQL 16، تنظیمات Fail-Closed زمان اجرا، SQLAlchemy 2.0 ناهمگام و Alembic، ۱۳ مدل ORM / ۱۰۷ فیلد، مهاجرت اولیه همراه با تریگرهای تغییرناپذیری، مدل‌های دامنه و نرمال‌سازی فارسی/عربی) (`7fe05e0`)
- تکمیل و ثبت Commit فاز 2B قابلیت ۰۰۱ (`T016`–`T029`: اعتبارسنجی جلالی، رابط‌های ذخیره‌سازی/هویت، پالایش لاگ، `LocalIsolatedStorageBackend`، `OidcJwtTokenVerifier`/`DevLocalJwtIssuer`، `AuditService` با رفتار Fail-Closed، `AuthorizationService`، بوت‌استرپ تکرارپذیر و ممیزی‌شده Super Admin، سیم‌کشی FastAPI و ۲۹ تست زنده PostgreSQL 16) (`189abcf`)
- تکمیل و ثبت Commit فاز ۳ / US1 قابلیت ۰۰۱ (`T030`–`T037`: مدیریت کاربران، گروه‌ها، عضویت خودکار و گارد حذف Group Admin، محدودسازی دقیق `404` ضدنشت، مسیرهای `/health`، `/me`، `/admin/users*`، `/admin/groups*`، `/group-admin/groups/{id}/members` و ۳۵ تست سبز روی PostgreSQL 16) (`b80a5f5`)
- تکمیل و ثبت Commit فاز ۴ / US2 قابلیت ۰۰۱ (`T038`–`T044`: سلسله‌مراتب پوشه‌ها و جدول بستار `folder_closure`، فرآیند درخواست ایجاد پوشه Group Admin با تأیید/اصلاح نام و رد Super Admin، مجوزهای ارثی `READ`/`WRITE` گروه به پوشه و ۴۱ تست سبز روی PostgreSQL 16) (`9896d1f`)
- تکمیل و ثبت Commit فاز ۵ / US3 قابلیت ۰۰۱ (`T045`–`T052`: بارگذاری اتمی فایل با بازرسی واقعی `libmagic`/OOXML/ODF، سقف ۵۰ مگابایت زمان اجرا، `classification_level` صرفاً اطلاع‌رسانی، ویرایش فراداده برای بارگذار اصلی و Super Admin، نسخه‌بندی هم‌زمان با قفل سطری و `expected_version`، دانلود با راستی‌آزمایی پیش‌ازارسال SHA-256 و ۵۰ تست سبز روی PostgreSQL 16) (`70054b0`)
- تکمیل و ثبت Commit فاز ۶ / US4 قابلیت ۰۰۱ (`T053`–`T057`: برچسب‌گذاری قطعی و بدون هوش مصنوعی نیاکان، قفل فقط-خواندنی برچسب‌ها، بازمحاسبه اتمی تغییر نام و جابه‌جایی زیردرخت، جابه‌جایی تک‌سند Super Admin `PATCH /api/v1/admin/documents/{document_id}/move` و ۵۵ تست سبز روی PostgreSQL 16) (`eb32f30`)

### تغییرات اخیر

- اجرای **صرفاً فاز ۷ (`T058`–`T066`: داستان کاربری ۵ — پنل جدولی فارسی/جلالی و جست‌وجوی هسته روی تگ‌ها و فراداده‌ها)** از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T058`–`T066` در `specs/001-core-archival-vault/tasks.md` (`T067`–`T073` دست‌نخورده باقی ماندند):
  - پیاده‌سازی جست‌وجو و فهرست‌برداری مجاز اسناد در بک‌اند (`GET /api/v1/documents`) با اتصال `folder_closure` ← `group_folder_permissions` ← `group_memberships` پیش از `COUNT(*)` و صفحه‌بندی (صفر نشت سند یا شمارش کل)، پشتیبانی از ترکیب منطقی `AND` چندبرچسبی (`HAVING COUNT(DISTINCT st.label_normalized) = :tag_count`)، فیلترهای نرمال‌سازی‌شده فارسی/عربی روی هر ۵ فیلد فراداده، بازه تاریخ جلالی/میلادی با رد قطعی `422` برای سال غیرکبیسه و بازه معکوس، مرتب‌سازی قطعی (`created_at DESC, id ASC`)، ممیزی Fail-Closed (`DOCUMENT_LIST_SEARCH`) و مقاوم‌سازی `get_by_id_for_update` با `populate_existing=True` (`backend/app/infrastructure/db/repositories/document_repo.py`، `backend/app/application/document_service.py`، `backend/app/api/v1/schemas_documents.py` و `backend/app/api/v1/documents.py`) (`T059`)
  - نگارش تست‌های قرارداد و یکپارچگی زنده PostgreSQL 16 برای جست‌وجوی US5 (`backend/tests/integration/test_us5_search_and_filtering.py`) (`T058`)
  - پیاده‌سازی ابزارهای نرمال‌سازی فارسی/عربی، تقویم آفلاین جلالی (`jalaali-js`) با اعتبارسنجی کبیسه و بازه تاریخ، استایل‌های RTL بومی Tailwind و کلاینت نوع‌بندی‌شده `/api/v1` بدون هیچ کلید یا توکن Hardcoded (`frontend/src/utils/persian.ts`، `frontend/src/utils/jalali.ts`، `frontend/src/index.css`، `frontend/src/api/client.ts` و `frontend/src/types/jalaali-js.d.ts`) (`T060`)
  - ساخت کامپوننت‌های قابل استفاده مجدد RTL (`ClassificationBadge.tsx`، `SystemTagChips.tsx`، `JalaliDateRangePicker.tsx`، `DocumentModals.tsx` شامل مدیریت خطای `409 VERSION_CONFLICT` و کشوی تاریخچه نسخه‌ها، و `TabularDataGrid.tsx` در `frontend/src/components/`) (`T061`)
  - پیاده‌سازی صفحات نقش‌محور فارسی/جلالی و پوسته اصلی برنامه (`VaultPanelPage.tsx`، `GroupAdminPage.tsx`، `SuperAdminPage.tsx`، `App.tsx` و `main.tsx`) (`T062`–`T064`)
  - نگارش تست‌های خودکار فرانت‌اند با Vitest و React Testing Library (`frontend/src/__tests__/persian_jalali.test.ts` و `frontend/src/__tests__/vault_panel.test.tsx`) (`T065`)
  - راستی‌آزمایی کامل گیت‌های بک‌اند و فرانت‌اند فاز ۷ (`T066`): بک‌اند روی `postgres:16-alpine` زنده `pytest` **`57 passed`** (`2` تست جدید US5 + `55` تست رگرسیون فازهای ۲ تا ۶؛ `0` شکست، `0` پرش)، `ruff check` سبز، `mypy --strict` (`55` فایل، `0` خطا)؛ فرانت‌اند `npx tsc --noEmit` (`0` خطا)، `vitest --run` **`11 passed`** (`2` فایل تست، `0` شکست)، ساخت تولیدی `vite build` سبز (`2.10s`)، و صفر راز Hardcoded یا فاصله انتهایی
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) برای نقطه تأیید انسانی پایان فاز ۷ / US5

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(در حال اجرا — فازهای ۱ تا ۶ ثبت شدند [`90f3b55`، `7fe05e0`، `189abcf`، `b80a5f5`، `9896d1f`، `70054b0`، `eb32f30`]؛ فاز ۷ / US5 `T058`–`T066` پیاده‌سازی و با ۵۷ تست بک‌اند روی PostgreSQL 16 + ۱۱ تست فرانت‌اند Vitest/RTL و ساخت تولیدی Vite راستی‌آزمایی شد و در انتظار تأیید انسانی گیت ۳ پیش از فاز ۸ `T067`–`T073` US6 است)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز ۷ / US5 (`T058`–`T066`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. پس از تأیید صریح انسانی و Commit، آغاز **فاز ۸ (`T067`–`T073`: داستان کاربری ۶ — دید ممیزی کامل، خطوط قرمز امنیتی، رگرسیون جامع و راستی‌آزمایی E2E مستقل)** از طریق `/speckit-implement`.
