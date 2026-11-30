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
- **Current Phase:** Phase 1 — Feature 001 Task Breakdown & Cross-Artifact Analysis Complete (`001-core-archival-vault/tasks.md`, all 6 `/speckit.analyze` findings `F1`–`F6` resolved); awaiting final human review and commit approval before `/speckit.implement`
- **Last Updated:** 2026-11-30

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

### Recent Changes

- Executed `/speckit.tasks` workflow on branch `001-core-archival-vault` and generated `specs/001-core-archival-vault/tasks.md` (73 sequential tasks across 8 incremental phases with mandatory scope/regression tests, Gate 4 Security & Audit checks, Gate 5 `PROJECT_STATE.md` sync, and explicit Gate 3 Human Approval Checkpoints at the end of every phase)
- Explicitly encoded all 7 locked technical decisions (Migration vs Runtime DB role separation & `audit_logs`/`document_versions` immutability triggers, idempotent audited Super Admin bootstrap, Group Admin auto-membership & removal guard, deterministic `404` vs `403` anti-leakage error semantics, pre-flight SHA-256 download verification, dual ISO/Jalali date validation, and fail-closed `APP_ENV=production` startup guard on Dev/Test Local JWT Issuer) plus full `FR-001`–`FR-036` traceability and `data-model.md` field citations (13 tables / 107 fields)
- Completed read-only `/speckit.analyze` cross-artifact audit and applied all 6 approved targeted remediations (`F1`–`F6`; `CRITICAL = 0`, `HIGH = 0`): added Super Admin `PATCH /api/v1/admin/documents/{document_id}/move` & `DOCUMENT_MOVE` audit action (`F1`), prevented Phase 4/5 → Phase 6 `system_tags` false regressions (`F2`), clarified `13 tables across 11 schema groups` in `T012`/`T013` (`F3`), standardized deterministic `404` vs `403` & complete `503 AuditUnavailableError` OpenAPI coverage across all 30 paths / 37 operations (`F4`), aligned `plan.md` directory tree & added `BACKGROUND_WORKER` integration test in `T028` (`F5`), and added mutual-FK migration ordering note in `T013` & `< 5s` latency check in `T072` (`F6`)
- Synchronized `PROJECT_STATE.md` (English / Persian) with Feature 001 pre-implementation readiness

### Temporary Planned Roadmap (Vertical Slices — Non-Binding)

> **Lifecycle & Mandatory Pruning Rule**: This roadmap is strictly temporary and informational; it does NOT replace or override approved Specifications (Constitution Principle V). Whenever a vertical slice is completed and explicitly accepted, its entry MUST be immediately removed from this temporary roadmap section (recording only the actual delivered capability under `Completed`) so future readers and agents never misinterpret completed or provisional plan items as active scope. Once all listed slices are completed, remove this entire temporary roadmap section.

- **001 — Core Archival Vault, Access Control & Audit Foundation**: Standalone core vault with Super Admin / Group Admin / multi-group dynamic inheritance, folder hierarchy and approval workflow, unified `Read`/`Write` downward folder permissions, atomic integrity-verified upload, immutable versioning and download, deterministic ancestor-path auto-tagging and re-tagging, RTL/Jalali tabular user panel with tag/upload-metadata search, and complete immutable sensitive-data-free audit logging *(Clarified `spec.md` committed at `a62a154`; `plan.md` & design artifacts committed at `9731a57`; `tasks.md` generated & `/speckit.analyze` `F1`–`F6` resolved — awaiting final commit approval before `/speckit.implement`)*.
- **002 — Operational Productivity & Advanced Folder Governance**: Secure in-browser preview, reusable folder structure templates, bulk upload with shared metadata, folder-to-file metadata inheritance, structured Archive Code, soft delete/trash recovery, breaking inheritance and explicit deny overrides, controlled taxonomies, and duplicate-file handling policy *(Planned — not started)*.
- **003 — Authorized Full-Text Search & Operational Reporting**: Standalone (non-AI) authorized full-text content indexing and search, advanced audit dashboard and reporting, document register export, and operational notifications *(Planned — not started)*.
- **004 — Lifecycle Governance, Portable Backup/Recovery & Enterprise Controls**: Retention schedules, legal hold, controlled disposal, verifiable lock-in-free backup/recovery/export workflows, and supplementary enterprise controls (time-bound access, dynamic watermarks, document approval workflow, edit check-out locking, inter-document linking) *(Planned — not started)*.
- **005 — Formal External System & AI Box Integration Contracts**: Formal versioned external system and AI Box integration contracts supporting synchronous immediate operations and exclusively asynchronous event/heavy-processing pipelines (with AI-based content analysis and smart content tagging residing exclusively inside the separate AI Box) *(Planned — not started)*.

