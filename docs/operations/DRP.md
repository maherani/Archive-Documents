# طرح بازیابی پس از بحران پایلوت عملیاتی (Disaster Recovery Plan — DRP)

**سامانه**: Archive-Documents (خزانه آرشیو اسناد)  
**نسخه خط پایه (Baseline)**: کامیت پایدار `6e9fa2b` روی شاخه `002-vault-ui-redesign`  
**سرِ اسکیمای پایگاه داده (Alembic Head)**: `0004_username_password_auth (head)`  
**قرارداد عمومی API (قفل‌شده)**: `30 paths / 37 operations`  
**شواهد تجربی مبنا**: گزارش تمرین بازیابی ایزوله (`specs/002-vault-ui-redesign/slice-11-production-pilot-ops/restore-drill-report.md` — `Drill ID: 10b6b4f7`، `0%` اتلاف داده)  
**اسناد مکمل**: [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md) · [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) · [PILOT_READINESS_CHECKLIST.md](./PILOT_READINESS_CHECKLIST.md) · [scripts/ops/README.md](../../scripts/ops/README.md)

---

## بخش ۱ — اهداف بازیابی مصوب فاز پایلوت (`RPO` و `RTO`)

### ۱.۱ هدف نقطه بازیابی (`RPO` — حداکثر پنجره اتلاف داده قابل‌قبول)

- **سطح استاندارد مصوب فاز پایلوت (`Q2`)**: **`RPO <= 24` ساعت**  
  مبتنی بر اجرای خودکار پشتیبان‌گیری شبانه هماهنگ (`Nightly Quiesced Maintenance Snapshot` با توقف کوتاه ~۱۵–۳۰ ثانیه‌ای `backend`)، رمزنگاری استاندارد با `OpenSSL` (`aes-256-cbc -pbkdf2 -iter 600000 -salt`) و انتقال امن خارج از سرور با `SSH`/`rsync` همراه با راستی‌آزمایی `SHA256SUMS`، به علاوه **بکاپ اجباری پیش از هر ارتقا یا تغییر اسکیما**.
- **گزینه فشرده‌سازی بدون تغییر معماری (در صورت افزایش حجم ثبت سند در پایلوت)**: قابل کاهش به **`RPO <= 4–6` ساعت** صرفاً با افزایش نوبت اجرای همان اسکریپت بکاپ در ساعات کم‌تردد.

### ۱.۲ اهداف زمان بازیابی (`RTO` — حداکثر زمان بازگردانی سرویس)

| سطح بازیابی | دامنه و نوع رخداد | هدف `RPO` | هدف `RTO` | مسیر اصلی بازیابی |
| :--- | :--- | :---: | :---: | :--- |
| **Tier A** | خرابی یک کانتینر/سرویس (`backend`، `frontend`، `nginx`) | `0` (بدون اتلاف داده) | **`<= 15 دقیقه`** | بررسی لاگ + راه‌اندازی مجدد/بازسازی کانتینر + `/api/v1/health` و `Smoke Test` |
| **Tier B** | اشباع فضای دیسک (`ENOSPC`) یا نقص پس از ارتقا/استقرار | `0` (بازگشت کدی) یا بکاپ پیش از ارتقا | **`<= 30–60 دقیقه`** | پاک‌سازی ایمن فضا و توسعه دیسک **یا** اجرای `Rollback` شاخه A / شاخه B |
| **Tier C** | خطای پایگاه داده، فساد داده، اختلال نقش‌ها یا ممیزی Fail-Closed (`503 AUDIT_UNAVAILABLE`) | `<= 24 ساعت` (یا بکاپ پیش از تغییر) | **`<= 60 دقیقه`** | اصلاح مجوز/قفل یا بازسازی تمیز DB (`init-roles.sql`) + `pg_restore` + همگام‌سازی `blobs/` + راستی‌آزمایی `SHA-256` |
| **Tier D** | از دست رفتن کامل گره / سرور عملیاتی (`Total Host Loss`) | `<= 24 ساعت` (بسته رمزنگاری‌شده خارج از سرور) | **`<= 4 ساعت`** | آماده‌سازی میزبان لینوکس تازه + استقرار `6e9fa2b` + فایروال `:8080` + رمزگشایی و بازیابی کامل از بکاپ خارج از سرور |

