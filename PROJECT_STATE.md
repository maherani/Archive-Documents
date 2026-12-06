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
- **Current Phase:** Feature `002-vault-ui-redesign` — **Slice 1 (Login Page) Complete & Browser-Verified** on branch `002-vault-ui-redesign` (`24/24` tasks verified: `T001`–`T024`; `v0.1.0` core merged into `main` at `6575c59`)
- **Last Updated:** 2026-12-06

### Completed

- Established isolated WSL/Spec Kit workspace and ratified bilingual, 100% tech-agnostic Project Constitution (`v1.1.0`) and aligned task template (`00c5216`)
- Completed, clarified, analyzed (`F1`–`F6` resolved; `CRITICAL = 0`, `HIGH = 0`), implemented (`T001`–`T073` across Phases 1–8), and verified **Feature `001-core-archival-vault` (Core Archival Vault, Access Control & Audit Foundation)** (`a62a154`..`a4372b7`):
  - **Isolated Runtime & Database Security**: Segmented Docker Compose networks (`edge_net` + internal-only `internal_net`), non-root backend/frontend/Nginx containers, PostgreSQL 16 Migration vs least-privilege Runtime DB role separation, fail-closed `APP_ENV=production` Dev-JWT startup guard, and database immutability triggers (`audit_logs` `42501` & `document_versions`)
  - **Identity, Groups & Folder Governance**: Centralized OIDC/JWT boundary (`OidcJwtTokenVerifier` + non-prod RS256 `DevLocalJwtIssuer`), idempotent audited Super Admin bootstrap CLI, users/groups/Group Admin auto-membership & removal guard, strict single-group `404` anti-leakage boundary, arbitrary-depth `folder_closure` hierarchy with Persian/Arabic (`ي/ی`, `ك/ک`) duplicate-sibling prevention, Group Admin folder creation request workflow (with Super Admin name adjustment & rejection), and inherited two-level `READ`/`WRITE` group-to-folder permissions
  - **Atomic Archival Storage, Versioning, Auto-Tagging & Search**: Streaming `libmagic` + OOXML/ODF content inspection, runtime-configurable 50 MB ceiling, opaque UUID-sharded isolated storage with zero-orphan rollback cleanup, informational-only `classification_level`, uploader/Super Admin metadata edit, row-locked `expected_version` optimistic concurrency (`409 VERSION_CONFLICT`), pre-flight SHA-256 verified downloads (`500 INTEGRITY_VERIFICATION_FAILED`), deterministic zero-AI ancestor-path System Tagging & atomic rename/move re-tagging (including Super Admin single-document move), and SQL-authorized multi-tag logical `AND` + Persian/Arabic metadata + Jalali date-range search
  - **RTL/Jalali UI & Complete Immutable Audit**: Full React + TypeScript + Tailwind RTL/Jalali user, Group Admin, and Super Admin tabular panels (`11` Vitest/RTL tests, strict `tsc`, production Vite build), Super Admin global Audit Log (`AUDIT_LOG_INSPECT`), Group Admin strictly folder-scoped activity/document oversight (`GROUP_ACTIVITY_INSPECT`, zero cross-group leakage), sensitive-data log redaction, exact **30 paths / 37 operations** OpenAPI 3.1 parity, and `63` passing backend tests on live PostgreSQL 16
