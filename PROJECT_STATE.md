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
- **Current Phase:** Feature `001-core-archival-vault` — **Implementation, Live Deployment Testing & Converge Fixes Complete** on branch `001-core-archival-vault` (`73/73` tasks verified, deployment tested, converge polish applied); ready for final review, commit, and merge into `main`
- **Last Updated:** 2026-12-03

### Completed

- Established isolated WSL/Spec Kit workspace and ratified bilingual, 100% tech-agnostic Project Constitution (`v1.1.0`) and aligned task template (`00c5216`)
- Completed, clarified, analyzed (`F1`–`F6` resolved; `CRITICAL = 0`, `HIGH = 0`), implemented (`T001`–`T073` across Phases 1–8), and verified **Feature `001-core-archival-vault` (Core Archival Vault, Access Control & Audit Foundation)** (`a62a154`..`a4372b7`):
  - **Isolated Runtime & Database Security**: Segmented Docker Compose networks (`edge_net` + internal-only `internal_net`), non-root backend/frontend/Nginx containers, PostgreSQL 16 Migration vs least-privilege Runtime DB role separation, fail-closed `APP_ENV=production` Dev-JWT startup guard, and database immutability triggers (`audit_logs` `42501` & `document_versions`)
  - **Identity, Groups & Folder Governance**: Centralized OIDC/JWT boundary (`OidcJwtTokenVerifier` + non-prod RS256 `DevLocalJwtIssuer`), idempotent audited Super Admin bootstrap CLI, users/groups/Group Admin auto-membership & removal guard, strict single-group `404` anti-leakage boundary, arbitrary-depth `folder_closure` hierarchy with Persian/Arabic (`ي/ی`, `ك/ک`) duplicate-sibling prevention, Group Admin folder creation request workflow (with Super Admin name adjustment & rejection), and inherited two-level `READ`/`WRITE` group-to-folder permissions
  - **Atomic Archival Storage, Versioning, Auto-Tagging & Search**: Streaming `libmagic` + OOXML/ODF content inspection, runtime-configurable 50 MB ceiling, opaque UUID-sharded isolated storage with zero-orphan rollback cleanup, informational-only `classification_level`, uploader/Super Admin metadata edit, row-locked `expected_version` optimistic concurrency (`409 VERSION_CONFLICT`), pre-flight SHA-256 verified downloads (`500 INTEGRITY_VERIFICATION_FAILED`), deterministic zero-AI ancestor-path System Tagging & atomic rename/move re-tagging (including Super Admin single-document move), and SQL-authorized multi-tag logical `AND` + Persian/Arabic metadata + Jalali date-range search
  - **RTL/Jalali UI & Complete Immutable Audit**: Full React + TypeScript + Tailwind RTL/Jalali user, Group Admin, and Super Admin tabular panels (`11` Vitest/RTL tests, strict `tsc`, production Vite build), Super Admin global Audit Log (`AUDIT_LOG_INSPECT`), Group Admin strictly folder-scoped activity/document oversight (`GROUP_ACTIVITY_INSPECT`, zero cross-group leakage), sensitive-data log redaction, exact **30 paths / 37 operations** OpenAPI 3.1 parity, and `63` passing backend tests on live PostgreSQL 16
- Executed live Docker Compose deployment verification (`http://localhost:8080`, PostgreSQL 16 migrations, Super Admin bootstrap, and RS256 dev-token UI login)

### Recent Changes

- Applied final **Converge** deployment & documentation fixes on branch `001-core-archival-vault` (no changes to `deploy/.env`, `backend/app`, or `frontend/src`):
  - `deploy/backend.Dockerfile`: copied `backend/alembic.ini` alongside `backend/alembic` with `--chown=10001:10001` so `alembic upgrade head` runs directly inside the `backend` container without temporary files
  - `deploy/frontend.Dockerfile`: copied tracked `frontend/package-lock.json` alongside `frontend/package.json` and switched `npm install` to deterministic `npm ci --no-audit --no-fund`
  - `deploy/.env.example`: quoted `BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME="System Administrator"` and documented avoiding URL/Compose-breaking characters (`@ : / ? # % $`) in database passwords
  - `specs/001-core-archival-vault/quickstart.md`: aligned deployment commands with live container execution (direct `alembic upgrade head` + Super Admin bootstrap with `--env-file deploy/.env`, password character warning, and `POST /api/v1/dev/token` Super Admin login instructions)
- Pruned redundant per-phase Feature `001` execution details and removed completed Slice `001` from `Temporary Planned Roadmap` in `PROJECT_STATE.md` (English / Persian) ahead of merge into `main`

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and commit of the final converge fixes on branch `001-core-archival-vault`.
2. Merge `001-core-archival-vault` into `main` upon explicit human approval, then begin Specification for Feature `002` when ready.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** برش `001-core-archival-vault` — **اتمام پیاده‌سازی، تست استقرار زنده و اعمال اصلاحات نهایی Converge** روی شاخه `001-core-archival-vault` (`73/73` وظیفه راستی‌آزمایی‌شده)؛ آماده بازبینی نهایی، Commit و ادغام در شاخه `main`
- **آخرین به‌روزرسانی:** 2026-12-03

### موارد تکمیل‌شده