### ۱.۳ پشتوانه تجربی زمان‌سنجی از `Isolated Restore Drill` (`Drill ID: 10b6b4f7`)

در فاز ۳ برش ۱۱، فرآیند کامل بکاپ، رمزنگاری و بازیابی روی کانتینرهای ایزوله موقت (بدون تماس با محیط زنده) اجرا و زمان‌سنجی شد:
- **زمان بکاپ هماهنگ + `manifest.json` + `SHA256SUMS` + رمزنگاری `OpenSSL` (`600,000` تکرار PBKDF2)**: **`0.357` ثانیه**
- **زمان بالاآوردن `postgres:16-alpine` تمیز با `init-roles.sql` + رمزگشایی `OpenSSL` + بررسی چک‌سام + `pg_restore` + استخراج `blobs/` و بازسازی `staging/`**: **`2.619` ثانیه**
- **نتیجه صحت‌سنجی**: `100%` تطابق در `14/14` جدول، `4/4` فایل نسخه بدون خطا، `4/4` دانلود زنده تاییدشده با `X-Content-SHA256`، `0004_username_password_auth (head)` و `4/4` تأیید `SQLSTATE 42501` تحت هر دو نقش `archive_runtime` و `archive_migrator`.

> در سرور پایلوت واقعی، زمان انتقال و استخراج `blobs/` متناسب با حجم کل اسناد و سرعت دیسک افزایش می‌یابد؛ این اندازه‌گیری تجربی نشان می‌دهد سربار متادیتا، رمزنگاری و مقداردهی سامانه در حد چند ثانیه است و حاشیه اطمینان بالایی درون اهداف `RTO` پایلوت ایجاد می‌کند.

---

## بخش ۲ — نقش‌های مدیریت بحران، زنجیره ارجاع و ماتریس شدت رخداد

### ۲.۱ نقش‌ها و مسئولیت‌ها در زمان بحران

| نقش | مسئولیت کلیدی در بحران |
| :--- | :--- |
| **فرمانده حادثه (`Incident Commander`)** | اعلام سطح شدت (`SEV`)، هماهنگی تصمیم توقف/بازگشت سرویس، ثبت خط زمانی (Timeline) و صدور مجوز بازگشایی دسترسی کاربران پس از تکمیل چک‌لیست پایان حادثه |
| **راهبر زیرساخت و پایگاه داده (`DevOps / SysAdmin`)** | اجرای فنی گام‌های مهار، عیب‌یابی، بازیابی بکاپ، بررسی فایروال (`DOCKER-USER` / `ufw`) و اجرای آزمون‌های فنی پس از بازیابی |
| **مدیر ارشد سامانه آرشیو (`Super Admin`)** | دسترسی به نسخه پشتیبان کلید رمزنگاری آفلاین در صورت نابودی سرور (در تعامل با سیاست نگهداری کلید)، تأیید صحت دسترسی‌ها و بررسی گزارش ممیزی پس از بازگشت سرویس |
| **سرپرست پایلوت (`Pilot Lead`)** | اطلاع‌رسانی کنترل‌شده به کاربران محدود پایلوت درباره پنجره تعمیرات/بازیابی و ثبت گزارش پس از رخداد |

### ۲.۲ ماتریس شدت رخداد و زنجیره ارجاع (`Escalation`)

| سطح شدت | مصداق‌های نمونه | زمان واکنش اولیه | تناوب به‌روزرسانی | ارجاع اجباری |
| :--- | :--- | :---: | :---: | :--- |
| **`SEV-1` (بحرانی)** | از دست رفتن کامل سرور، فساد پایگاه داده، رخداد `500 INTEGRITY_VERIFICATION_FAILED`، نقض ایزوله‌سازی شبکه یا نشت دسترسی | فوری (`<= 10 دقیقه`) | هر `30 دقیقه` | فرمانده حادثه + راهبر زیرساخت + Super Admin + سرپرست پایلوت |
| **`SEV-2` (بالا)** | بروز `503 AUDIT_UNAVAILABLE`، پر شدن دیسک (`ENOSPC`)، قطع کامل دسترسی پایلوت یا شکست استقرار جدید | `<= 15 دقیقه` | هر `30–60 دقیقه` | فرمانده حادثه + راهبر زیرساخت + سرپرست پایلوت |
| **`SEV-3` (متوسط)** | ری‌استارت منفرد کانتینر با بازیابی سریع، هشدار دیسک `75%–84%`، افزایش غیرعادی `429 RATE_LIMITED` | `<= 60 دقیقه` | در پایان بررسی | راهبر زیرساخت (ثبت در لاگ عملیات پایلوت) |