- Executed live Docker Compose deployment verification (`http://localhost:8080`, PostgreSQL 16 migrations, Super Admin bootstrap, and RS256 dev-token UI login) and merged Feature `001-core-archival-vault` into `main` (`6575c59`, tagged `v0.1.0`)
- Completed, verified, and browser-approved **Feature `002-vault-ui-redesign` — Slice 1 (Login Page)** (`T001`–`T024`) on branch `002-vault-ui-redesign`:
  - **Persian RTL Deep-Dark Login Page & Shell Isolation**: Delivered full-viewport dark Login Page (`frontend/src/pages/LoginPage.tsx`) with isolated `--vault-*` design tokens (`frontend/src/index.css`, `frontend/tailwind.config.ts`), hiding the `v0.1.0` light header while unauthenticated (`frontend/src/App.tsx`), masked token visibility toggle, inline empty/whitespace validation, duplicate-submit loading lock (including initial saved-token check), dark Persian error banner, zero prohibited links, and unchanged `GET /api/v1/me` authentication contract
  - **100% Offline Typography, Icons & 3D Brand Logo**: Installed self-hosted `@fontsource/vazirmatn` (`frontend/src/main.tsx`, `frontend/package.json`, `frontend/package-lock.json`), inline offline SVG icons (`frontend/src/components/LoginIcons.tsx`), and transparent `256×256` RGBA 3D brand logo (`frontend/src/assets/brand-logo-3d.png`, `54.33 kB`) wired via local Vite import (`frontend/src/vite-env.d.ts`) into single-point swappable `BrandLogoSlot` (`frontend/src/components/BrandLogoSlot.tsx`) sitting directly over the diffused ambient orange glow with zero external CDN dependencies
  - **Two-Tier Bearer Token Storage & Full Non-Regression**: Implemented `frontend/src/auth/tokenStorage.ts` (`sessionStorage` default, `localStorage` on Remember-Me, in-memory RAM fallback on `SecurityError`, and dual-storage clear on `401` / Sign-Out); verified `npm run typecheck` (`0` errors), `npm run test -- --run` (`3` files, `22/22` tests passing including `11` new Slice 1 tests in `login_page.test.tsx` and `11` unmodified `v0.1.0` tests), and `npm run build` (offline `.woff2` fonts + `brand-logo-3d-*.png` bundled in `frontend/dist/assets/`) with zero changes to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, or `v0.1.0` authenticated workspace pages

### Recent Changes

