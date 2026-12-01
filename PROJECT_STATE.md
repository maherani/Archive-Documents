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
- **Current Phase:** Feature 001 Implementation — Phase 2A Complete (`T009`–`T015`: DB Role Separation, Fail-Closed Runtime Config, Async SQLAlchemy 2.0 / 13 ORM Models, Initial Alembic Migration + Immutability Triggers, Domain Models & Persian Normalization on branch `001-core-archival-vault`); **STOPPED at Gate 3 Human Approval Checkpoint** awaiting review and commit approval before Phase 2B (`T016`–`T029`)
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

### Recent Changes

- Executed Feature 001 **Phase 2A ONLY (`T009`–`T015`)** via `/speckit-implement` on branch `001-core-archival-vault` and marked `T009`–`T015` as `[X]` in `specs/001-core-archival-vault/tasks.md`:
  - Authored zero-secret PostgreSQL 16 role-separation init script (`deploy/postgres/init-roles.sql`) creating distinct Migration/Admin vs least-privilege Runtime DB roles via `psql \getenv` (`T009`)
  - Implemented runtime-only Pydantic v2 settings loader (`backend/app/config.py`) with mandatory fail-closed `APP_ENV=production` guard refusing startup if `DEV_JWT_ISSUER_ENABLED=true` or enterprise OIDC settings are missing (`T010`)
  - Configured async SQLAlchemy 2.0 engine/session factory separation (`backend/app/infrastructure/db/session.py`) and async Alembic migration environment bound strictly to `DATABASE_MIGRATION_URL` (`backend/alembic.ini`, `backend/alembic/env.py`) (`T011`)
  - Implemented typed SQLAlchemy 2.0 ORM models for all 13 tables / 107 fields across the 11 schema groups in `data-model.md` (`backend/app/infrastructure/db/orm_models.py`) (`T012`)
  - Authored initial Alembic migration (`backend/alembic/versions/0001_initial_core_vault.py`) creating all 13 tables, `uq_folders_parent_name_norm` (`NULLS NOT DISTINCT`), post-creation deferred mutual FKs (`fk_folders_source_request_id`, `fk_documents_latest_version_id`), `trg_audit_logs_immutable` & `trg_document_versions_immutable` (raising SQLSTATE `42501`), and least-privilege `SELECT, INSERT`-only Runtime DB role grants on `audit_logs` and `document_versions` (`T013`)
  - Implemented canonical domain enums (`PermissionLevel`, `EffectivePermission`, `ClassificationLevel`, `FolderRequestStatus`, `AccessPath`, `AuditOutcome`, `ActorRoleContext`, `AuditTargetType`, `AuditActionType`) and `ActorContext` (`backend/app/domain/models.py`) (`T014`)
  - Implemented deterministic Persian/Arabic normalization (`ي/ى` → `ی`, `ك` → `ک`, NFC, whitespace collapse, Latin lowercase) (`backend/app/domain/normalization.py`) (`T015`)
  - Verified live via Docker 29.6.2 (`docker compose config -q` PASS, ephemeral `postgres:16-alpine` container executing `init-roles.sql` + `alembic upgrade head` + downgrade/upgrade round-trip, 13-table/107-column parity, `NULLS NOT DISTINCT` duplicate root folder rejection, and concrete `UPDATE`/`DELETE` rejection with SQLSTATE `42501` on `audit_logs` & `document_versions` for both Runtime DB role and Migration superuser trigger), plus `ruff`, `mypy --strict`, unit checks, and zero-secret scan
- Synchronized `PROJECT_STATE.md` (English / Persian) and cleared the resolved WSL Docker CLI item from `Known Issues`

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(In progress — Phase 1 committed at `90f3b55`; Phase 2A `T009`–`T015` implemented and verified against live PostgreSQL 16, awaiting Gate 3 human approval before Phase 2B `T016`–`T029`)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of Phase 2A (`T009`–`T015`) files and commit on branch `001-core-archival-vault`.
2. After explicit human approval and commit, begin **Phase 2B (`T016`–`T029`)** via `/speckit-implement`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** پیاده‌سازی قابلیت ۰۰۱ — تکمیل فاز 2A (`T009`–`T015`: جداسازی نقش‌های پایگاه داده، پیکربندی زمان اجرای Fail-Closed، موتور ناهمگام SQLAlchemy 2.0 و ۱۳ مدل ORM، مهاجرت اولیه Alembic همراه با تریگرهای تغییرناپذیری، مدل‌های دامنه و نرمال‌سازی فارسی روی شاخه `001-core-archival-vault`)؛ **توقف در نقطه تأیید انسانی گیت ۳** در انتظار بازبینی و تأیید Commit پیش از فاز 2B (`T016`–`T029`)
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