---

## بخش ۳ — قواعد غیرقابل‌تخطی حفاظت از ممیزی Fail-Closed و یکپارچگی داده

در هر شرایط اضطراری و تحت هر فشاری برای بازگرداندن سریع سرویس، رعایت **چهار خط قرمز زیر غیرقابل‌تخطی است**:

1. **ممنوعیت مطلق دست‌کاری یا پاک‌سازی `audit_logs` و `document_versions`**: هرگز در زمان پر شدن دیسک یا خطای `503 AUDIT_UNAVAILABLE` فرمان‌های `TRUNCATE` یا `DELETE` را روی `audit_logs` یا `document_versions` اجرا نکنید و تریگرهای `trg_audit_logs_immutable` / `trg_document_versions_immutable` (`SQLSTATE 42501`) را غیرفعال یا حذف ننمایید. توقف عملیات با `503 AUDIT_UNAVAILABLE` رفتار امنیتی طراحی‌شده سامانه برای جلوگیری از اجرای عملیات ثبت‌نشده است.
2. **ممنوعیت مطلق اجرای `docker compose down -v`**: پرچم `-v` هر دو حجم پایدار `postgres_data` و `vault_blob_storage` را بدون بازگشت حذف می‌کند.
3. **ممنوعیت مطلق تنزل وضعیت امنیتی**: هرگز برای رفع سریع خطا، `APP_ENV=development` یا `DEV_JWT_ISSUER_ENABLED=true` تنظیم نکنید، پورت `5432` را روی میزبان منتشر نسازید و قوانین فایروال `:8080` (`DOCKER-USER` / `ufw`) را برندارید.
4. **حفظ شواهد در خطای یکپارچگی (`500 INTEGRITY_VERIFICATION_FAILED`)**: پیش از بازگردانی فایل سالم از بکاپ، شناسه `X-Request-ID`، لاگ `backend` و خطاهای دیسک سیستم‌عامل (`dmesg`) را ذخیره کنید و روی فایل معیوب بدون بررسی علت ریشه‌ای بازنویسی نکنید.

---

## بخش ۴ — دستورالعمل‌های واکنش و بازیابی برای ۵ سناریوی اجباری بحران

در تمام فرمان‌های زیر، `COMPOSE` معادل `docker compose --env-file deploy/.env -f deploy/docker-compose.yml` از ریشه مخزن `Archive-Documents` است.

---

### سناریوی ۱ — خرابی یا توقف کانتینر/سرویس (`backend`، `frontend`، `nginx` یا `postgres`)

- **۱. تشخیص و نشانه‌ها**:
  - خروجی `docker compose ... ps` وضعیت `Exited`، `Restarting` یا `unhealthy` را برای یک یا چند کانتینر نشان می‌دهد.
  - درخواست `GET /api/v1/health` کد `502`/`503`/`504` یا عدم پاسخ برمی‌گرداند.
- **۲. شدت و هدف بازیابی**: `SEV-2` (یا `SEV-3` در ری‌استارت منفرد) | **Tier A** | `RPO = 0` | **`RTO <= 15 دقیقه`**.
- **۳. مهار فوری**:
  - پیش از راه‌اندازی مجدد، لاگ‌های آخرین لحظات کانتینر معیوب را در مسیر موقت خارج از مخزن ذخیره کنید تا علت ریشه‌ای (مانند `OOMKilled`، خطای پیکربندی یا قطع موقت) ثبت شود.
- **۴. گام‌های بازیابی**:

```bash
cd /path/to/Archive-Documents
COMPOSE="docker compose --env-file deploy/.env -f deploy/docker-compose.yml"

# ۱. بررسی وضعیت سرویس‌ها و ثبت شواهد لاگ (خارج از مخزن)
${COMPOSE} ps
INC_DIR="/tmp/archive-inc-$(date -u +%Y%m%d_%H%M%S)"
mkdir -p "${INC_DIR}" && chmod 0700 "${INC_DIR}"
${COMPOSE} logs --tail=300 backend nginx frontend postgres > "${INC_DIR}/containers.log"
docker inspect --format '{{.Name}} OOM={{.State.OOMKilled}} Exit={{.State.ExitCode}}' \
  $(${COMPOSE} ps -aq) > "${INC_DIR}/inspect.txt"

# ۲. اطمینان از سلامت postgres و راه‌اندازی مجدد سرویس آسیب‌دیده (بدون دست‌زدن به حجم‌ها)
${COMPOSE} up -d postgres
until ${COMPOSE} exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; do sleep 1; done

# ۳. راه‌اندازی مجدد لایه برنامه به ترتیب (در محیط آفلاین با --no-build)
${COMPOSE} up -d --no-build backend
${COMPOSE} up -d --no-build frontend
${COMPOSE} up -d --no-build nginx
```

- **۵. راستی‌آزمایی اجباری**:
  - `${COMPOSE} ps` هر `4` سرویس را `Up` (و `postgres` را `healthy`) نمایش دهد.
  - `curl -fsS http://127.0.0.1:8080/api/v1/health` خروجی `200 {"status":"ok"}` دهد.
  - اجرای بررسی هدرهای `GET /` و `401` روی `/api/v1/folders/tree` مطابق بخش ۵.۲ [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md).

---

### سناریوی ۲ — پر شدن دیسک یا اشباع فضای ذخیره‌سازی (`ENOSPC` روی میزبان، `postgres_data` یا `vault_blob_storage`)

- **۱. تشخیص و نشانه‌ها**:
  - `df -h` یا `df -i` مصرف `>= 90%` تا `100%` فضا یا inode را روی پارتیشن سیستم‌عامل، `/var/lib/docker` یا مسیر حجم‌های پایدار نشان می‌دهد.
  - بروز خطاهای `No space left on device` (`ENOSPC`) در لاگ‌های `postgres` یا `backend`، شکست بارگذاری اسناد، و **بروز فوری `503 AUDIT_UNAVAILABLE`** به دلیل ناتوانی PostgreSQL در ثبت رکورد جدید در `audit_logs`.
- **۲. شدت و هدف بازیابی**: `SEV-2` (در صورت قطع کامل سرویس) | **Tier B** | `RPO = 0` | **`RTO <= 30–60 دقیقه`**.
- **۳. مهار فوری**:
  - **تأکید قاطع**: **هرگز** برای آزادسازی فضا، `audit_logs` یا `document_versions` را پاک یا `TRUNCATE` نکنید، تریگرهای `42501` را غیرفعال نسازید و فایل‌های داخل `/var/lib/archive-vault/blobs/` را به‌صورت دستی حذف ننمایید!
  - برای جلوگیری از ایجاد آپلودهای نیمه‌تمام جدید و حفظ آرامش سیستم هنگام آزادسازی فضا، کانتینر `nginx` و سپس `backend` را به‌طور موقت متوقف کنید.
- **۴. گام‌های بازیابی**:

```bash
cd /path/to/Archive-Documents
COMPOSE="docker compose --env-file deploy/.env -f deploy/docker-compose.yml"

# ۱. تشخیص دقیق پارتیشن پرشده و سهم اجزای Docker
df -h
df -i
docker system df

# ۲. توقف موقت ترافیک و نوشتن برنامه (postgres دست‌نخورده و بدون حذف حجم)
${COMPOSE} stop nginx backend

# ۳. آزادسازی ایمن فضاهای غیرآرشیوی (بدون کوچک‌ترین تماس با postgres_data یا blobs/)
# الف) پاک‌سازی فایل‌های موقت سرگردان در staging/ (چون backend متوقف است، هیچ آپلود فعالی در جریان نیست)
${COMPOSE} run --rm --no-deps -T --entrypoint "" backend \
  find /var/lib/archive-vault/staging -type f -name '*.tmp' -delete

# ب) پاک‌سازی ایمیج‌های بلااستفاده و کش ساخت Docker (هرگز volume prune اجرا نکنید!)
docker builder prune -f
docker image prune -f

# ج) پاک‌سازی بکاپ‌های محلی منقضی‌شده در /var/backups/archive-documents صرفاً پس از اطمینان از وجود نسخه تاییدشده روی سرور ثانویه/NAS
# و پاک‌سازی لاگ‌های چرخشی قدیمی سیستم‌عامل (مثلاً journalctl --vacuum-time=7d)

# ۴. در صورت اشباع واقعی ظرفیت اسناد/دیتابیس: توسعه دیسک/پارتیشن میزبان (LVM / افزودن دیسک جدید) پیش از شروع مجدد

# ۵. اطمینان از رسیدن مصرف دیسک به زیر 80% و راه‌اندازی مجدد سرویس‌ها
df -h
${COMPOSE} up -d postgres
until ${COMPOSE} exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; do sleep 1; done
${COMPOSE} start backend nginx
```

- **۵. راستی‌آزمایی اجباری**:
  - مصرف دیسک روی همه پارتیشن‌ها `< 80%` باشد.
  - `GET /api/v1/health` پاسخ `200 {"status":"ok"}` دهد.
  - یک درخواست ورود و یک عملیات عادی با موفقیت ثبت شود و هیچ خطای `503 AUDIT_UNAVAILABLE` در لاگ جدید دیده نشود.
  - تأیید فعال بودن تریگرهای `42501` و دست‌نخوردن رکوردهای `audit_logs`.

---

### سناریوی ۳ — خطای پایگاه داده، فساد داده، خرابی نقش‌ها یا اختلال ممیزی Fail-Closed (`503 AUDIT_UNAVAILABLE`)

- **۱. تشخیص و نشانه‌ها**:
  - پاسخ `503 AUDIT_UNAVAILABLE` روی درخواست‌های API یا `503 DEPENDENCY_UNAVAILABLE` روی `/api/v1/health`.
  - خطاهای اتصال، خطای مجوز نقش `archive_runtime` (`permission denied for table audit_logs`)، قفل‌های طولانی مسدودکننده، یا پیام‌های فساد صفحه/WAL در لاگ `postgres`.
- **۲. شدت و هدف بازیابی**: `SEV-1` (در فساد داده) یا `SEV-2` (در خطای مجوز/قفل) | **Tier C** | `RPO <= 24 ساعت` (یا بکاپ پیش از تغییر) | **`RTO <= 60 دقیقه`**.
- **۳. مهار فوری**:
  - ترافیک کاربران را متوقف کنید (`${COMPOSE} stop nginx backend`) تا خطاها تشدید نشوند و شواهد لاگ `postgres` و `backend` را ذخیره کنید.
  - تصمیم‌گیری تشخیصی بین **مسیر ۳-الف (خرابی قابل‌اصلاح مجوز/قفل بدون فساد داده)** و **مسیر ۳-ب (فساد پایگاه داده یا ناهماهنگی غیرقابل‌ترمیم)**.
- **۴. گام‌های بازیابی**:

**مسیر ۳-الف — بررسی و اصلاح قفل/مجوز نقش‌ها (بدون از دست رفتن هیچ داده جدیدی):**

```bash
cd /path/to/Archive-Documents
COMPOSE="docker compose --env-file deploy/.env -f deploy/docker-compose.yml"

# ۱. بررسی وضعیت سلامت postgres و کوئری‌های قفل‌شده
${COMPOSE} logs --tail=200 postgres
${COMPOSE} exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pid, usename, state, wait_event_type, left(query, 80) FROM pg_stat_activity WHERE datname = current_database();"'

# ۲. در صورت بروز خطای مجوز نقش archive_runtime (مثلاً پس از تغییر دستی ناخواسته):
# اجرای Idempotent اسکریپت رسمی init-roles.sql (بدون حذف داده یا دستکاری تریگرها)
${COMPOSE} exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/init-roles.sql'

# ۳. بررسی سلامت alembic و بازگرداندن سرویس‌ها
${COMPOSE} run --rm --no-deps -T backend alembic current
${COMPOSE} start backend nginx
```