- آماده‌سازی محیط ایزوله WSL/Spec Kit، تصویب قانون اساسی دوزبانه و ۱۰۰٪ مستقل از تکنولوژی (`v1.1.0`) و هم‌راستاسازی قالب وظایف (`00c5216`)
- تکمیل، شفاف‌سازی، تحلیل (`F1`–`F6` رفع‌شده؛ `CRITICAL = 0`, `HIGH = 0`)، پیاده‌سازی (`T001`–`T073` در فازهای ۱ تا ۸) و راستی‌آزمایی کامل **قابلیت `001-core-archival-vault` (هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی)** (`a62a154`..`a4372b7`):
  - **زیرساخت ایزوله و امنیت دیتابیس:** تفکیک شبکه‌های Docker Compose (`edge_net` + شبکه داخلی `internal_net`)، اجرای غیرریشه کانتینرهای بک‌اند/فرانت‌اند/Nginx، جداسازی نقش Migration و Runtime کم‌دسترسی در PostgreSQL 16، گارد Fail-Closed محیط تولید (`APP_ENV=production`) و تریگرهای تغییرناپذیری دیتابیس (`audit_logs` با `42501` و `document_versions`)
  - **هویت، گروه‌ها و حاکمیت پوشه‌ها:** مرز احراز هویت متمرکز OIDC/JWT (`OidcJwtTokenVerifier` + `DevLocalJwtIssuer` غیرتولیدی)، بوت‌استرپ تکرارپذیر و ممیزی‌شده Super Admin، مدیریت کاربران/گروه‌ها/عضویت خودکار و گارد حذف Group Admin، مرز `404` ضدنشت تک‌گروهی، سلسله‌مراتب `folder_closure` با یکتایی نرمال‌سازی‌شده فارسی/عربی (`ي/ی` و `ك/ک`)، فرآیند درخواست ایجاد پوشه Group Admin (با اصلاح نام و رد Super Admin) و مجوزهای ارثی دوسطحی `READ`/`WRITE`
  - **ذخیره‌سازی اتمی، نسخه‌بندی، برچسب‌گذاری خودکار و جست‌وجو:** بازرسی واقعی محتوا (`libmagic` + مانیفست OOXML/ODF)، سقف ۵۰ مگابایت زمان اجرا، ذخیره‌سازی ایزوله با مسیر مبهم UUID و پاک‌سازی یتیم‌ها، `classification_level` صرفاً اطلاع‌رسانی، ویرایش فراداده برای بارگذار اصلی/Super Admin، نسخه‌بندی هم‌زمان با قفل سطری و `expected_version` (`409 VERSION_CONFLICT`)، دانلود با راستی‌آزمایی پیش‌ازارسال SHA-256 (`500 INTEGRITY_VERIFICATION_FAILED`)، برچسب‌گذاری قطعی و بدون هوش مصنوعی نیاکان با بازمحاسبه اتمی در تغییر نام/جابه‌جایی پوشه و سند، و جست‌وجوی مجاز SQL با منطق `AND` چندبرچسبی + فراداده‌های فارسی/عربی + بازه تاریخ جلالی
  - **پنل فارسی/جلالی و ممیزی کامل تغییرناپذیر:** پنل‌های جدولی RTL/جلالی React + TypeScript + Tailwind برای کاربر، مدیر گروه و مدیر ارشد (`11` تست Vitest/RTL، `tsc` سخت‌گیرانه و ساخت تولیدی Vite)، گزارش ممیزی سراسری Super Admin (`AUDIT_LOG_INSPECT`)، دید محدودبه‌گروه Group Admin بدون نشت بین‌گروهی (`GROUP_ACTIVITY_INSPECT`)، پالایش داده‌های حساس از لاگ، انطباق دقیق **۳۰ مسیر / ۳۷ عملیات** OpenAPI 3.1 و `63` تست سبز بک‌اند روی PostgreSQL 16 زنده
- انجام تست زنده استقرار Docker Compose (`http://localhost:8080`، مهاجرت PostgreSQL 16، بوت‌استرپ Super Admin و ورود با توکن RS256 توسعه‌ای)

### تغییرات اخیر

- اعمال اصلاحات نهایی مرحلهٔ **Converge** روی شاخه `001-core-archival-vault` (بدون تغییر در `deploy/.env`، `backend/app` و `frontend/src`):
  - `deploy/backend.Dockerfile`: کپی کردن `backend/alembic.ini` در کنار `backend/alembic` با `--chown=10001:10001` برای اجرای مستقیم `alembic upgrade head` داخل کانتینر بک‌اند بدون فایل موقت
  - `deploy/frontend.Dockerfile`: کپی کردن فایل ردیابی‌شدهٔ `frontend/package-lock.json` کنار `frontend/package.json` و تغییر `npm install` به `npm ci --no-audit --no-fund`
  - `deploy/.env.example`: قرار دادن مقدار دارای فاصله (`BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME="System Administrator"`) داخل گیومه و افزودن یادداشت پرهیز از کاراکترهای شکنندهٔ URL/Compose (`@ : / ? # % $`) در رمزهای دیتابیس
  - `specs/001-core-archival-vault/quickstart.md`: همگام‌سازی دستورات استقرار با رفتار واقعی (اجرای مستقیم `alembic upgrade head` و بوت‌استرپ با `--env-file deploy/.env` بدون نیاز به `source deploy/.env`، هشدار کاراکترهای رمز، و روش تولید توکن ورود Super Admin از `POST /api/v1/dev/token`)
- هرس جزئیات زائد اجرایی فازبه‌فاز برش `001` و حذف برش تکمیل‌شدهٔ `001` از نقشه راه موقت در `PROJECT_STATE.md` (انگلیسی و فارسی) پیش از ادغام در شاخه `main`

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی نهایی و ثبت Commit اصلاحات مرحلهٔ Converge روی شاخه `001-core-archival-vault`.
2. ادغام شاخه `001-core-archival-vault` در `main` پس از تأیید صریح انسانی، و سپس آغاز تدوین Specification قابلیت `002`.
