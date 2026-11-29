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
- **Current Phase:** Phase 1 — Feature 001 Implementation Plan & Design Artifacts Drafted (`001-core-archival-vault`); awaiting human review and approval before `/speckit.tasks`
- **Last Updated:** 2026-11-29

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

### Recent Changes

- Executed `/speckit.plan` workflow on branch `001-core-archival-vault` and generated complete English Phase 0 & Phase 1 design artifacts:
  - `specs/001-core-archival-vault/research.md`: Technical justification and trade-offs for Python 3.12/FastAPI/SQLAlchemy 2.0/Alembic, PostgreSQL 16, closure-table hierarchy & re-tagging, `StorageBackend` (`LocalIsolatedStorageBackend` + SHA-256), `libmagic` strict allowlist, `OIDC/JWT` boundary with fail-closed production guard for Dev/Test Local JWT Issuer, append-only `audit_logs` trigger & fail-closed recording, Persian/Arabic normalization & Jalali conversion, and RTL React/TypeScript/Tailwind behind Nginx/Docker Compose
  - `specs/001-core-archival-vault/data-model.md`: Complete PostgreSQL 16 relational schema, `NULLS NOT DISTINCT` normalized sibling uniqueness, `folder_closure` cycle/inheritance model, optimistic version concurrency, single Group Admin constraint, `audit_logs` immutability trigger, and extension points for Features 002–005
  - `specs/001-core-archival-vault/contracts/openapi.yaml`: Formal OpenAPI 3.1.0 contract (`/api/v1/...`) covering all Feature 001 operations, zero-existence-leakage errors, `409 VERSION_CONFLICT`, `500 INTEGRITY_VERIFICATION_FAILED`, and `503 AUDIT_UNAVAILABLE`
  - `specs/001-core-archival-vault/plan.md`: Full architecture, Constitution `v1.1.0` Check (Principles I–VII, Gates 1–5, Phased Constitution Compliance), testing/verification matrix, modular `backend/` + `frontend/` + `deploy/` layout, and complexity tracking
  - `specs/001-core-archival-vault/quickstart.md`: Reproducible local Docker Compose validation and automated testing walkthrough with zero external or AI dependencies
- Synchronized `PROJECT_STATE.md` (English / Persian) with Feature 001 planning status

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(Clarified `spec.md` committed at `a62a154`; `plan.md` and design artifacts drafted — awaiting human review and approval)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit approval of `specs/001-core-archival-vault/plan.md`, `research.md`, `data-model.md`, `contracts/openapi.yaml`, `quickstart.md`, and this synchronized `PROJECT_STATE.md` for the Feature 001 plan commit.
2. Only after explicit human approval and commit of the Feature 001 plan artifacts, proceed to `/speckit.tasks`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** فاز ۱ — تدوین پیش‌نویس طرح فنی و اسناد طراحی قابلیت ۰۰۱ (`001-core-archival-vault`)؛ در انتظار بازبینی و تأیید انسانی پیش از `/speckit.tasks`
- **آخرین به‌روزرسانی:** 2026-11-29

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

### تغییرات اخیر

- اجرای جریان کار `/speckit.plan` روی شاخه `001-core-archival-vault` و تولید کامل اسناد طراحی فاز ۰ و فاز ۱ به زبان انگلیسی:
  - `specs/001-core-archival-vault/research.md`: توجیه فنی و تحلیل گزینه‌ها برای Python 3.12 / FastAPI / SQLAlchemy 2.0 / Alembic، پایگاه داده PostgreSQL 16، الگوی جدول بستار (`folder_closure`) برای ارث‌بری و بازبرچسب‌گذاری، رابط انتزاعی `StorageBackend` (`LocalIsolatedStorageBackend` + SHA-256)، بازرسی محتوای واقعی `libmagic`، مرز احراز هویت `OIDC/JWT` با گارد Fail-Closed توقف راه‌اندازی Dev/Test Issuer در تولید، تریگر تغییرناپذیری `audit_logs` و ثبت Fail-Closed، نرمال‌سازی فارسی/عربی و تقویم جلالی، و رابط کاربری RTL مبتنی بر React/TypeScript/Tailwind پشت Nginx و Docker Compose
  - `specs/001-core-archival-vault/data-model.md`: طرح کامل پایگاه داده رابطه‌ای PostgreSQL 16، قید یکتایی نام پوشه‌های هم‌سطح با `NULLS NOT DISTINCT`، مدل بستار سلسله‌مراتبی و جلوگیری از چرخه، کنترل هم‌زمانی خوش‌بینانه نسخه، قید تک‌مدیر گروه، تریگر تغییرناپذیری `audit_logs` و نقاط توسعه برای قابلیت‌های ۰۰۲ تا ۰۰۵
  - `specs/001-core-archival-vault/contracts/openapi.yaml`: قرارداد رسمی OpenAPI 3.1.0 (`/api/v1/...`) برای تمامی عملیات قابلیت ۰۰۱ همراه با پاسخ‌های یکسان ضدنشت، خطای `409 VERSION_CONFLICT`، `500 INTEGRITY_VERIFICATION_FAILED` و `503 AUDIT_UNAVAILABLE`
  - `specs/001-core-archival-vault/plan.md`: معماری جامع، بررسی انطباق با قانون اساسی `v1.1.0` (اصول اول تا هفتم، گیت‌های ۱ تا ۵ و انطباق مرحله‌ای)، ماتریس تست و راستی‌آزمایی، ساختار ماژولار `backend/` + `frontend/` + `deploy/` و ثبت توجیه پیچیدگی
  - `specs/001-core-archival-vault/quickstart.md`: راهنمای تکرارپذیر راه‌اندازی محلی با Docker Compose و اجرای تست‌های خودکار بدون نیاز به هیچ سامانه خارجی یا هوش مصنوعی
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) با وضعیت مرحله طراحی فنی قابلیت ۰۰۱

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(مشخصات `spec.md` در `a62a154` ثبت شد؛ طرح فنی `plan.md` و اسناد طراحی تدوین شدند — در انتظار بازبینی و تأیید انسانی)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی اسناد طراحی قابلیت ۰۰۱ شامل `specs/001-core-archival-vault/plan.md`، `research.md`، `data-model.md`، `contracts/openapi.yaml`، `quickstart.md` و این نسخه همگام‌شده `PROJECT_STATE.md` برای ثبت Commit طرح فنی.
2. صرفاً پس از تأیید صریح انسانی و ثبت Commit اسناد طراحی قابلیت ۰۰۱، ورود به مرحله `/speckit.tasks`.