**مسیر ۳-ب — فساد پایگاه داده یا خرابی غیرقابل‌ترمیم (بازیابی کامل هماهنگ روی هدف تمیز):**
1. آخرین بسته بکاپ هماهنگ معتبر (`archive_bundle_<TS>.tar.gz.enc` و `SHA256SUMS`) را از مسیر محلی یا سرور ثانویه/NAS بازیابی کنید.
2. اسکریپت خودکار `./scripts/ops/restore.sh --bundle "<BUNDLE_DIR>" --key-file /etc/archive-documents-keys/backup.passphrase --yes-i-understand-clean-target --recreate-db` (یا گام‌های دستی **بخش ۶** در [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md)) را اجرا نمایید تا راستی‌آزمایی `SHA256SUMS`، رمزگشایی `OpenSSL`، بازسازی تمیز با `init-roles.sql`، `pg_restore --exit-on-error`، بازگردانی `blobs/` + `staging/` با مالکیت `10001:10001` (`0700`/`0640`) و آزمون‌های `100%` یکپارچگی و `42501` به‌صورت کامل اجرا شوند.

- **۵. راستی‌آزمایی اجباری**:
  - تکمیل هر `5` آزمون بخش ۶ گام ۵ در [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md): `alembic current == 0004_username_password_auth (head)`، برابری `100%` ردیف‌های `14` جدول با `manifest.json`، راستی‌آزمایی `SHA-256` همه `document_versions.storage_key` (`0` گم‌شده، `0` خراب)، سلامت `/api/v1/health` (`200`)، دانلود زنده با `X-Content-SHA256`، و تأیید `SQLSTATE 42501` تحت هر دو نقش `archive_migrator` و `archive_runtime`.

---

### سناریوی ۴ — نقص پس از به‌روزرسانی / استقرار نسخه جدید

- **۱. تشخیص و نشانه‌ها**:
  - شکست هر یک از آزمون‌های `Smoke Test` پس از استقرار، افزایش خطاهای `500`/`503`، عدم بالا آمدن `backend` (مثلاً `SecurityConfigurationError`)، یا مشاهده نقص عملکردی در جریان کار پایلوت بلافاصله پس از ارتقا.
- **۲. شدت و هدف بازیابی**: `SEV-2` | **Tier B** | `RPO = 0` (شاخه A) یا نقطه بکاپ اجباری پیش از ارتقا (شاخه B) | **`RTO <= 30–60 دقیقه`**.
- **۳. مهار فوری**:
  - بلافاصله ترافیک کاربران را متوقف کنید (`${COMPOSE} stop nginx frontend backend`) و لاگ‌های نسخه معیوب را برای تیم توسعه ذخیره نمایید.
  - وضعیت سرِ مایگریشن (`alembic current`) را بررسی کنید تا شاخه دقیق Rollback مشخص شود.
- **۴. گام‌های بازیابی**:
  - **شاخه A — ارتقا بدون مایگریشن Alembic جدید (`SCHEMA_CHANGED=false`)**:
    - فرمان خودکار `./scripts/ops/upgrade.sh --rollback-branch-a --to-ref <STABLE_REF>` (به همراه `--offline` در سرور ایزوله؛ یا گام‌های دستی **بخش ۷.۲** در [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md)) را اجرا کنید تا مخزن به کامیت پایدار قبلی برگردد، سرویس‌های `backend`، `frontend`، `nginx` بدون هیچ دست‌کاری روی حجم‌های `postgres_data` و `vault_blob_storage` بالا بیایند و `smoke-check.sh` اجرا شود.
  - **شاخه B — ارتقا همراه با مایگریشن Alembic جدید یا تغییر داده (`SCHEMA_CHANGED=true`)**:
    - از اجرای کورکورانه `alembic downgrade` روی دیتابیس دارای تریگرهای `42501` خودداری کنید.
    - دقیقاً فرمان هدایت‌شده ثبت‌شده در ژورنال ارتقا (`git checkout <STABLE_REF>` و سپس `./scripts/ops/restore.sh --bundle "<PRE_UPGRADE_BUNDLE_DIR>" --key-file /etc/archive-documents-keys/backup.passphrase --yes-i-understand-clean-target --recreate-db`) یا گام‌های دستی **بخش ۷.۳** [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md) و **بخش ۶** [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) را با استفاده از **بکاپ اجباری پیش از ارتقا** اجرا کنید.