### Known Issues

- None

### Next Steps

1. Human review and explicit commit approval of `specs/001-core-archival-vault/tasks.md`, the `F1`–`F6` alignment updates (`contracts/openapi.yaml`, `data-model.md`, `plan.md`, `quickstart.md`), and this synchronized `PROJECT_STATE.md`.
2. After commit approval, start phased implementation via `/speckit.implement` (starting with Phase 1 only, stopping at each Human Approval Checkpoint).

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** فاز ۱ — تکمیل فهرست وظایف و ممیزی هم‌راستایی قابلیت ۰۰۱ (`001-core-archival-vault/tasks.md`، رفع کامل هر ۶ یافته `F1`–`F6` در `/speckit.analyze`)؛ در انتظار بازبینی نهایی و تأیید Commit پیش از `/speckit.implement`
- **آخرین به‌روزرسانی:** 2026-11-30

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

### تغییرات اخیر

- اجرای جریان کار `/speckit.tasks` روی شاخه `001-core-archival-vault` و تولید فایل `specs/001-core-archival-vault/tasks.md` (۷۳ وظیفه ترتیبی در ۸ فاز تدریجی همراه با تست‌های اجباری دامنه و رگرسیون، راستی‌آزمایی امنیت و ممیزی گیت ۴، همگام‌سازی `PROJECT_STATE.md` گیت ۵، و نقاط توقف تأیید صریح انسانی گیت ۳ در پایان هر فاز)
- درج صریح هر ۷ تصمیم فنی قطعی (جداسازی نقش DB مهاجرت از نقش کم‌دسترسی زمان اجرا و تریگرهای تغییرناپذیری `audit_logs`/`document_versions`، بوت‌استرپ تکرارپذیر و ممیزی‌شده Super Admin، عضویت خودکار و گارد حذف Group Admin، خطاهای قطعی ضدنشت `404` در برابر `403`، راستی‌آزمایی پیش‌پرواز SHA-256 دانلود، پشتیبانی دوتایی ISO/جلالی تاریخ سند، و گارد Fail-Closed توقف راه‌اندازی Dev/Test Local JWT Issuer در `APP_ENV=production`) به همراه جدول ردیابی کامل `FR-001` تا `FR-036` و ارجاعات دقیق فیلدهای `data-model.md` (۱۳ جدول / ۱۰۷ فیلد)
- انجام ممیزی فقط‌خواندنی `/speckit.analyze` و اعمال هدفمند هر ۶ اصلاح مصوب (`F1`–`F6` با وضعیت `CRITICAL = 0` و `HIGH = 0`): افزودن مسیر `PATCH /api/v1/admin/documents/{document_id}/move` و رویداد `DOCUMENT_MOVE` (`F1`)، جلوگیری از رگرسیون کاذب `system_tags` بین فازهای ۴/۵ و ۶ (`F2`)، شفاف‌سازی `۱۳ جدول در ۱۱ گروه اسکیما` در `T012`/`T013` (`F3`)، یکسان‌سازی سیاست `404` در برابر `403` و پوشش کامل `503 AuditUnavailableError` روی تمام ۳۰ مسیر / ۳۷ عملیات OpenAPI (`F4`)، هم‌ترازی درخت فایل‌های `plan.md` و افزودن تست مسیر `BACKGROUND_WORKER` در `T028` (`F5`)، و افزودن یادداشت ترتیب FK متقابل در `T013` و بررسی زمان پاسخ کمتر از ۵ ثانیه در `T072` (`F6`)
- همگام‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی و فارسی) با وضعیت آمادگی پیش از پیاده‌سازی قابلیت ۰۰۱

### نقشه راه موقت برش‌های عمودی (غیرالزام‌آور)

> **قاعده چرخه عمر و هرس اجباری (Mandatory Pruning Rule)**: این نقشه راه کاملاً موقت و صرفاً اطلاع‌رسانی است و به هیچ عنوان جایگزین Specificationهای تأییدشده یا مقدم بر آن‌ها نیست (اصل پنجم قانون اساسی). هر زمان یک برش عمودی تکمیل و به‌صراحت پذیرفته شود، ردیف مربوط به آن باید فوراً از این بخش نقشه راه موقت حذف شود (و صرفاً قابلیت واقعی تحویل‌شده در بخش «موارد تکمیل‌شده» ثبت گردد) تا خوانندگان و عامل‌های بعدی هرگز موارد تکمیل‌شده یا پیشنهادی را به‌عنوان دامنه فعال تلقی نکنند. پس از تکمیل تمامی برش‌های فهرست‌شده، کل این بخش نقشه راه موقت باید حذف شود.