### تغییرات اخیر

- اجرای **صرفاً فاز 2A (`T009`–`T015`)** قابلیت ۰۰۱ از طریق `/speckit-implement` روی شاخه `001-core-archival-vault` و علامت‌گذاری `[X]` برای `T009`–`T015` در `specs/001-core-archival-vault/tasks.md`:
  - تدوین اسکریپت مقداردهی جداسازی نقش‌های PostgreSQL 16 بدون هیچ راز Hardcoded (`deploy/postgres/init-roles.sql`) با تفکیک نقش Migration/Admin از نقش کم‌دسترسی Runtime از طریق `psql \getenv` (`T009`)
  - پیاده‌سازی بارگذار تنظیمات زمان اجرا با Pydantic v2 (`backend/app/config.py`) شامل گارد Fail-Closed اجباری برای توقف راه‌اندازی هنگام `APP_ENV=production` با `DEV_JWT_ISSUER_ENABLED=true` یا نبود تنظیمات OIDC (`T010`)
  - پیکربندی جداسازی موتور/نشست ناهمگام SQLAlchemy 2.0 (`backend/app/infrastructure/db/session.py`) و محیط مهاجرت ناهمگام Alembic متصل منحصراً به `DATABASE_MIGRATION_URL` (`backend/alembic.ini` و `backend/alembic/env.py`) (`T011`)
  - پیاده‌سازی مدل‌های تایپ‌شده SQLAlchemy 2.0 برای تمام ۱۳ جدول و ۱۰۷ فیلد در ۱۱ گروه اسکیما مطابق `data-model.md` (`backend/app/infrastructure/db/orm_models.py`) (`T012`)
  - تدوین مهاجرت اولیه Alembic (`backend/alembic/versions/0001_initial_core_vault.py`) شامل ایجاد هر ۱۳ جدول، ایندکس `uq_folders_parent_name_norm` با `NULLS NOT DISTINCT`، کلیدهای خارجی متقابل و معوق (`fk_folders_source_request_id` و `fk_documents_latest_version_id`)، تریگرهای تغییرناپذیری `trg_audit_logs_immutable` و `trg_document_versions_immutable` (با خطای SQLSTATE `42501`) و اعطای دسترسی صرفاً `SELECT, INSERT` به نقش Runtime روی `audit_logs` و `document_versions` (`T013`)
  - پیاده‌سازی Enumها و اشیاء ارزش دامنه (`PermissionLevel`، `EffectivePermission`، `ClassificationLevel`، `FolderRequestStatus`، `AccessPath`، `AuditOutcome`، `ActorRoleContext`، `AuditTargetType`، `AuditActionType`) و `ActorContext` (`backend/app/domain/models.py`) (`T014`)
  - پیاده‌سازی نرمال‌سازی قطعی حروف فارسی/عربی (`ي/ى` ← `ی`، `ك` ← `ک`، NFC، ادغام فاصله‌ها و حروف کوچک لاتین) (`backend/app/domain/normalization.py`) (`T015`)
  - راستی‌آزمایی زنده با Docker 29.6.2 (گذر `docker compose config -q`، اجرای واقعی کانتینر `postgres:16-alpine` با `init-roles.sql`، اجرای `alembic upgrade head` و رفت‌وبرگشت `downgrade`/`upgrade`، تطابق کامل ۱۳ جدول و ۱۰۷ ستون، رد پوشه تکراری ریشه با `NULLS NOT DISTINCT` و اثبات شکست `UPDATE`/`DELETE` با SQLSTATE `42501` روی `audit_logs` و `document_versions` هم برای نقش Runtime و هم برای تریگر روی نقش Migration)، به همراه گذر کامل `ruff`، `mypy --strict`، بررسی‌های واحد و اسکن صفر راز Hardcoded
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) و پاک‌سازی مورد رفع‌شده Docker CLI از بخش «مشکلات شناخته‌شده»

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(در حال اجرا — فاز ۱ در `90f3b55` ثبت شد؛ فاز 2A `T009`–`T015` پیاده‌سازی و روی PostgreSQL 16 واقعی راستی‌آزمایی شد و در انتظار تأیید انسانی گیت ۳ پیش از فاز 2B `T016`–`T029` است)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی فایل‌های فاز 2A (`T009`–`T015`) و ثبت Commit روی شاخه `001-core-archival-vault`.
2. پس از تأیید صریح انسانی و Commit، آغاز **فاز 2B (`T016`–`T029`)** از طریق `/speckit-implement`.