- **۵. راستی‌آزمایی اجباری**:
  - اجرای `./scripts/ops/smoke-check.sh --verify-auth-denial --verify-immutability` به همراه آزمون ورود و دانلود راستی‌آزمایی‌شده با `X-Content-SHA256` و تأیید `alembic current == alembic heads` و `SQLSTATE 42501`.

---

### سناریوی ۵ — از دست رفتن کامل گره / سرور عملیاتی (`Total Host / Server Loss`)

- **۱. تشخیص و نشانه‌ها**:
  - خرابی کامل سخت‌افزار، سیستم‌عامل، آرایه دیسک یا از دسترس خارج شدن غیرقابل‌بازگشت سرور اصلی پایلوت.
- **۲. شدت و هدف بازیابی**: **`SEV-1`** | **Tier D** | **`RPO <= 24 ساعت`** (آخرین بسته رمزنگاری‌شده منتقل‌شده به سرور ثانویه/NAS) | **`RTO <= 4 ساعت`**.
- **۳. مهار فوری**:
  - اعلام وضعیت `SEV-1` توسط فرمانده حادثه، اطلاع‌رسانی به سرپرست پایلوت جهت تعلیق موقت دسترسی کاربران تا بازگشت سرویس روی میزبان جایگزین، و تأیید دسترسی به دو دارایی حیاتی مجزا (`Q3`):
    1. آخرین بسته بکاپ رمزنگاری‌شده (`archive_bundle_<TS>.tar.gz.enc` + `SHA256SUMS`) روی سرور ثانویه یا NAS داخلی؛
    2. نسخه آفلاین کلید رمزنگاری `OpenSSL` نگهداری‌شده خارج از سرور اصلی و خارج از سرور بکاپ.
- **۴. گام‌های بازیابی روی سرور لینوکس تازه**:
  1. **آماده‌سازی میزبان جدید**: نصب سیستم‌عامل لینوکس ۶۴ بیتی، `Docker Engine`، `Docker Compose v2`، `openssl`، `rsync`/`ssh`، همگام‌سازی ساعت (NTP داخلی) و تنظیم چرخش لاگ Docker مطابق **بخش ۱** [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md).
  2. **استقرار کد خط پایه و ایمیج‌ها**: کلون یا انتقال مخزن `Archive-Documents` روی کامیت پایدار `6e9fa2b` و ساخت ایمیج‌ها (یا بارگذاری ایمیج‌های آفلاین با `docker load` مطابق بخش ۱.۴ `DEPLOYMENT_RUNBOOK.md`).
  3. **ساخت امن `deploy/.env` (`Q1`)**: ایجاد `deploy/.env` با دسترسی `0600`، `APP_ENV=production`، `DEV_JWT_ISSUER_ENABLED=false`، گذرواژه‌های CSPRNG جدید و متمایز برای `archive_migrator` و `archive_runtime`، و مقادیر غیرقابل‌مسیریابی `OIDC_*` (`https://oidc-disabled.invalid`) مطابق **بخش ۲** `DEPLOYMENT_RUNBOOK.md`.
  4. **اعمال فایروال شبکه داخلی پایلوت (`Q4`)**: اعمال قوانین `ufw` و `DOCKER-USER` برای محدودسازی پورت HTTP `:8080` منحصراً به `<PILOT_SUBNET_CIDR>` پیش از روشن کردن سرویس لبه مطابق **بخش ۳** `DEPLOYMENT_RUNBOOK.md`.
  5. **انتقال و رمزگشایی بکاپ خارج از سرور (`Q3`)**:
     ```bash
     TS="<LATEST_OFFHOST_BACKUP_TS>"
     RESTORE_SRC="/var/backups/archive-documents/dr-in-${TS}"
     mkdir -p "${RESTORE_SRC}" && chmod 0700 "${RESTORE_SRC}"

     # دریافت از سرور ثانویه/NAS داخلی از طریق SSH/rsync
     rsync -avz -e "ssh -i /etc/archive-documents-keys/backup_transfer_ed25519" \
       "<BACKUP_SSH_USER>@<BACKUP_NAS_OR_HOST_IP>:/srv/archive-documents-backups/pilot/${TS}/" \
       "${RESTORE_SRC}/"

     # تایید فوری چک‌سام بسته رمزنگاری‌شده
     (cd "${RESTORE_SRC}" && sha256sum -c SHA256SUMS)
     ```
  6. **اجرای کامل بازیابی تمیز**: ابتدا با `./scripts/ops/preflight.sh --require-firewall` آمادگی میزبان و فایروال `:8080` را تأیید کرده، سپس با `./scripts/ops/restore.sh --bundle "${RESTORE_SRC}" --key-file /etc/archive-documents-keys/backup.passphrase --yes-i-understand-clean-target` (یا گام‌های دستی ۱ تا ۵ از **بخش ۶** [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md)) بازیابی کامل را اجرا نمایید.
  7. **به‌روزرسانی DNS داخلی / آدرس پایلوت** (در صورت تغییر IP سرور) و راه‌اندازی مجدد زمان‌بندی بکاپ شبانه (`./scripts/ops/backup.sh --offhost ...`) روی میزبان جدید.
