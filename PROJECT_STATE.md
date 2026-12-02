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
- **Current Phase:** Feature 001 Implementation — **ALL Phases 1–8 Complete (`73/73` tasks: `T001`–`T073`)** on branch `001-core-archival-vault`; **STOPPED at Final Gate 3 Human Acceptance & Sign-Off Checkpoint (End of Phase 8 / US6)** awaiting Phase 8 commit approval and explicit Final Feature 001 Acceptance Sign-Off (which will trigger pruning Slice 001 from the Temporary Planned Roadmap)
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
- Completed and committed Feature 001 Phase 7 / US5 (`T058`–`T066`: Authorized `GET /api/v1/documents` multi-tag logical `AND` + Persian/Arabic metadata + Jalali date-range search, complete RTL/Jalali React + TypeScript + Tailwind user/Group Admin/Super Admin panels, 57 passing backend live PostgreSQL 16 tests + 11 passing frontend Vitest/RTL tests + production Vite build) (`892b371`)

### Recent Changes

- Executed Feature 001 **Phase 8 ONLY (`T067`–`T073`: User Story 6 — Complete Audit Log Visibility, Security Redlines, Full Regression & Standalone E2E Verification)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T067`–`T073` as `[X]` in `specs/001-core-archival-vault/tasks.md` (`73/73` complete, `0` remaining):
  - Implemented `AuditRepository` read-only global & group-scoped queries (`query_global_paginated`, `query_group_scoped_activity`, `query_group_scoped_documents`) and `AuditQueryService` with Super Admin self-auditing (`AUDIT_LOG_INSPECT`), Group Admin single-group `folder_closure` isolation (`GROUP_ACTIVITY_INSPECT`, zero cross-group leakage for multi-group members), and inverted date-range `422` validation (`backend/app/infrastructure/db/repositories/audit_repo.py`, `backend/app/application/audit_query_service.py`) (`T069`)
  - Implemented read-only FastAPI routers for `GET /api/v1/admin/audit-logs` (`403` for non-Super-Admin, zero mutation/deletion routes), `GET /api/v1/group-admin/groups/{group_id}/activity`, and `GET /api/v1/group-admin/groups/{group_id}/documents` (uniform `404` anti-leakage), wired in `router.py`, and hardened `SensitiveDataRedactionFilter` for format-string safe redaction (`backend/app/api/v1/audit_logs.py`, `backend/app/api/v1/group_admin.py`, `backend/app/api/v1/router.py`, `backend/app/infrastructure/logging_redaction.py`) (`T070`)
  - Authored US6 audit visibility/isolation, full standalone offline `quickstart.md` E2E + `< 5.0s` office-document upload/download latency verification, and OpenAPI 3.1 (`30` paths / `37` operations) & security redline tests (`backend/tests/integration/test_us6_audit_visibility_and_isolation.py`, `backend/tests/contract/test_us6_openapi_and_security_redlines.py`) (`T067`, `T068`, `T072`)
  - Executed final full-stack quality, security & infrastructure gates (`T071`–`T073`): backend live `postgres:16-alpine` `pytest` **`63 passed`** (`6` new US6/OpenAPI/E2E tests + `57` Phases 2–7 regression tests; `0` failed, `0` skipped), exact **30 paths / 37 operations** OpenAPI 3.1 parity, `ruff check` clean, `mypy --strict` (`57` source files, `0` issues); frontend `npx tsc --noEmit` (`0` errors), `vitest --run` **`11 passed`**, production `vite build` (`2.52s`); `docker compose config -q` clean; and full-repository secret & trailing-whitespace scan (`0` secrets, `0` trailing whitespace)
- Synchronized `PROJECT_STATE.md` (English / Persian) for Final Feature 001 Human Acceptance & Sign-Off (preserving Slice `001` in `Temporary Planned Roadmap` until explicit human final acceptance per the Mandatory Pruning Rule)

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(Implementation & verification complete across Phases 1–8 — `73/73` tasks verified with 63 backend live PostgreSQL 16 tests, 11 frontend Vitest/RTL tests, exact 30/37 OpenAPI 3.1 parity, and standalone offline E2E; awaiting explicit Final Human Acceptance Sign-Off before committing Phase 8 and pruning Slice `001` per the Mandatory Pruning Rule)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 8 / US6 (`T067`–`T073`) files and commit on branch `001-core-archival-vault`.
2. Explicit **Final Human Acceptance Sign-Off** of Feature 001 (upon which Slice `001` will be pruned from the Temporary Planned Roadmap per the Mandatory Pruning Rule and branch `001-core-archival-vault` can be merged to `main` if approved).

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — **تکمیل کامل تمامی فازهای ۱ تا ۸ (`73/73` وظیفه: `T001`–`T073`)** روی شاخه `001-core-archival-vault`؛ **توقف در نقطه تأیید و پذیرش نهایی انسانی گیت ۳ (پایان فاز ۸ / US6)** در انتظار تأیید Commit فاز ۸ و پذیرش نهایی قابلیت ۰۰۱ (که منجر به هرس برش `001` از نقشه راه موقت خواهد شد)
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
- تکمیل و ثبت Commit فاز ۷ / US5 قابلیت ۰۰۱ (`T058`–`T066`: جست‌وجوی مجاز `GET /api/v1/documents` با منطق `AND` چندبرچسبی + فراداده‌های فارسی/عربی + بازه تاریخ جلالی، پنل کامل RTL/جلالی React + TypeScript + Tailwind برای کاربر/مدیر گروه/مدیر ارشد، ۵۷ تست بک‌اند زنده PostgreSQL 16 + ۱۱ تست فرانت‌اند Vitest/RTL و ساخت تولیدی Vite) (`892b371`)

### تغییرات اخیر

- اجرای **صرفاً فاز ۸ (`T067`–`T073`: داستان کاربری ۶ — دید ممیزی کامل، خطوط قرمز امنیتی، رگرسیون جامع و راستی‌آزمایی E2E مستقل)** از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T067`–`T073` در `specs/001-core-archival-vault/tasks.md` (`73/73` تکمیل‌شده، `0` باقی‌مانده):
  - پیاده‌سازی کوئری‌های فقط-خواندنی سراسری و محدودبه‌گروه در `AuditRepository` (`query_global_paginated`، `query_group_scoped_activity` و `query_group_scoped_documents`) و سرویس `AuditQueryService` شامل خود-ممیزی Super Admin (`AUDIT_LOG_INSPECT`)، ایزولاسیون دقیق تک‌گروهی Group Admin بر مبنای `folder_closure` (`GROUP_ACTIVITY_INSPECT` با صفر نشت بین‌گروهی برای اعضای مشترک) و رد بازه تاریخ معکوس با `422` (`backend/app/infrastructure/db/repositories/audit_repo.py` و `backend/app/application/audit_query_service.py`) (`T069`)
  - پیاده‌سازی روترهای فقط-خواندنی `GET /api/v1/admin/audit-logs` (`403` برای غیر Super Admin و صفر مسیر تغییر/حذف)، `GET /api/v1/group-admin/groups/{group_id}/activity` و `GET /api/v1/group-admin/groups/{group_id}/documents` (`404` یکنواخت ضدنشت)، اتصال در `router.py` و مقاوم‌سازی `SensitiveDataRedactionFilter` برای پالایش ایمن رشته‌های قالب‌بندی لاگ (`backend/app/api/v1/audit_logs.py`، `backend/app/api/v1/group_admin.py`، `backend/app/api/v1/router.py` و `backend/app/infrastructure/logging_redaction.py`) (`T070`)
  - نگارش تست‌های دید ممیزی و ایزولاسیون بین‌گروهی US6، اجرای کامل سناریوی ۷گانه آفلاین `quickstart.md` همراه با سنجش تأخیر `< 5s` برای بارگذاری و دانلود راستی‌آزمایی‌شده سند اداری، و تست‌های انطباق کامل OpenAPI 3.1 (`30` مسیر / `37` عملیات) و خطوط قرمز امنیتی (`backend/tests/integration/test_us6_audit_visibility_and_isolation.py` و `backend/tests/contract/test_us6_openapi_and_security_redlines.py`) (`T067`، `T068` و `T072`)
  - اجرای نهایی کلیه گیت‌های کیفیت، امنیت و زیرساخت (`T071`–`T073`): بک‌اند روی `postgres:16-alpine` زنده `pytest` **`63 passed`** (`6` تست جدید US6/OpenAPI/E2E + `57` تست رگرسیون فازهای ۲ تا ۷؛ `0` شکست، `0` پرش)، انطباق دقیق **۳۰ مسیر / ۳۷ عملیات** OpenAPI 3.1، `ruff check` سبز، `mypy --strict` (`57` فایل، `0` خطا)؛ فرانت‌اند `npx tsc --noEmit` (`0` خطا)، `vitest --run` **`11 passed`**، ساخت تولیدی `vite build` (`2.52s`)؛ `docker compose config -q` معتبر؛ و اسکن کل مخزن با صفر راز Hardcoded و صفر فاصله انتهایی
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) برای نقطه تأیید و پذیرش نهایی قابلیت ۰۰۱ (با حفظ برش `001` در نقشه راه موقت تا زمان پذیرش صریح نهایی انسانی مطابق قاعده هرس اجباری)

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(پیاده‌سازی و راستی‌آزمایی فازهای ۱ تا ۸ به‌طور کامل انجام شد — `73/73` وظیفه با ۶۳ تست بک‌اند روی PostgreSQL 16 زنده، ۱۱ تست فرانت‌اند Vitest/RTL، انطباق دقیق ۳۰/۳۷ OpenAPI 3.1 و E2E مستقل آفلاین؛ در انتظار تأیید Commit فاز ۸ و پذیرش صریح نهایی انسانی پیش از هرس برش `001` مطابق قاعده هرس اجباری)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز ۸ / US6 (`T067`–`T073`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. **پذیرش و تأیید نهایی قابلیت ۰۰۱ توسط مالک پروژه (انسان)** که پس از آن برش `001` مطابق قاعده هرس اجباری از نقشه راه موقت حذف شده و در صورت تأیید، شاخه `001-core-archival-vault` به `main` ادغام خواهد شد.