- Completed **Feature `002-vault-ui-redesign` Slice 1 (`T001`–`T024`)** on branch `002-vault-ui-redesign` (strictly scoped to `frontend/`, `specs/002-vault-ui-redesign/`, and `PROJECT_STATE.md`; zero changes to `backend/`, `deploy/`, `specs/001-core-archival-vault/`, `frontend/src/api/client.ts`, `persian_jalali.test.ts`, or `vault_panel.test.tsx`):
  - Added SDD artifacts under `specs/002-vault-ui-redesign/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `tasks.md`, checklists)
  - Installed offline `@fontsource/vazirmatn` and added isolated `--vault-*` dark tokens and alpha-aware logo drop-shadow styling in `frontend/src/index.css` and `frontend/tailwind.config.ts`
  - Implemented `frontend/src/auth/tokenStorage.ts`, `frontend/src/components/LoginIcons.tsx`, `frontend/src/components/BrandLogoSlot.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/vite-env.d.ts`, updated `frontend/src/App.tsx` and `frontend/src/main.tsx`, and added `frontend/src/__tests__/login_page.test.tsx`
  - Processed and integrated transparent 3D logo asset `frontend/src/assets/brand-logo-3d.png` (`256×256` RGBA, `54.33 kB`), removed raw source `brand-logo-raw.*`, verified live browser appearance, passed all `typecheck` / `22/22` Vitest / Vite production build gates, and marked `T024` complete

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Commit Slice 1 (`002-vault-ui-redesign`) cleanly on branch `002-vault-ui-redesign` without merging into `main`.
2. Await explicit human direction to either begin the next UI redesign slice on `002-vault-ui-redesign` or review/merge Slice 1 into `main`.

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** قابلیت `002-vault-ui-redesign` — **تکمیل و تأیید مرورگری برش ۱ (صفحه ورود)** روی شاخه `002-vault-ui-redesign` (`24/24` وظیفه تکمیل‌شده: `T001`–`T024`؛ هسته `v0.1.0` در `main` با کامیت `6575c59` ادغام شده است)
- **آخرین به‌روزرسانی:** 2026-12-06

### موارد تکمیل‌شده

- آماده‌سازی محیط ایزوله WSL/Spec Kit، تصویب قانون اساسی دوزبانه و ۱۰۰٪ مستقل از تکنولوژی (`v1.1.0`) و هم‌راستاسازی قالب وظایف (`00c5216`)
- تکمیل، شفاف‌سازی، تحلیل (`F1`–`F6` رفع‌شده؛ `CRITICAL = 0`, `HIGH = 0`)، پیاده‌سازی (`T001`–`T073` در فازهای ۱ تا ۸) و راستی‌آزمایی کامل **قابلیت `001-core-archival-vault` (هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی)** (`a62a154`..`a4372b7`):
  - **زیرساخت ایزوله و امنیت دیتابیس:** تفکیک شبکه‌های Docker Compose (`edge_net` + شبکه داخلی `internal_net`)، اجرای غیرریشه کانتینرهای بک‌اند/فرانت‌اند/Nginx، جداسازی نقش Migration و Runtime کم‌دسترسی در PostgreSQL 16، گارد Fail-Closed محیط تولید (`APP_ENV=production`) و تریگرهای تغییرناپذیری دیتابیس (`audit_logs` با `42501` و `document_versions`)
  - **هویت، گروه‌ها و حاکمیت پوشه‌ها:** مرز احراز هویت متمرکز OIDC/JWT (`OidcJwtTokenVerifier` + `DevLocalJwtIssuer` غیرتولیدی)، بوت‌استرپ تکرارپذیر و ممیزی‌شده Super Admin، مدیریت کاربران/گروه‌ها/عضویت خودکار و گارد حذف Group Admin، مرز `404` ضدنشت تک‌گروهی، سلسله‌مراتب `folder_closure` با یکتایی نرمال‌سازی‌شده فارسی/عربی (`ي/ی` و `ك/ک`)، فرآیند درخواست ایجاد پوشه Group Admin (با اصلاح نام و رد Super Admin) و مجوزهای ارثی دوسطحی `READ`/`WRITE`
  - **ذخیره‌سازی اتمی، نسخه‌بندی، برچسب‌گذاری خودکار و جست‌وجو:** بازرسی واقعی محتوا (`libmagic` + مانیفست OOXML/ODF)، سقف ۵۰ مگابایت زمان اجرا، ذخیره‌سازی ایزوله با مسیر مبهم UUID و پاک‌سازی یتیم‌ها، `classification_level` صرفاً اطلاع‌رسانی، ویرایش فراداده برای بارگذار اصلی/Super Admin، نسخه‌بندی هم‌زمان با قفل سطری و `expected_version` (`409 VERSION_CONFLICT`)، دانلود با راستی‌آزمایی پیش‌ازارسال SHA-256 (`500 INTEGRITY_VERIFICATION_FAILED`)، برچسب‌گذاری قطعی و بدون هوش مصنوعی نیاکان با بازمحاسبه اتمی در تغییر نام/جابه‌جایی پوشه و سند، و جست‌وجوی مجاز SQL با منطق `AND` چندبرچسبی + فراداده‌های فارسی/عربی + بازه تاریخ جلالی
  - **پنل فارسی/جلالی و ممیزی کامل تغییرناپذیر:** پنل‌های جدولی RTL/جلالی React + TypeScript + Tailwind برای کاربر، مدیر گروه و مدیر ارشد (`11` تست Vitest/RTL، `tsc` سخت‌گیرانه و ساخت تولیدی Vite)، گزارش ممیزی سراسری Super Admin (`AUDIT_LOG_INSPECT`)، دید محدودبه‌گروه Group Admin بدون نشت بین‌گروهی (`GROUP_ACTIVITY_INSPECT`)، پالایش داده‌های حساس از لاگ، انطباق دقیق **۳۰ مسیر / ۳۷ عملیات** OpenAPI 3.1 و `63` تست سبز بک‌اند روی PostgreSQL 16 زنده
- انجام تست زنده استقرار Docker Compose (`http://localhost:8080`، مهاجرت PostgreSQL 16، بوت‌استرپ Super Admin و ورود با توکن RS256 توسعه‌ای) و ادغام قابلیت `001-core-archival-vault` در شاخه `main` (`6575c59`، تگ `v0.1.0`)
- تکمیل، راستی‌آزمایی و تأیید بصری **قابلیت `002-vault-ui-redesign` — برش ۱ (صفحه ورود)** (`T001`–`T024`) روی شاخه `002-vault-ui-redesign`:
  - **صفحه ورود تاریک RTL فارسی و جداسازی پوسته:** پیاده‌سازی صفحه ورود تمام‌صفحه تاریک (`frontend/src/pages/LoginPage.tsx`) با توکن‌های ایزوله `--vault-*` (`frontend/src/index.css` و `frontend/tailwind.config.ts`)، مخفی‌سازی کامل هدر روشن `v0.1.0` در حالت غیرمجاز (`frontend/src/App.tsx`)، دکمه نمایش/مخفی‌سازی توکن، اعتبارسنجی درون‌صفحه‌ای ورودی خالی/فضای خالی، قفل ارسال هم‌زمان در حالت بارگذاری (شامل بررسی نشست ذخیره‌شده در شروع)، بنر خطای فارسی تاریک، حذف کامل لینک‌های غیرمجاز و حفظ بی‌تغییر قرارداد احراز هویت `GET /api/v1/me`
  - **تایپوگرافی، آیکون‌ها و لوگوی سه‌بعدی ۱۰۰٪ آفلاین:** نصب فونت آفلاین `@fontsource/vazirmatn` (`frontend/src/main.tsx`، `frontend/package.json` و `frontend/package-lock.json`)، آیکون‌های SVG درون‌خطی آفلاین (`frontend/src/components/LoginIcons.tsx`) و لوگوی سه‌بعدی شفاف `brand-logo-3d.png` (`256×256` RGBA، حجم `54.33 kB`) متصل‌شده از طریق import محلی Vite (`frontend/src/vite-env.d.ts`) در `BrandLogoSlot` (`frontend/src/components/BrandLogoSlot.tsx`) با قابلیت تعویض تک‌نقطه‌ای روی هاله درخشش نارنجی بدون هیچ لینک CDN خارجی
  - **ذخیره‌سازی دوسطحی توکن و عدم رگرسیون کامل:** پیاده‌سازی `frontend/src/auth/tokenStorage.ts` (`sessionStorage` پیش‌فرض، `localStorage` با «مرا به خاطر بسپار»، پشتیبان حافظه RAM در صورت `SecurityError` و پاک‌سازی دوسطحی در `401` و «خروج»)؛ پاس شدن کامل `npm run typecheck` (`0` خطا)، `npm run test -- --run` (`3` فایل، `22/22` تست سبز شامل `11` تست جدید برش ۱ در `login_page.test.tsx` و `11` تست بدون تغییر `v0.1.0`) و `npm run build` (بسته‌بندی آفلاین فونت‌های `.woff2` و `brand-logo-3d-*.png` در `frontend/dist/assets/`) با صفر تغییر در `backend/`، `deploy/`، `specs/001-core-archival-vault/` و صفحات احراز هویت‌شده `v0.1.0`

