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
- **Current Phase:** Phase 0 Complete — Constitution `v1.1.0` ratified and templates aligned; ready for Phase 0 baseline commit and Phase 1 (`/speckit.specify`)
- **Last Updated:** 2026-11-28

### Completed

- Configured persistent WSL DNS and verified GitHub connectivity
- Created WSL project directory and Python `.venv`
- Installed `uv` and `specify-cli`
- Initialized `.specify/` and `.agents/` workspace structure for Antigravity
- Authored and ratified the bilingual (English / Persian), 100% tech-agnostic Project Constitution (`v1.1.0`) in `.specify/memory/constitution.md` covering all 7 core principles, quality gates, and governance rules
- Removed stray untracked files (`Write-Host`, `where.exe`) from the repository root
- Aligned `.specify/templates/tasks-template.md` with Constitution `v1.1.0` (mandatory scope & regression tests, explicit project-owner human approval checkpoints per increment/phase, Security & Audit Verification checks, and per-commit documentation/`PROJECT_STATE.md` sync)

### Recent Changes

- Applied `v1.0.1` clarification to Principle II (logical isolation and independent operation across English and Persian texts)
- Applied `v1.1.0` MINOR amendments to `.specify/memory/constitution.md` (no hardcoded secrets in Principle IV & Gate 4, explicit human approval gate per increment in Principle VI & Gate 3, Artifact Language Policy under Governance, 4-space nested sub-bullet formatting fix, removal of temporary `Sync Impact Report` HTML comment, and metadata update to `v1.1.0` / `Last Amended: 2026-11-28`)
- Removed stray untracked files (`Write-Host`, `where.exe`) from the repository root
- Updated `.specify/templates/tasks-template.md` (100% technology-agnostic English) to enforce Constitution `v1.1.0` Gates 3, 4, and 5 across all phases while preserving Spec Kit task ID and placeholder conventions
- Finalized `PROJECT_STATE.md` (English / Persian) for Phase 0 completion and baseline commit readiness

### Known Issues

- None

### Next Steps

1. Review and explicitly approve the Phase 0 baseline commit (Constitution `v1.1.0`, aligned `.specify/templates/tasks-template.md`, Spec Kit workspace setup, and synchronized `PROJECT_STATE.md`).
2. After baseline commit approval, enter Phase 1 and author the first feature specification via `/speckit.specify` (in English per Governance Artifact Language Policy).

---

## فارسی

### نمای کلی

- **پروژه:** Archive-Documents (سامانه مستقل و سازمانی آرشیو اسناد)
- **روش‌شناسی:** توسعه مبتنی بر مشخصات سخت‌گیرانه (Strict SDD) با GitHub Spec Kit
- **اصل معماری:** جعبه آرشیو مستقل (Standalone Archive Box) — هسته اختصاصی کاملاً مستقل، داده و زیرساخت ایزوله منطقی با اداره مستقل، ارتباط صرفاً قراردادی با سامانه‌های خارجی و هوش مصنوعی، و حاکمیت ۱۰۰٪ مستقل از تکنولوژی
- **فاز فعلی:** تکمیل فاز ۰ — قانون اساسی نسخه `v1.1.0` تصویب و قالب‌ها هم‌راستا شدند؛ آماده برای ثبت Commit پایه فاز ۰ و ورود به فاز ۱ (`/speckit.specify`)
- **آخرین به‌روزرسانی:** 2026-11-28

### موارد تکمیل‌شده

- پیکربندی پایدار DNS در محیط WSL و راستی‌آزمایی اتصال به GitHub
- ایجاد پوشه پروژه در WSL و محیط مجازی Python (`.venv`)
- نصب ابزارهای `uv` و `specify-cli`
- مقداردهی اولیه ساختار `.specify/` و `.agents/` برای Antigravity
- تدوین و تصویب قانون اساسی دوزبانه (انگلیسی / فارسی) و ۱۰۰٪ مستقل از تکنولوژی پروژه (`v1.1.0`) در `.specify/memory/constitution.md` شامل هر ۷ اصل بنیادین، گیت‌های کیفیت و قواعد حاکمیتی
- حذف فایل‌های اضافی و ردیابی‌نشده (`Write-Host` و `where.exe`) از ریشه مخزن
- هم‌راستاسازی `.specify/templates/tasks-template.md` با قانون اساسی `v1.1.0` (تست‌های اجباری متناسب با دامنه و رگرسیون، نقاط کنترل تأیید صریح مالک پروژه/انسان در پایان هر گام و فاز، راستی‌آزمایی امنیت و ممیزی، و همگام‌سازی مستندات و `PROJECT_STATE.md` پیش از هر Commit)

### تغییرات اخیر

- اعمال اصلاح `v1.0.1` در اصل دوم (شفاف‌سازی ایزوله‌سازی منطقی و اداره مستقل در هر دو متن انگلیسی و فارسی)
- اعمال اصلاحات MINOR نسخه `v1.1.0` در `.specify/memory/constitution.md` (ممنوعیت اسرار کدگذاری‌شده در اصل چهارم و گیت ۴، گیت تأیید صریح انسانی در هر گام در اصل ششم و گیت ۳، سیاست زبان اسناد در بخش Governance، اصلاح تورفتگی ۴-فاصله‌ای زیرموارد نسخه‌گذاری، حذف کامنت موقت `Sync Impact Report`، و به‌روزرسانی فراداده به `v1.1.0` / `Last Amended: 2026-11-28`)
- حذف فایل‌های اضافی ردیابی‌نشده (`Write-Host` و `where.exe`) از ریشه مخزن
- به‌روزرسانی `.specify/templates/tasks-template.md` (انگلیسی و ۱۰۰٪ مستقل از تکنولوژی) جهت اعمال گیت‌های ۳، ۴ و ۵ قانون اساسی `v1.1.0` در تمامی فازها با حفظ کامل قالب شناسه وظایف و Placeholderهای Spec Kit
- نهایی‌سازی دوزبانه `PROJECT_STATE.md` (انگلیسی / فارسی) برای تکمیل فاز ۰ و آمادگی ثبت Commit پایه

### مشکلات شناخته‌شده

- موردی وجود ندارد

### مراحل بعدی

1. بازبینی و تأیید صریح Commit پایه فاز ۰ (قانون اساسی `v1.1.0`، قالب هم‌راستاشده `.specify/templates/tasks-template.md`، پیکربندی فضای کاری Spec Kit و فایل همگام‌شده `PROJECT_STATE.md`).
2. پس از تأیید Commit پایه، ورود به فاز ۱ و تدوین مشخصات اولین قابلیت از طریق `/speckit.specify` (به زبان انگلیسی مطابق سیاست زبان اسناد در بخش Governance).
