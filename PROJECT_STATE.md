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
- **Current Phase:** Feature 001 Implementation — Phase 6 / US4 Complete (`T053`–`T057`: Deterministic Hierarchical Auto-Tagging & Automatic Re-Tagging on branch `001-core-archival-vault`); **STOPPED at Gate 3 Human Approval Checkpoint (End of Phase 6 / US4)** awaiting review and commit approval before Phase 7 (`T058`–`T066`: US5)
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

### Recent Changes

- Executed Feature 001 **Phase 6 ONLY (`T053`–`T057`: User Story 4 — Deterministic Hierarchical Auto-Tagging & Automatic Re-Tagging)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T053`–`T057` as `[X]` in `specs/001-core-archival-vault/tasks.md` (`T058`–`T073` untouched):
  - Implemented `SystemTagRepository` managing `system_tags` (1-to-1 per folder with Persian/Arabic normalized `label_normalized`), `folder_system_tags`, and `document_system_tags` via set-based SQL rebuild queries derived deterministically from `folder_closure` (`backend/app/infrastructure/db/repositories/system_tag_repo.py`) (`T054`)
  - Implemented `SystemTagService` (100% deterministic, zero-AI) and wired automatic ancestor-path tagging into `FolderService` (direct folder creation, approved folder creation requests using final `approved_name`, atomic rename label sync, and atomic subtree move descendant re-tagging emitting fail-closed `FOLDER_RETAG` inside the same ACID transaction) and `DocumentService` (upload ancestor tag attachment, plus Super Admin single-document move updating `documents.folder_id`, recalculating `document_system_tags`, and emitting `DOCUMENT_MOVE` + `FOLDER_RETAG` with consistent `scope_folder_id`) (`backend/app/application/system_tag_service.py`, `backend/app/application/folder_service.py`, `backend/app/application/document_service.py`) (`T055`)
  - Exposed live locked read-only `system_tags` across all folder and document responses, enforced zero manual tag mutation endpoints (`extra="forbid"` rejecting manual tag fields), and implemented Super Admin `PATCH /api/v1/admin/documents/{document_id}/move` (`DocumentMoveRequest` → `DocumentResponse`, `403` for non-Super-Admin, `404` for unknown document/folder, `503 AUDIT_UNAVAILABLE`) (`backend/app/api/v1/schemas_documents.py`, `backend/app/api/v1/documents.py`) (`T056`)
  - Authored US4 unit/contract/live PostgreSQL 16 integration tests covering depth 4+ ancestor tagging, approved request name adjustment, Persian/Arabic normalization, read-only System Tag lock, atomic rename & subtree move re-tagging with fail-closed rollback atomicity, and Super Admin single-document move (`backend/tests/integration/test_us4_hierarchical_auto_tagging.py`) (`T053`)
  - Verified all Phase 6 + Phases 2–5 regression gates against live `postgres:16-alpine` (`T057`): `pytest` **`55 passed`** (`5` new US4 tests + `9` Phase 5 US3 + `6` Phase 4 US2 + `6` Phase 3 US1 + `29` Phase 2 regression tests; `0` failed, `0` skipped — confirming zero false regressions across US2/US3), `ruff check` clean, `mypy --strict` (`55` source files, `0` issues), and zero hardcoded secrets / trailing whitespace
- Synchronized `PROJECT_STATE.md` (English / Persian) for Phase 6 / US4 Human Approval Checkpoint

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(In progress — Phases 1–5 committed [`90f3b55`, `7fe05e0`, `189abcf`, `b80a5f5`, `9896d1f`, `70054b0`]; Phase 6 / US4 `T053`–`T057` implemented and verified with 55 passing tests on live PostgreSQL 16; awaiting Gate 3 human approval before Phase 7 `T058`–`T066` US5)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 6 / US4 (`T053`–`T057`) files and commit on branch `001-core-archival-vault`.
2. After explicit human approval and commit, begin **Phase 7 (`T058`–`T066`: User Story 5 — RTL/Jalali Tabular User Panel & Core Metadata/Tag Search)** via `/speckit-implement`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — تکمیل فاز ۶ / US4 (`T053`–`T057`: برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار روی شاخه `001-core-archival-vault`)؛ **توقف در نقطه تأیید انسانی گیت ۳ (پایان فاز ۶ / US4)** در انتظار بازبینی و تأیید Commit پیش از فاز ۷ (`T058`–`T066`: US5)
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

### تغییرات اخیر

- اجرای **صرفاً فاز ۶ (`T053`–`T057`: داستان کاربری ۴ — برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار)** از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T053`–`T057` در `specs/001-core-archival-vault/tasks.md` (`T058`–`T073` دست‌نخورده باقی ماندند):
  - پیاده‌سازی مخزن `SystemTagRepository` برای مدیریت جداول `system_tags` (یک‌به‌یک با هر پوشه همراه با `label_normalized` نرمال‌سازی‌شده فارسی/عربی `ي/ی` و `ك/ک`)، `folder_system_tags` و `document_system_tags` از طریق کوئری‌های مجموعه‌محور مبتنی بر `folder_closure` (`backend/app/infrastructure/db/repositories/system_tag_repo.py`) (`T054`)
  - پیاده‌سازی سرویس قطعی و بدون هوش مصنوعی `SystemTagService` و اتصال کامل به `FolderService` (ایجاد مستقیم پوشه، تأیید درخواست ایجاد پوشه با نام نهایی `approved_name`، همگام‌سازی اتمی برچسب در تغییر نام، و بازمحاسبه اتمی برچسب تمام زیرپوشه‌ها و اسناد زیردرخت در جابه‌جایی پوشه همراه با ثبت Fail-Closed رویداد `FOLDER_RETAG` در همان تراکنش ACID) و `DocumentService` (اتصال خودکار برچسب‌های نیاکان در بارگذاری سند، و جابه‌جایی تک‌سند Super Admin با به‌روزرسانی اتمی `documents.folder_id` و `document_system_tags` و ثبت `DOCUMENT_MOVE` + `FOLDER_RETAG` با `scope_folder_id` یکسان) (`backend/app/application/system_tag_service.py`، `backend/app/application/folder_service.py` و `backend/app/application/document_service.py`) (`T055`)
  - ارائه آرایه قفل‌شده و فقط-خواندنی `system_tags` در تمامی پاسخ‌های پوشه و سند، تضمین نبود هیچ مسیر تغییر دستی برچسب (`extra="forbid"` برای رد فیلدهای دستی برچسب) و پیاده‌سازی مسیر اختصاصی Super Admin `PATCH /api/v1/admin/documents/{document_id}/move` (`DocumentMoveRequest` ← `DocumentResponse`، `403` برای غیر Super Admin همراه با `AUTHZ_DENIED`، `404` برای سند یا پوشه ناموجود و `503 AUDIT_UNAVAILABLE`) (`backend/app/api/v1/schemas_documents.py` و `backend/app/api/v1/documents.py`) (`T056`)
  - نگارش تست‌های واحد، قرارداد OpenAPI و یکپارچگی زنده PostgreSQL 16 شامل برچسب‌گذاری قطعی تا عمق ۴+، درخواست پوشه تأییدشده با اصلاح نام، نرمال‌سازی فارسی/عربی، قفل فقط-خواندنی برچسب‌ها، بازمحاسبه اتمی تغییر نام و جابه‌جایی زیردرخت همراه با اثبات Rollback اتمی در شکست ممیزی، و جابه‌جایی تک‌سند Super Admin (`backend/tests/integration/test_us4_hierarchical_auto_tagging.py`) (`T053`)
  - راستی‌آزمایی کامل گیت‌های فاز ۶ و کل رگرسیون فازهای ۲ تا ۵ روی `postgres:16-alpine` زنده (`T057`): گذر **`55 passed`** در `pytest` (`5` تست جدید US4 + `9` تست فاز ۵ US3 + `6` تست فاز ۴ US2 + `6` تست فاز ۳ US1 + `29` تست رگرسیون فاز ۲؛ `0` شکست، `0` پرش — با تأیید صفر رگرسیون کاذب روی US2/US3)، گذر کامل `ruff check`، گذر کامل `mypy --strict` (`55` فایل، `0` خطا)، و صفر راز Hardcoded یا فاصله انتهایی
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) برای نقطه تأیید انسانی پایان فاز ۶ / US4

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(در حال اجرا — فازهای ۱ تا ۵ ثبت شدند [`90f3b55`، `7fe05e0`، `189abcf`، `b80a5f5`، `9896d1f`، `70054b0`]؛ فاز ۶ / US4 `T053`–`T057` پیاده‌سازی و با ۵۵ تست سبز روی PostgreSQL 16 واقعی راستی‌آزمایی شد و در انتظار تأیید انسانی گیت ۳ پیش از فاز ۷ `T058`–`T066` US5 است)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز ۶ / US4 (`T053`–`T057`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. پس از تأیید صریح انسانی و Commit، آغاز **فاز ۷ (`T058`–`T066`: داستان کاربری ۵ — پنل جدولی فارسی/جلالی و جست‌وجوی هسته روی تگ‌ها و فراداده‌ها)** از طریق `/speckit-implement`.