- **۰۰۱ — هسته مخزن آرشیو، کنترل دسترسی و زیرساخت ممیزی**: هسته مستقل با مدیریت کاربران، گروه‌ها، نقش‌های Super Admin و Group Admin و ارث‌بری پویای چندگروهی، سلسله‌مراتب پوشه‌ها و فرآیند درخواست ایجاد پوشه، مجوزهای دوسطحی یکپارچه `Read`/`Write` با ارث‌بری روبه‌پایین، بارگذاری اتمی همراه با راستی‌آزمایی یکپارچگی، نسخه‌بندی تغییرناپذیر و دانلود، برچسب‌گذاری خودکار سلسله‌مراتبی و بازمحاسبه خودکار، پنل جدولی فارسی/شمسی با جست‌وجو روی تگ‌ها و فراداده‌های بارگذاری، و ثبت کامل و تغییرناپذیر Audit Log بدون اطلاعات حساس *(مشخصات `spec.md` در `a62a154` و طرح فنی `plan.md` در `9731a57` ثبت شدند؛ `tasks.md` تدوین و هر ۶ یافته `/speckit.analyze` (`F1`–`F6`) برطرف شد — در انتظار تأیید نهایی Commit پیش از `/speckit.implement`)*.
- **۰۰۲ — بهره‌وری عملیاتی و حاکمیت پیشرفته پوشه‌ها**: پیش‌نمایش امن درون‌مرورگر، قالب‌های ساختار پوشه قابل استفاده مجدد، بارگذاری دسته‌ای با فراداده مشترک، ارث‌بری فراداده از پوشه به فایل، کد بایگانی ساختاریافته، حذف نرم و بازیابی از سطل زباله، شکستن ارث‌بری و قواعد منع صریح (Explicit Deny)، واژگان کنترل‌شده، و سیاست مدیریت فایل‌های تکراری *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۳ — جست‌وجوی تمام‌متن مجاز و گزارش‌گیری عملیاتی**: نمایه‌سازی و جست‌وجوی تمام‌متن مجاز (مستقل و بدون هوش مصنوعی)، داشبورد پیشرفته ممیزی و گزارش‌گیری، خروجی دفتر ثبت اسناد، و اعلان‌های عملیاتی *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۴ — حاکمیت چرخه عمر، پشتیبان‌گیری/بازیابی انتقال‌پذیر و کنترل‌های سازمانی**: زمان‌بندی‌های نگهداری، توقف حقوقی (Legal Hold)، امحای کنترل‌شده، فرآیندهای پشتیبان‌گیری، بازیابی و برون‌بری قابل راستی‌آزمایی و بدون قفل‌شدگی داده، و کنترل‌های تکمیلی سازمانی (دسترسی زمان‌دار، واترمارک پویا، گردش کار تأیید سند، قفل ویرایش Check-out و پیوند بین اسناد) *(برنامه‌ریزی‌شده — شروع نشده)*.
- **۰۰۵ — قراردادهای رسمی تعامل با سامانه‌های بیرونی و جعبه هوش مصنوعی (AI Box)**: قراردادهای رسمی و نسخه‌بندی‌شده تعامل با سامانه‌های خارجی و جعبه هوش مصنوعی با پشتیبانی از عملیات فوری همگام و جریان‌های تبادل رویداد و پردازش سنگین منحصراً ناهمگام (تحلیل محتوا و برچسب‌گذاری هوشمند مبتنی بر هوش مصنوعی منحصراً در جعبه هوش مصنوعی مجزا قرار می‌گیرد) *(برنامه‌ریزی‌شده — شروع نشده)*.

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح انسانی روی `specs/001-core-archival-vault/tasks.md`، اصلاحات هم‌راستاسازی `F1`–`F6` (`contracts/openapi.yaml`، `data-model.md`، `plan.md`، `quickstart.md`) و این نسخه همگام‌شده `PROJECT_STATE.md` جهت ثبت Commit.
2. پس از تأیید Commit، آغاز پیاده‌سازی مرحله‌ای با `/speckit.implement` (شروع صرفاً از فاز ۱ و توقف در هر نقطه تأیید انسانی).