- **۵. راستی‌آزمایی اجباری**:
  - اجرای `./scripts/ops/preflight.sh --require-firewall` و `./scripts/ops/smoke-check.sh --verify-auth-denial --verify-immutability`، تأیید هر `5` آزمون پس از بازیابی ([BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) بخش ۶ گام ۵)، آزمون عملی رد اتصال فایروال `:8080` از یک IP غیرمجاز، و پاک‌سازی فایل‌های موقت رمزگشایی‌شده.

---

## بخش ۵ — چک‌لیست تأیید پایان حادثه (Post-Incident Sign-Off)

پیش از اعلام رسمی پایان بحران و بازگشایی دسترسی کاربران پایلوت، فرمانده حادثه باید تمام بندهای زیر را تأیید کند:

- [ ] هر `4` کانتینر (`postgres (healthy)`، `backend`، `frontend`، `nginx`) در وضعیت پایدار `Up` هستند و پورت‌های `5432` و `8000` روی میزبان منتشر نشده‌اند.
- [ ] `GET /api/v1/health` کد `200 {"status":"ok"}` و `alembic current` دقیقاً `0004_username_password_auth (head)` برمی‌گرداند.
- [ ] در سناریوهای بازیابی داده (سناریوهای ۳، ۴-شاخه B و ۵): `100%` شمارش ردیف `14` جدول با `manifest.json` و `100%` `SHA-256` فایل‌های `document_versions.storage_key` تطابق کامل دارد (`0` گم‌شده، `0` خراب).
- [ ] آزمون زنده ورود محلی (`POST /api/v1/auth/login`)، مشاهده درخت پوشه (`GET /api/v1/folders/tree`) و دانلود با هدر `X-Content-SHA256` با موفقیت انجام شد.
- [ ] تریگرهای عدم تغییرپذیری (`SQLSTATE 42501`) روی `audit_logs` و `document_versions` تحت هر دو نقش `archive_migrator` و `archive_runtime` تأیید شدند.
- [ ] فایروال میزبان (`DOCKER-USER` / `ufw`) روی HTTP `:8080` فعال است و فایل‌های موقت رمزگشایی‌شده پاک‌سازی شده‌اند.
- [ ] گزارش پس از رخداد (Post-Mortem) بدون درج هیچ گذرواژه، توکن `avs_*` یا محتوای حساس برای ثبت در چرخه SDD تنظیم شد.

| نقش تأییدکننده | نام و سمت | تاریخ و ساعت (UTC) | وضعیت تأیید |
| :--- | :--- | :--- | :---: |
| فرمانده حادثه (`Incident Commander`) | ________________________ | ____-__-__ __:__Z | `[ ]` |
| راهبر زیرساخت (`DevOps / SysAdmin`) | ________________________ | ____-__-__ __:__Z | `[ ]` |
| مدیر ارشد سامانه (`Super Admin`) | ________________________ | ____-__-__ __:__Z | `[ ]` |
