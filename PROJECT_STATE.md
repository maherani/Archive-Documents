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
- **Current Phase:** Feature 001 Implementation — Phase 5 / US3 Complete (`T045`–`T052`: Authorized File Upload, Secure Isolated Storage, Immutable Versioning & Integrity-Verified Download on branch `001-core-archival-vault`); **STOPPED at Gate 3 Human Approval Checkpoint (End of Phase 5 / US3)** awaiting review and commit approval before Phase 6 (`T053`–`T057`: US4)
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

### Recent Changes

- Executed Feature 001 **Phase 5 ONLY (`T045`–`T052`: User Story 3 — Authorized File Upload, Secure Isolated Storage, Immutable Versioning & Integrity-Verified Download)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T045`–`T052` as `[X]` in `specs/001-core-archival-vault/tasks.md` (`T053`–`T073` untouched):
  - Implemented `ContentInspector` using `python-magic` (`libmagic`) plus strict OOXML/ODF internal ZIP manifest inspection against runtime-configured `ALLOWED_CONTENT_TYPES`, blocking executables, scripts, HTML, SVG, arbitrary archives, empty payloads, and spoofed extensions (`backend/app/infrastructure/content_inspection.py`) (`T048`)
  - Implemented `DocumentRepository` enforcing `data-model.md` constraints across `documents` and append-only `document_versions`, including `SELECT ... FOR UPDATE` row locking for optimistic concurrency (`backend/app/infrastructure/db/repositories/document_repo.py`) (`T049`)
  - Implemented `DocumentService` orchestrating streaming `stage_and_hash` + `ContentInspector` + atomic `commit_staged` + ACID DB commit with guaranteed orphan blob cleanup on any DB/audit rollback, dual ISO/Jalali `document_date` parsing/formatting (including leap-year Esfand 30 checks), strictly informational `classification_level`, post-upload metadata editing restricted to the original uploader with active `WRITE` or Super Admin, row-locked optimistic concurrency version upload (`expected_version` → `409 VERSION_CONFLICT` with zero orphaned blobs and audited conflict), ordered version history, pre-flight SHA-256 verified latest/historical downloads (`500 INTEGRITY_VERIFICATION_FAILED` + high-priority `INTEGRITY_VERIFICATION_FAILURE` audit on bit-rot with zero corrupted bytes streamed), RFC 5987 safe `Content-Disposition`, and fail-closed Audit Log recording (`backend/app/application/document_service.py`) (`T050`)
  - Implemented OpenAPI-conformant Pydantic v2 schemas and FastAPI router for all 6 US3 paths / 7 operations (`POST /api/v1/folders/{folder_id}/documents`, `GET /api/v1/documents/{document_id}`, `PATCH /api/v1/documents/{document_id}/metadata`, `GET/POST /api/v1/documents/{document_id}/versions`, `GET /api/v1/documents/{document_id}/download`, `GET /api/v1/documents/{document_id}/versions/{version_id}/download`) with zero delete routes (`FR-023`) (`backend/app/api/v1/schemas_documents.py`, `backend/app/api/v1/documents.py`, wired in `backend/app/api/v1/router.py`) (`T051`)
  - Authored US3 unit, contract, and live PostgreSQL 16 integration tests honoring the `F2` regression-safety guard (`isinstance(system_tags, list)` only) (`backend/tests/unit/test_content_inspection.py`, `backend/tests/contract/test_us3_documents_contract.py`, `backend/tests/integration/test_us3_documents_versioning_integrity.py`) (`T045`–`T047`)
  - Verified all Phase 5 + Phases 2–4 regression gates against live `postgres:16-alpine` (`T052`): `pytest` **`50 passed`** (`9` new US3 unit/contract/integration tests + `6` Phase 4 US2 + `6` Phase 3 US1 + `29` Phase 2 regression tests; `0` failed, `0` skipped), `ruff check` clean, `mypy --strict` (`53` source files, `0` issues), `F2` guard PASS, and zero hardcoded secrets / trailing whitespace
- Synchronized `PROJECT_STATE.md` (English / Persian) for Phase 5 / US3 Human Approval Checkpoint

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(In progress — Phases 1–4 committed [`90f3b55`, `7fe05e0`, `189abcf`, `b80a5f5`, `9896d1f`]; Phase 5 / US3 `T045`–`T052` implemented and verified with 50 passing tests on live PostgreSQL 16; awaiting Gate 3 human approval before Phase 6 `T053`–`T057` US4)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 5 / US3 (`T045`–`T052`) files and commit on branch `001-core-archival-vault`.
2. After explicit human approval and commit, begin **Phase 6 (`T053`–`T057`: User Story 4 — Deterministic Hierarchical Auto-Tagging & Automatic Re-Tagging)** via `/speckit-implement`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — تکمیل فاز ۵ / US3 (`T045`–`T052`: بارگذاری مجاز فایل، ذخیره‌سازی ایزوله امن، نسخه‌بندی تغییرناپذیر و دانلود با راستی‌آزمایی یکپارچگی روی شاخه `001-core-archival-vault`)؛ **توقف در نقطه تأیید انسانی گیت ۳ (پایان فاز ۵ / US3)** در انتظار بازبینی و تأیید Commit پیش از فاز ۶ (`T053`–`T057`: US4)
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

### تغییرات اخیر

- اجرای **صرفاً فاز ۵ (`T045`–`T052`: داستان کاربری ۳ — بارگذاری مجاز فایل، ذخیره‌سازی ایزوله امن، نسخه‌بندی تغییرناپذیر و دانلود با راستی‌آزمایی یکپارچگی)** از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T045`–`T052` در `specs/001-core-archival-vault/tasks.md` (`T053`–`T073` دست‌نخورده باقی ماندند):
  - پیاده‌سازی `ContentInspector` با استفاده از `python-magic` (`libmagic`) و بازرسی مانیفست داخلی بسته‌های OOXML/ODF در برابر فهرست مجاز زمان اجرا (`ALLOWED_CONTENT_TYPES`) با مسدودسازی قطعی فایل‌های اجرایی، اسکریپت‌ها، HTML، SVG، آرشیوهای ناشناخته، فایل‌های خالی و پسوندهای جعلی (`backend/app/infrastructure/content_inspection.py`) (`T048`)
  - پیاده‌سازی مخزن `DocumentRepository` با رعایت کامل محدودیت‌های `data-model.md` روی جداول `documents` و `document_versions` (فقط-افزودنی) از جمله قفل سطری `SELECT ... FOR UPDATE` برای هم‌زمانی خوش‌بینانه (`backend/app/infrastructure/db/repositories/document_repo.py`) (`T049`)
  - پیاده‌سازی سرویس `DocumentService` شامل بارگذاری جریانی `stage_and_hash` + `ContentInspector` + `commit_staged` اتمی + ثبت تراکنشی دیتابیس با پاک‌سازی قطعی فایل یتیم در هرگونه Rollback دیتابیس یا ممیزی، تبدیل و اعتبارسنجی دوگانه تاریخ میلادی/جلالی (از جمله بررسی کبیسه ۳۰ اسفند)، ماهیت صرفاً اطلاع‌رسانی `classification_level`، ویرایش فراداده پس از بارگذاری منحصراً برای بارگذار اصلی دارای `WRITE` فعال یا Super Admin، بارگذاری نسخه جدید با هم‌زمانی خوش‌بینانه (`expected_version` ← `409 VERSION_CONFLICT` بدون فایل یتیم و همراه با ثبت ممیزی)، تاریخچه مرتب نسخه‌ها، دانلود نسخه آخر و نسخه‌های تاریخی با راستی‌آزمایی پیش‌ازارسال SHA-256 (`500 INTEGRITY_VERIFICATION_FAILED` و ثبت رویداد بحرانی `INTEGRITY_VERIFICATION_FAILURE` در صورت خرابی دیسک بدون ارسال حتی یک بایت خراب)، هدر ایمن RFC 5987 `Content-Disposition` و ثبت Fail-Closed ممیزی (`backend/app/application/document_service.py`) (`T050`)
  - پیاده‌سازی اسکیماهای Pydantic v2 و روتر FastAPI برای هر ۶ مسیر / ۷ عملیات US3 (`POST /api/v1/folders/{folder_id}/documents`، `GET /api/v1/documents/{document_id}`، `PATCH /api/v1/documents/{document_id}/metadata`، `GET/POST /api/v1/documents/{document_id}/versions`، `GET /api/v1/documents/{document_id}/download` و `GET /api/v1/documents/{document_id}/versions/{version_id}/download`) بدون هیچ مسیر حذفی (`FR-023`) (`backend/app/api/v1/schemas_documents.py`، `backend/app/api/v1/documents.py` و اتصال در `backend/app/api/v1/router.py`) (`T051`)
  - نگارش تست‌های واحد، قرارداد OpenAPI و یکپارچگی زنده PostgreSQL 16 با رعایت دقیق گارد ضد رگرسیون `F2` (صرفاً `isinstance(system_tags, list)`) (`backend/tests/unit/test_content_inspection.py`، `backend/tests/contract/test_us3_documents_contract.py` و `backend/tests/integration/test_us3_documents_versioning_integrity.py`) (`T045`–`T047`)
  - راستی‌آزمایی کامل گیت‌های فاز ۵ و کل رگرسیون فازهای ۲ تا ۴ روی `postgres:16-alpine` زنده (`T052`): گذر **`50 passed`** در `pytest` (`9` تست جدید US3 + `6` تست فاز ۴ US2 + `6` تست فاز ۳ US1 + `29` تست رگرسیون فاز ۲؛ `0` شکست، `0` پرش)، گذر کامل `ruff check`، گذر کامل `mypy --strict` (`53` فایل، `0` خطا)، گذر گارد `F2` و صفر راز Hardcoded یا فاصله انتهایی
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) برای نقطه تأیید انسانی پایان فاز ۵ / US3

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(در حال اجرا — فازهای ۱ تا ۴ ثبت شدند [`90f3b55`، `7fe05e0`، `189abcf`، `b80a5f5`، `9896d1f`]؛ فاز ۵ / US3 `T045`–`T052` پیاده‌سازی و با ۵۰ تست سبز روی PostgreSQL 16 واقعی راستی‌آزمایی شد و در انتظار تأیید انسانی گیت ۳ پیش از فاز ۶ `T053`–`T057` US4 است)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز ۵ / US3 (`T045`–`T052`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. پس از تأیید صریح انسانی و Commit، آغاز **فاز ۶ (`T053`–`T057`: داستان کاربری ۴ — برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار)** از طریق `/speckit-implement`.