### تغییرات اخیر

- تکمیل **برش ۱ قابلیت `002-vault-ui-redesign` (`T001`–`T024`)** روی شاخه `002-vault-ui-redesign` (محدود به `frontend/`، `specs/002-vault-ui-redesign/` و `PROJECT_STATE.md`؛ صفر تغییر در `backend/`، `deploy/`، `specs/001-core-archival-vault/`، `frontend/src/api/client.ts`، `persian_jalali.test.ts` و `vault_panel.test.tsx`):
  - افزودن مستندات SDD در `specs/002-vault-ui-redesign/` (`spec.md`، `plan.md`، `research.md`، `data-model.md`، `quickstart.md`، `tasks.md` و چک‌لیست‌ها)
  - نصب فونت آفلاین `@fontsource/vazirmatn` و تعریف توکن‌های تاریک `--vault-*` و سایه شفاف لوگو در `frontend/src/index.css` و `frontend/tailwind.config.ts`
  - پیاده‌سازی `frontend/src/auth/tokenStorage.ts`، `frontend/src/components/LoginIcons.tsx`، `frontend/src/components/BrandLogoSlot.tsx`، `frontend/src/pages/LoginPage.tsx`، `frontend/src/vite-env.d.ts`، به‌روزرسانی `frontend/src/App.tsx` و `frontend/src/main.tsx` و افزودن `frontend/src/__tests__/login_page.test.tsx`
  - تولید و اتصال لوگوی سه‌بعدی شفاف `frontend/src/assets/brand-logo-3d.png` (`256×256` RGBA، `54.33 kB`)، حذف فایل خام `brand-logo-raw.*`، تأیید بصری در مرورگر، سبز بودن دروازه‌های `typecheck` / `22/22` Vitest / `vite build` و تکمیل `T024`

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. ثبت Commit پایدار برش ۱ روی شاخه `002-vault-ui-redesign` (بدون ادغام در `main`).
2. انتظار برای تصمیم مالک پروژه جهت آغاز برش بعدی بازطراحی رابط کاربری یا بازبینی و ادغام برش ۱ در شاخه `main`.
