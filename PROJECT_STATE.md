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
- **Current Phase:** Feature 001 Implementation — Phase 2 Complete (`2A`: `T009`–`T015` committed at `7fe05e0`; `2B`: `T016`–`T029` implemented and verified against live PostgreSQL 16 on branch `001-core-archival-vault`); **STOPPED at Gate 3 Human Approval Checkpoint (End of Phase 2)** awaiting review and commit approval before Phase 3 (`T030`–`T037`: US1)
- **Last Updated:** 2026-12-01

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

### Recent Changes

- Executed Feature 001 **Phase 2B ONLY (`T016`–`T029`)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T016`–`T029` as `[X]` in `specs/001-core-archival-vault/tasks.md` (`T030`–`T073` untouched):
  - Implemented strict ISO ↔ Jalali (Solar Hijri) conversion & validation rejecting non-leap Esfand 30 and inverted date ranges (`backend/app/domain/jalali.py`) (`T016`)
  - Defined abstract `StorageBackend`, `TokenVerifier`, and `IdentityProvider` port interfaces (`backend/app/domain/ports/storage.py`, `backend/app/domain/ports/identity.py`) (`T017`)
  - Implemented `SensitiveDataRedactionFilter` scrubbing `Authorization`, `Cookie`, `Set-Cookie`, JWT tokens, PostgreSQL DSN passwords, PEM private keys, runtime secret env values, and raw binary/multipart payloads (`backend/app/infrastructure/logging_redaction.py`) (`T018`)
  - Implemented `LocalIsolatedStorageBackend` with opaque UUID-sharded paths (`<root>/blobs/<h0:2>/<h2:4>/<uuid>`), path-traversal immunity, `0o640`/`0o700` permissions, atomic `fsync` + `os.replace`, rollback orphan cleanup, and mandatory pre-flight SHA-256 verification before streaming (`backend/app/infrastructure/storage/local_isolated.py`) (`T019`)
  - Implemented RS256/ES256 `OidcJwtTokenVerifier` and isolated `DevLocalJwtIssuer` strictly blocked when `APP_ENV=production` (`backend/app/infrastructure/auth/oidc_verifier.py`, `backend/app/infrastructure/auth/dev_issuer.py`) (`T020`)
  - Implemented fail-closed `AuditService` (`AuditSafeDetails` strict `extra="forbid"` allowlist + `AuditUnavailableError` → `503 AUDIT_UNAVAILABLE`) and append-only `AuditRepository` (`backend/app/application/audit_service.py`, `backend/app/infrastructure/db/repositories/audit_repo.py`) (`T021`)
  - Implemented server-side `Default Deny` `AuthorizationService` with `folder_closure` downward inheritance, multi-group union, upload metadata editability, strict Group Admin scoping, and deterministic `404` vs `403` error semantics with mandatory `AUTHZ_DENIED` audit logging (`backend/app/domain/authorization.py`) (`T022`)
  - Implemented idempotent, conditional, audited Super Admin bootstrap service and CLI using `BOOTSTRAP_SUPER_ADMIN_SUBJECT` only (`backend/app/application/bootstrap_service.py`, `backend/app/cli/bootstrap_super_admin.py`) (`T023`)
  - Wired FastAPI entrypoint (`backend/app/main.py`), shared `authenticate_and_resolve_actor` & DI (`backend/app/api/deps.py`) covering `UI_API`/`PROGRAMMATIC_API`/`BACKGROUND_WORKER`, zero-leakage error handlers (`backend/app/api/errors.py`), and `/api/v1` router shell (`backend/app/api/v1/router.py`) (`T024`)
  - Built isolated `pytest` fixtures with Migration vs Runtime DB role separation (`backend/tests/conftest.py`) and complete Phase 2 unit + live PostgreSQL 16 integration test suites (`backend/tests/unit/test_normalization_jalali_redaction.py`, `backend/tests/integration/test_local_storage.py`, `backend/tests/integration/test_foundational_security_and_bootstrap.py`) (`T025`–`T028`)
  - Verified all Phase 2 gates (`T029`): `pytest` **`29 passed`** against live `postgres:16-alpine` (`0` failed, `0` skipped), `ruff check` clean, `mypy --strict` (`33` source files, `0` issues), and zero hardcoded secrets / trailing whitespace across all Phase 2B files
- Synchronized `PROJECT_STATE.md` (English / Persian) for Phase 2 Human Approval Checkpoint

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(In progress — Phase 1 committed at `90f3b55`, Phase 2A committed at `7fe05e0`, Phase 2B `T016`–`T029` implemented and verified with 29 passing tests on live PostgreSQL 16; awaiting Gate 3 human approval before Phase 3 `T030`–`T037` US1)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 2B (`T016`–`T029`) files and commit on branch `001-core-archival-vault`.
2. After explicit human approval and commit, begin **Phase 3 (`T030`–`T037`: User Story 1 — Users, Groups, Role Governance & Centralized Identity Boundary)** via `/speckit-implement`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — تکمیل فاز ۲ (`2A`: `T009`–`T015` در `7fe05e0` ثبت شد؛ `2B`: `T016`–`T029` پیاده‌سازی و روی PostgreSQL 16 واقعی راستی‌آزمایی شد روی شاخه `001-core-archival-vault`)؛ **توقف در نقطه تأیید انسانی گیت ۳ (پایان فاز ۲)** در انتظار بازبینی و تأیید Commit پیش از فاز ۳ (`T030`–`T037`: US1)
- **آخرین به‌روزرسانی:** 2026-12-01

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

### تغییرات اخیر

- اجرای **صرفاً فاز 2B (`T016`–`T029`)** قابلیت ۰۰۱ از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T016`–`T029` در `specs/001-core-archival-vault/tasks.md` (`T030`–`T073` دست‌نخورده باقی ماندند):
  - پیاده‌سازی تبدیل و اعتبارسنجی سخت‌گیرانه تقویم جلالی (شمسی) ↔ ISO/UTC با رد ۳۰ اسفند سال‌های غیرکبیسه و رد بازه‌های تاریخ معکوس (`backend/app/domain/jalali.py`) (`T016`)
  - تعریف رابط‌های انتزاعی `StorageBackend`، `TokenVerifier` و `IdentityProvider` (`backend/app/domain/ports/storage.py` و `backend/app/domain/ports/identity.py`) (`T017`)
  - پیاده‌سازی فیلتر پالایش اطلاعات حساس لاگ (`SensitiveDataRedactionFilter`) برای حذف کامل هدرهای `Authorization`، `Cookie`، `Set-Cookie`، توکن‌های JWT، گذرواژه DSN، کلیدهای خصوصی PEM، مقادیر محرمانه محیطی و بدنه باینری/multipart فایل‌ها (`backend/app/infrastructure/logging_redaction.py`) (`T018`)
  - پیاده‌سازی `LocalIsolatedStorageBackend` با مسیرهای مبهم UUID-sharded (`<root>/blobs/<h0:2>/<h2:4>/<uuid>`)، مصونیت در برابر path traversal، مجوزهای `0o640`/`0o700`، نوشتن اتمی `fsync` + `os.replace`، پاک‌سازی فایل‌های یتیم هنگام Rollback و راستی‌آزمایی پیش‌پرواز SHA-256 پیش از استریم (`backend/app/infrastructure/storage/local_isolated.py`) (`T019`)
  - پیاده‌سازی `OidcJwtTokenVerifier` (RS256/ES256 با JWKS) و `DevLocalJwtIssuer` ایزوله با توقف اجباری در `APP_ENV=production` (`backend/app/infrastructure/auth/oidc_verifier.py` و `backend/app/infrastructure/auth/dev_issuer.py`) (`T020`)
  - پیاده‌سازی `AuditService` با رفتار Fail-Closed (فهرست مجاز سخت‌گیرانه `AuditSafeDetails` با `extra="forbid"` و خطای `AuditUnavailableError` ← `503 AUDIT_UNAVAILABLE`) و مخزن فقط‌افزودنی `AuditRepository` (`backend/app/application/audit_service.py` و `backend/app/infrastructure/db/repositories/audit_repo.py`) (`T021`)
  - پیاده‌سازی موتور کنترل دسترسی سمت سرور `AuthorizationService` با اصل Default Deny، ارث‌بری روبه‌پایین `folder_closure`، اجتماع چندگروهی، قاعده ویرایش فراداده بارگذاری، محدودسازی دقیق Group Admin و خطاهای قطعی ضدنشت `404` در برابر `403` همراه با ثبت اجباری `AUTHZ_DENIED` (`backend/app/domain/authorization.py`) (`T022`)
  - پیاده‌سازی سرویس و CLI تکرارپذیر، مشروط و ممیزی‌شده بوت‌استرپ Super Admin صرفاً از طریق `BOOTSTRAP_SUPER_ADMIN_SUBJECT` بدون گذرواژه (`backend/app/application/bootstrap_service.py` و `backend/app/cli/bootstrap_super_admin.py`) (`T023`)
  - سیم‌کشی نقطه ورود FastAPI (`backend/app/main.py`)، وابستگی مشترک `authenticate_and_resolve_actor` و DI (`backend/app/api/deps.py`) برای مسیرهای `UI_API` / `PROGRAMMATIC_API` / `BACKGROUND_WORKER`، مدیریت خطاهای ضدنشت (`backend/app/api/errors.py`) و پوسته روتر `/api/v1` (`backend/app/api/v1/router.py`) (`T024`)
  - ایجاد فیکسچرهای ایزوله `pytest` با تفکیک نقش Migration از Runtime (`backend/tests/conftest.py`) و مجموعه کامل تست‌های واحد و یکپارچگی روی PostgreSQL 16 واقعی (`backend/tests/unit/test_normalization_jalali_redaction.py`، `backend/tests/integration/test_local_storage.py`، `backend/tests/integration/test_foundational_security_and_bootstrap.py`) (`T025`–`T028`)
  - راستی‌آزمایی کامل گیت‌های فاز ۲ (`T029`): گذر **`29 passed`** در `pytest` روی `postgres:16-alpine` زنده (`0` شکست، `0` پرش)، گذر کامل `ruff check`، گذر کامل `mypy --strict` (`33` فایل، `0` خطا)، و صفر راز Hardcoded یا فاصله انتهایی در تمام فایل‌های فاز 2B
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) برای نقطه تأیید انسانی پایان فاز ۲

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(در حال اجرا — فاز ۱ در `90f3b55` و فاز 2A در `7fe05e0` ثبت شدند؛ فاز 2B `T016`–`T029` پیاده‌سازی و با ۲۹ تست سبز روی PostgreSQL 16 واقعی راستی‌آزمایی شد و در انتظار تأیید انسانی گیت ۳ پیش از فاز ۳ `T030`–`T037` US1 است)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز 2B (`T016`–`T029`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. پس از تأیید صریح انسانی و Commit، آغاز **فاز ۳ (`T030`–`T037`: داستان کاربری ۱ — مدیریت کاربران، گروه‌ها، حاکمیت نقش‌ها و مرز هویت متمرکز)** از طریق `/speckit-implement`.
