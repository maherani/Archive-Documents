# دفترچه راهنمای استقرار و بازگشت نسخه پایلوت عملیاتی (Deployment & Rollback Runbook)

**سامانه**: Archive-Documents (خزانه آرشیو اسناد)  
**نسخه خط پایه (Baseline)**: کامیت پایدار `6e9fa2b` روی شاخه `002-vault-ui-redesign`  
**سرِ اسکیمای پایگاه داده (Alembic Head)**: `0004_username_password_auth (head)`  
**قرارداد عمومی API (قفل‌شده)**: `30 paths / 37 operations` (`specs/001-core-archival-vault/contracts/openapi.yaml`)  
**واسط کاربری**: `100%` آفلاین (فونت‌های محلی و آیکون‌های داخلی بدون هیچ لینک CDN خارجی، با `36` توکن رنگی قفل‌شده)  
**مخاطب**: راهبران سیستم (SysAdmin) و تیم عملیات و استقرار (DevOps)  
**اسناد مکمل**: [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) · [DRP.md](./DRP.md) · [PILOT_READINESS_CHECKLIST.md](./PILOT_READINESS_CHECKLIST.md) · [scripts/ops/README.md](../../scripts/ops/README.md)

---

## نمای کلی معماری استقرار ایزوله

توپولوژی اجرایی سامانه در `deploy/docker-compose.yml` از چهار سرویس ایزوله و غیرریشه تشکیل شده است و هیچ تغییری در فایل‌های زیرساختی `deploy/` برای استقرار پایلوت نیاز ندارد:

| سرویس | ایمیج / ساخت | کاربر اجرایی | شبکه‌های متصل | حجم پایدار (Volume) | نقش عملیاتی و مرز امنیتی |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `postgres` | `postgres:16-alpine` | کاربر رسمی PostgreSQL | `internal_net` (داخلیِ محض) | `postgres_data` و `./postgres:/docker-entrypoint-initdb.d:ro` | پایگاه داده اصلی با جداسازی نقش (`archive_migrator` و `archive_runtime`) و تریگرهای عدم تغییرپذیری (`SQLSTATE 42501`)؛ هیچ پورتی روی میزبان منتشر نمی‌شود. |
| `backend` | `deploy/backend.Dockerfile` (`python:3.12-slim` + `libmagic1`) | `10001:10001` (`archive`) | `edge_net` و `internal_net` | `vault_blob_storage` روی `/var/lib/archive-vault` | هسته FastAPI/Uvicorn روی پورت داخلی `8000`؛ کنترل مجوز سمت سرور، ممیزی Fail-Closed و بررسی SHA-256 پیش از ارسال هر دانلود. |
| `frontend` | `deploy/frontend.Dockerfile` (`node:20-alpine` → `nginxinc/nginx-unprivileged:1.27-alpine`) | `101` (`read_only: true`) | `edge_net` | ندارد (`tmpfs` برای `/tmp`، `/var/cache/nginx`، `/var/run`) | ارائه باندل استاتیک راست‌به‌چپ روی پورت داخلی `8080`؛ بدون دسترسی به دیتابیس یا فایل‌های آرشیو. |
| `nginx` | `nginxinc/nginx-unprivileged:1.27-alpine` | غیرریشه (`101`) | `edge_net` | `./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro` | دروازه لبه روی `${NGINX_HTTP_PORT:-8080}:8080`؛ هدایت `/api/v1/` به `backend:8000` و `/` به `frontend:8080`؛ بدون دسترسی به `postgres` یا `vault_blob_storage`. |

> **اصل قفل‌شده امنیت**: تمامی چهار سرویس با پرچم `no-new-privileges:true` اجرا می‌شوند. شبکه `internal_net` دارای ویژگی `internal: true` است و هیچ مسیریابی مستقیمی به بیرون ندارد.

---

## بخش ۱ — پیش‌نیازهای سخت‌افزاری، نرم‌افزاری، مالکیت فایل‌ها و انتقال آفلاین ایمیج‌ها

### ۱.۱ ظرفیت‌سنجی پیشنهادی سرور پایلوت

| منبع | حداقل قابل‌قبول برای پایلوت محدود | پیشنهاد عملیاتی برای پایلوت پایدار | توضیح فنی |
| :--- | :--- | :--- | :--- |
| **پردازنده (CPU)** | `4 vCPU` (x86_64) | `4–8 vCPU` | پردازش هم‌زمان هش `scrypt` هنگام ورود، بررسی MIME با `libmagic1` و محاسبه جریان `SHA-256` هنگام بارگذاری/دانلود |
| **حافظه (RAM)** | `8 GB` | `16 GB` | کش بافر PostgreSQL 16، فرآیندهای Python/Uvicorn و سرویس‌های Nginx |
| **دیسک سیستم‌عامل و ایمیج‌ها** | `40 GB` SSD | `60 GB` SSD | سیستم‌عامل، ایمیج‌های Docker، لاگ‌های چرخشی و فضای کار موقت |
| **دیسک/پارتیشن `postgres_data`** | `20 GB` SSD | `50 GB` SSD | پایگاه داده متادیتا، شاخص‌ها، جدول افزایشی `audit_logs` و فایل‌های WAL |
| **دیسک/پارتیشن `vault_blob_storage`** | `100 GB` (متناسب با حجم اسناد پایلوت) | `250 GB+` با حداقل `30%` فضای آزاد | سقف پیش‌فرض هر سند `50 MB` (`52428800` بایت) است؛ فضای آزاد برای `staging/` و رشد نسخه‌های تغییرناپذیر ضروری است. |

> **نکته کلیدی درباره رشد فضا**: جدول `audit_logs` و نسخه‌های اسناد (`document_versions`) تغییرناپذیر هستند و در جریان عملیات عادی پاک نمی‌شوند. دیسک میزبان نباید هرگز به آستانه پر شدن (`ENOSPC`) برسد، زیرا ناتوانی در ثبت ممیزی بلافاصله سامانه را به حالت Fail-Closed (`503 AUDIT_UNAVAILABLE`) می‌برد.

### ۱.۲ پیش‌نیازهای نرم‌افزاری و سیستم‌عامل

1. سیستم‌عامل لینوکس ۶۴ بیتی پایدار (مانند توزیع‌های LTS پشتیبانی‌شده با کرنل به‌روز).
2. `Docker Engine` و افزونه `Docker Compose v2` (`docker compose version`).
3. ابزارهای استاندارد خط فرمان روی میزبان: `git`، `openssl`، `curl`، `tar`، `gzip`، `sha256sum`، `python3` و ابزار فایروال میزبان (`ufw` یا `nftables` / `iptables`).
4. همگام‌سازی دقیق ساعت سرور از طریق سرویس زمان داخلی شبکه (NTP داخلی) تا انقضای نشست‌های `avs_*` و مهرهای زمانی `UTC` در `audit_logs` بدون انحراف ثبت شوند.
5. فعال‌سازی چرخش خودکار لاگ‌های Docker در `/etc/docker/daemon.json` پیش از راه‌اندازی (جلوگیری از پر شدن دیسک توسط لاگ کانتینرها):

```json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "25m",
    "max-file": "5"
  }
}
```

### ۱.۳ مالکیت فایل‌ها (`10001:10001`) و دسترسی‌های سیستمی

سامانه بر پایه اجرای غیرریشه و حداقل سطح دسترسی طراحی شده است؛ رعایت دقیق مالکیت‌ها و سطح دسترسی‌ها الزامی است:

| مسیر / دارایی | مالکیت (`UID:GID`) | سطح دسترسی (`chmod`) | دلیل فنی و اثر تخطی |
| :--- | :--- | :--- | :--- |
| فایل پیکربندی میزبان `deploy/.env` | کاربر راهبر استقرار (مثلاً `deploy:deploy`) | `0600` | جلوگیری از خواندن گذرواژه‌های پایگاه داده توسط سایر کاربران محلی میزبان |
| ریشه ذخیره‌سازی ایزوله `/var/lib/archive-vault` (درون حجم `vault_blob_storage`) | `10001:10001` (`archive:archive`) | `0700` (پس از مقداردهی `LocalIsolatedStorageBackend`) | سرویس `backend` با `user: "10001:10001"` اجرا می‌شود؛ مالکیت اشتباه باعث `EACCES` و پاسخ `503 DEPENDENCY_UNAVAILABLE` در `/api/v1/health` می‌گردد. |
| زیرشاخه‌های `/var/lib/archive-vault/blobs` و `/var/lib/archive-vault/staging` | `10001:10001` | `0700` | ایجاد خودکار توسط `backend/app/infrastructure/storage/local_isolated.py`؛ هر دو پوشه در `/api/v1/health` بررسی می‌شوند. |
| فایل‌های باینری آرشیوشده (`blobs/<h0:2>/<h2:4>/<uuid>`) | `10001:10001` | `0640` | ذخیره‌سازی با نام غیرقابل‌حدس UUID بدون استفاده از نام فایل ارسالی کاربر |
| کانتینر `frontend` | `101` (غیرریشه) | `read_only: true` | جلوگیری از هرگونه تغییر فایل‌های ایستا در زمان اجرا |
| پوشه بکاپ‌های محلی خارج از مخزن Git | کاربر راهبر بکاپ | پوشه `0700`، فایل‌ها `0600` | جلوگیری از دسترسی غیرمجاز به نسخه‌های پشتیبان و جلوگیری از ثبت در Git |

> **تذکر مهم هنگام استفاده از Bind Mount یا بازیابی حجم**: در حالت پیش‌فرض `deploy/docker-compose.yml` از حجم نام‌دار Docker (`vault_blob_storage`) استفاده می‌شود و `backend.Dockerfile` مالکیت `10001:10001` را آماده کرده است. در صورت اتصال مسیر محلی میزبان یا پس از بازیابی بکاپ، اجرای `chown -R 10001:10001` روی ریشه حجم پیش از روشن کردن `backend` الزامی است.

### ۱.۴ استقرار در محیط آفلاین / ایزوله از اینترنت (Air-Gapped) با `docker save` / `docker load`

باندل رابط کاربری سامانه ۱۰۰٪ آفلاین است (`0` آدرس CDN خارجی، فونت‌های فارسی محلی و آیکون‌های داخلی). اگر سرور پایلوت به اینترنت یا رجیستری خارجی دسترسی ندارد، مراحل زیر را اجرا کنید:

**گام الف — روی ایستگاه ساخت (Build Host) متصل به رجیستری، در ریشه مخزن روی کامیت `6e9fa2b`:**

```bash
# ۱. تایید دقیق کامیت هدف
git rev-parse --short HEAD   # باید 6e9fa2b باشد

# ۲. دریافت ایمیج‌های پایه و ساخت ایمیج‌های backend و frontend
docker pull postgres:16-alpine
docker pull nginxinc/nginx-unprivileged:1.27-alpine
docker compose --env-file deploy/.env.example -f deploy/docker-compose.yml build backend frontend

# ۳. استخراج نام دقیق ایمیج‌های ساخته‌شده (بسته به نام پروژه Compose، معمولاً deploy-backend و deploy-frontend)
BACKEND_IMG=$(docker compose --env-file deploy/.env.example -f deploy/docker-compose.yml config --images | grep -E '(^|[-_/])backend(:|$)')
FRONTEND_IMG=$(docker compose --env-file deploy/.env.example -f deploy/docker-compose.yml config --images | grep -E '(^|[-_/])frontend(:|$)')

# ۴. بسته‌بندی ایمیج‌ها و تولید چک‌سام SHA-256
mkdir -p /tmp/archive-pilot-images-6e9fa2b
docker save \
  postgres:16-alpine \
  nginxinc/nginx-unprivileged:1.27-alpine \
  "${BACKEND_IMG}" \
  "${FRONTEND_IMG}" \
  | gzip -c > /tmp/archive-pilot-images-6e9fa2b/archive-documents-6e9fa2b-images.tar.gz

(cd /tmp/archive-pilot-images-6e9fa2b && sha256sum archive-documents-6e9fa2b-images.tar.gz > SHA256SUMS)
```

**گام ب — روی سرور پایلوت ایزوله (پس از انتقال امن فایل بسته‌بندی و `SHA256SUMS` به مسیر موقت):**

```bash
cd /path/to/transferred-images
sha256sum -c SHA256SUMS
gunzip -c archive-documents-6e9fa2b-images.tar.gz | docker load
docker images | grep -E 'postgres|nginx-unprivileged|backend|frontend'
```

> پس از `docker load`، در گام استقرار از `docker compose ... up -d --no-build` استفاده کنید تا Docker نیازی به دسترسی شبکه برای ساخت مجدد ایمیج نداشته باشد.

---

## بخش ۲ — مدیریت امن `deploy/.env` و ماتریس کامل متغیرهای محیطی

### ۲.۱ قوانین غیرقابل‌تخطی مدیریت اسرار

1. فایل `deploy/.env` منحصراً روی سرور پایلوت ساخته می‌شود، دارای سطح دسترسی `0600` است و به موجب `.gitignore` **هرگز** نباید در Git ثبت یا وارد تاریخچه مخزن شود.
2. رمز عبور نقش مهاجرت (`POSTGRES_MIGRATION_PASSWORD`) و نقش زمان اجرا (`POSTGRES_RUNTIME_PASSWORD`) باید **کاملاً متمایز** و تولیدشده با مولد اعداد تصادفی رمزنگاری‌شده (CSPRNG) باشند.
3. **قانون کاراکترهای ایمن برای DSN و Docker Compose**: همان‌گونه که در `deploy/.env.example` هشدار داده شده است، در گذرواژه‌های PostgreSQL از کاراکترهای `@ : / ? # % $` استفاده نکنید؛ این کاراکترها تجزیه نشانی `DATABASE_URL` / `DATABASE_MIGRATION_URL` یا جایگزینی متغیر در Docker Compose را مختل می‌کنند. استفاده از رشته هگزادسیمال ۳۲ یا ۴۸ کاراکتری (`192` بیت آنتروپی) ایمن‌ترین روش است:

```bash
# تولید دو گذرواژه کاملاً مستقل و ایمن برای DSN (بدون چاپ دائم در تاریخچه شل)
openssl rand -hex 24   # برای POSTGRES_MIGRATION_PASSWORD
openssl rand -hex 24   # برای POSTGRES_RUNTIME_PASSWORD
```

### ۲.۲ وضعیت مصوب احراز هویت در فاز پایلوت (`APP_ENV=production` بدون سرور OIDC فعال)

در فاز پایلوت، تمامی کاربران سامانه منحصراً از طریق **احراز هویت محلی با نام کاربری و گذرواژه** و توکن نشست `avs_*` (`POST /api/v1/auth/login`) وارد سامانه می‌شوند و سرور OIDC سازمانی بیرونی فعال نیست.

مطابق نگهبان Fail-Closed در `backend/app/config.py` (`Settings.validate_security_posture`):
- در حالت `APP_ENV=production`، فعال بودن `DEV_JWT_ISSUER_ENABLED=true` باعث خطای مهلک `SecurityConfigurationError` و امتناع فوری از اجرای سرویس می‌شود.
- همچنین در `APP_ENV=production`، هر سه متغیر `OIDC_ISSUER`، `OIDC_AUDIENCE` و `OIDC_JWKS_URI` باید مقدار غیرخالی داشته باشند و `OIDC_JWKS_URI` باید یک URL مطلق معتبر با پروتکل `http://` یا `https://` و نام میزبان غیرخالی باشد.
- در زمان اجرا (`backend/app/api/deps.py`)، توکن‌های با پیشوند `avs_` مستقیماً در جدول `auth_sessions` اعتبارسنجی می‌شوند و هیچ فراخوانی شبکه‌ای به `OIDC_JWKS_URI` انجام نمی‌دهند؛ در مقابل، هر توکن Bearer خارجی که با `avs_` شروع نشود به سمت `OIDC_JWKS_URI` هدایت می‌شود.

بنابراین، برای برقراری هم‌زمان `APP_ENV=production`، `DEV_JWT_ISSUER_ENABLED=false` و مسدودسازی قطعی توکن‌های JWT خارجی (Fail-Closed) بدون کوچک‌ترین تغییر در کد، مقادیر غیرقابل‌مسیریابی داخلی زیر با دامنه رزروشده RFC 2606 تنظیم می‌شوند:

```ini
APP_ENV=production
DEV_JWT_ISSUER_ENABLED=false
OIDC_ISSUER=https://oidc-disabled.invalid
OIDC_AUDIENCE=archive-documents-pilot
OIDC_JWKS_URI=https://oidc-disabled.invalid/.well-known/jwks.json
```

> **هشدار امنیتی**: هرگز برای دور زدن خطای راه‌اندازی، `APP_ENV=development` یا `DEV_JWT_ISSUER_ENABLED=true` را روی سرور پایلوت تنظیم نکنید.

### ۲.۳ ماتریس کامل متغیرهای `deploy/.env` (هم‌تراز با `deploy/.env.example` و `deploy/docker-compose.yml`)

| متغیر محیطی | سرویس مصرف‌کننده | الزامی در پایلوت | مقدار/الگوی مجاز در فاز پایلوت | توضیحات و قید امنیتی |
| :--- | :--- | :---: | :--- | :--- |
| `APP_ENV` | `backend` | بله | `production` | مقادیر مجاز در کد: `development \| test \| staging \| production`. روی سرور پایلوت منحصراً `production`. |
| `POSTGRES_DB` | `postgres` | بله | `archive_documents` | نام پایگاه داده اصلی در `init-roles.sql` و رشته اتصال‌ها. |
| `POSTGRES_MIGRATION_USER` | `postgres` | بله | `archive_migrator` | نقش مالک اسکیما و اجرای Alembic؛ باید با `POSTGRES_RUNTIME_USER` متفاوت باشد. |
| `POSTGRES_MIGRATION_PASSWORD` | `postgres` | بله | `<CSPRNG_HEX_48_MIGRATION>` | گذرواژه یکتا بدون `@ : / ? # % $`؛ هرگز در Git ثبت نشود. |
| `POSTGRES_RUNTIME_USER` | `postgres` | بله | `archive_runtime` | نقش زمان اجرا با حداقل مجوز (`NOSUPERUSER`, بدون DDL، صرفاً `SELECT, INSERT` روی `audit_logs` و `document_versions`). |
| `POSTGRES_RUNTIME_PASSWORD` | `postgres` | بله | `<CSPRNG_HEX_48_RUNTIME>` | گذرواژه یکتا و متفاوت از نقش مهاجرت، بدون `@ : / ? # % $`. |
| `DATABASE_MIGRATION_URL` | `backend` (Alembic) | بله | `postgresql+asyncpg://archive_migrator:<CSPRNG_HEX_48_MIGRATION>@postgres:5432/archive_documents` | منحصراً توسط `backend/alembic/env.py` مصرف می‌شود. |
| `DATABASE_URL` | `backend` (FastAPI و CLIها) | بله | `postgresql+asyncpg://archive_runtime:<CSPRNG_HEX_48_RUNTIME>@postgres:5432/archive_documents` | منحصراً با نقش کم‌دسترسی `archive_runtime` برای تمام درخواست‌های زمان اجرا. |
| `OIDC_ISSUER` | `backend` | بله | `https://oidc-disabled.invalid` | مقدار غیرقابل‌مسیریابی مصوب پایلوت (`Q1`) برای عبور از نگهبان Fail-Closed. |
| `OIDC_AUDIENCE` | `backend` | بله | `archive-documents-pilot` | شناسه مخاطب منطقی سامانه برای حالت OIDC غیرفعال. |
| `OIDC_JWKS_URI` | `backend` | بله | `https://oidc-disabled.invalid/.well-known/jwks.json` | URL مطلق غیرقابل‌مسیریابی؛ هر توکن JWT خارجی را به‌صورت Fail-Closed رد می‌کند. |
| `DEV_JWT_ISSUER_ENABLED` | `backend` | بله | `false` | در `APP_ENV=production` باید حتماً `false` باشد (در غیر این صورت سرویس بالا نمی‌آید). |
| `BOOTSTRAP_SUPER_ADMIN_SUBJECT` | `backend` (`bootstrap_super_admin`) | بله (در زمان راه‌اندازی اولیه) | `pilot-superadmin-001` (شناسه پایدار یکتا) | شناسه بیرونی غیرحساس (نه گذرواژه!) برای ایجاد Idempotent حساب اولیه Super Admin. |
| `BOOTSTRAP_SUPER_ADMIN_USERNAME` | `backend` (`bootstrap_super_admin`) | خیر (پیش‌فرض: `superadmin`) | `superadmin` (یا نام کاربری مصوب راهبر ارشد) | نام کاربری ورود محلی برای حساب اولیه Super Admin. |
| `BOOTSTRAP_SUPER_ADMIN_DISPLAY_NAME` | `backend` (`bootstrap_super_admin`) | خیر (پیش‌فرض: `System Administrator`) | `"مدیر ارشد سامانه آرشیو"` یا `"System Administrator"` | نام نمایشی Super Admin در رابط کاربری و گزارش‌ها. |
| `STORAGE_BACKEND` | `backend` | خیر (پیش‌فرض: `local_isolated`) | `local_isolated` | تنها پیاده‌سازی پشتیبانی‌شده در کد (`backend/app/config.py`). |
| `LOCAL_STORAGE_ROOT` | `backend` | خیر (پیش‌فرض: `/var/lib/archive-vault`) | `/var/lib/archive-vault` | مسیر مانت حجم `vault_blob_storage` خارج از هرگونه webroot. |
| `MAX_UPLOAD_SIZE_BYTES` | `backend` | خیر (پیش‌فرض: `52428800`) | `52428800` (`50 MB`) | باید کمتر از سقف `client_max_body_size 55m` در `deploy/nginx/nginx.conf` باقی بماند. |
| `ALLOWED_CONTENT_TYPES` | `backend` | توصیه‌شده (در `deploy/.env`) | فهرست ۱۴ نوع MIME در `deploy/.env.example` | **نکته مهم**: اگر در `deploy/.env` تعریف نشود، مقدار پیش‌فرض `deploy/docker-compose.yml` فقط ۵ نوع (`pdf, jpeg, png, tiff, txt`) را مجاز می‌کند و فایل‌های Office/OpenDocument رد می‌شوند. |
| `NGINX_HTTP_PORT` | `nginx` | بله (پیش‌فرض قطعی: `8080`) | `8080` | پورت HTTP میزبان تثبیت‌شده روی `8080` (هم‌تراز با `"${NGINX_HTTP_PORT:-8080}:8080"` و قوانین فایروال میزبان)؛ هرگونه مغایرت با `8080` پیش از استقرار در `preflight.sh` و بررسی `docker compose config` هشدار می‌دهد. |

### ۲.۴ متغیرهای سیاست امنیتی داخلی در `backend/app/config.py` (مقادیر پیش‌فرض ایمن زمان اجرا)

متغیرهای زیر در `backend/app/config.py` تعریف شده‌اند و در `deploy/docker-compose.yml` قفل‌شده نیازی به بازنویسی ندارند؛ در اجرای استاندارد Compose با مقادیر پیش‌فرض ایمن زیر اعمال می‌شوند:

| متغیر در `backend/app/config.py` | مقدار پیش‌فرض فعال در پایلوت | بازه مجاز در کد | کارکرد امنیتی |
| :--- | :---: | :---: | :--- |
| `POSTGRES_RUNTIME_USER` (در `backend`) | `archive_runtime` | رشته غیرخالی | نام نقش کم‌دسترسی هم‌راستا با `init-roles.sql` |
| `BOOTSTRAP_SUPER_ADMIN_PASSWORD` | `""` (خالی) | رشته | **اکیداً خالی بماند**؛ گذرواژه اولیه Super Admin منحصراً با CLI ممیزی‌شده `set_user_password` تنظیم می‌شود. |
| `AUTH_LOCKOUT_MAX_ATTEMPTS` | `5` | `1..50` | حداکثر تلاش ناموفق متوالی پیش از قفل موقت حساب |
| `AUTH_LOCKOUT_DURATION_MINUTES` | `15` | `1..1440` | مدت قفل موقت حساب پس از عبور از حد تلاش ناموفق (دقیقه) |
| `AUTH_SESSION_IDLE_TTL_MINUTES` | `480` (`8` ساعت) | `5..43200` | انقضای نشست محلی `avs_*` در صورت عدم فعالیت (دقیقه) |
| `AUTH_SESSION_ABSOLUTE_TTL_HOURS` | `24` | `1..720` | عمر مطلق نشست عادی بدون «مرا به خاطر بسپار» (ساعت) |
| `AUTH_SESSION_REMEMBER_TTL_HOURS` | `168` (`7` روز) | `1..2160` | عمر مطلق نشست در صورت انتخاب `remember_me` (ساعت) |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `60` | `1..3600` | پنجره زمانی لغزان محدودساز نرخ ورود (ثانیه) |
| `AUTH_RATE_LIMIT_IP_MAX_REQUESTS` | `20` | `1..1000` | سقف درخواست ورود به ازای هر IP (`X-Real-IP`) در هر پنجره |
| `AUTH_RATE_LIMIT_USERNAME_MAX_REQUESTS` | `10` | `1..1000` | سقف درخواست ورود به ازای هر نام کاربری در هر پنجره |

### ۲.۵ ایجاد امن `deploy/.env` روی سرور پایلوت

```bash
# در ریشه مخزن Archive-Documents روی سرور پایلوت
cp deploy/.env.example deploy/.env
chmod 0600 deploy/.env
```

سپس فایل `deploy/.env` را با ویرایشگر متن باز کرده و دقیقاً مقادیر بخش‌های ۲.۲ و ۲.۳ را جایگزین کنید (با دو گذرواژه CSPRNG یکتا بدون `@ : / ? # % $`). در پایان، سطح دسترسی و عدم ردیابی در Git را بررسی کنید:

```bash
stat -c '%a %U:%G %n' deploy/.env   # خروجی مورد انتظار: 600 <user>:<group> deploy/.env
git status --short                  # deploy/.env نباید هرگز نمایش داده شود
```

---

## بخش ۳ — ایزوله‌سازی شبکه، فایروال میزبان روی HTTP `:8080` در فاز پایلوت و پیوست اختیاری TLS

### ۳.۱ جداسازی شبکه‌های داخلی کانتینر

- **`internal_net` (`internal: true`)**: ارتباط انحصاری `backend` ↔ `postgres:5432`. کانتینرهای `nginx` و `frontend` هیچ دسترسی شبکه‌ای به `postgres` ندارند و پورت `5432` روی هیچ کارت شبکه میزبان منتشر نمی‌شود.
- **`edge_net`**: ارتباط `nginx` با `frontend:8080` و `backend:8000`.
- **تنظیمات و هدرهای امنیتی فعال در `deploy/nginx/nginx.conf`**:
  - مخفی‌سازی نسخه سرور (`server_tokens off`)
  - هم‌ترازی سقف آپلود با باطن سامانه (`client_max_body_size 55m`، `proxy_request_buffering off`، `proxy_read_timeout 120s`، `proxy_send_timeout 120s`)
  - هدرهای امنیتی ثابت در همه پاسخ‌ها: `X-Content-Type-Options: nosniff`، `X-Frame-Options: DENY`، `Referrer-Policy: no-referrer` و سیاست آفلاین سخت‌گیرانه `Content-Security-Policy` (`default-src 'self'; script-src 'self'; ... frame-ancestors 'none'`)
  - ارسال هدر `X-Real-IP` و `X-Forwarded-For` برای کارکرد صحیح محدودساز نرخ ورود (`LoginRateLimiter`)

### ۳.۲ وضعیت مصوب شبکه در فاز پایلوت (HTTP `:8080` محدودشده با فایروال میزبان)

طبق تصمیم شفاف‌شده پایلوت (`Q4`):
- راه‌اندازی SSL/TLS روی پورت `:443` **در فاز پایلوت اولیه انجام نمی‌شود** و به مرحله سخت‌سازی پس از پایلوت موکول شده است (پیوست الف).
- سرویس پایلوت مستقیماً روی پورت **HTTP `:8080`** (`NGINX_HTTP_PORT=8080`) و **صرفاً در داخل شبکه داخلی مجاز پایلوت** ارائه می‌شود.
- از آنجا که `deploy/docker-compose.yml` پورت `8080` را روی `0.0.0.0:8080` منتشر می‌کند، **محدودسازی پورت `8080/tcp` روی فایروال میزبان و/یا فایروال مرزی شبکه پیش از دعوت کاربران پایلوت الزامی است**.

> **نکته حیاتی عملیاتی درباره فایروال میزبان و Docker**: موتور Docker قوانین NAT و مسیریابی پورت‌های منتشرشده کانتینرها را در زنجیره `FORWARD` / `DOCKER-USER` اعمال می‌کند و از زنجیره `INPUT` فایروال معمولی (`ufw`) عبور نمی‌دهد. بنابراین برای اعمال محدودیت واقعی IP روی پورت کانتینری `8080`، علاوه بر قوانین فایروال میزبان (`ufw`)، باید قانون صریح در زنجیره **`DOCKER-USER`** (یا فایروال شبکه بالادستی) ثبت و به‌صورت عملی از یک IP غیرمجاز آزمون شود.

**الف — سخت‌سازی پایه فایروال میزبان با `ufw` (برای سرویس‌های خود میزبان مانند SSH):**

```bash
# مقادیر زیر را با زیرشبکه‌های واقعی شبکه داخلی جایگزین کنید
ADMIN_SUBNET="<ADMIN_SUBNET_CIDR>"      # مثال: 10.10.0.0/24
PILOT_SUBNET="<PILOT_SUBNET_CIDR>"      # مثال: 10.20.0.0/24

sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from "${ADMIN_SUBNET}" to any port 22 proto tcp comment "Admin SSH only"
sudo ufw allow from "${PILOT_SUBNET}" to any port 8080 proto tcp comment "Archive-Documents Pilot HTTP internal"
sudo ufw enable
sudo ufw status verbose
```

**ب — محدودسازی قطعی ترافیک کانتینر `nginx` روی پورت `8080` از طریق زنجیره `DOCKER-USER` (الزامی هنگام انتشار پورت Docker):**

```bash
# جایگزینی <HOST_NIC> با نام کارت شبکه اصلی میزبان (مثلاً eth0 یا ens192)
HOST_NIC="<HOST_NIC>"
PILOT_SUBNET="<PILOT_SUBNET_CIDR>"

# ۱. اجازه دسترسی به پورت داخلی 8080 کانتینر صرفاً از زیرشبکه مجاز پایلوت و اتصالات برقرارشده
sudo iptables -I DOCKER-USER 1 -i "${HOST_NIC}" -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
sudo iptables -I DOCKER-USER 2 -i "${HOST_NIC}" -s "${PILOT_SUBNET}" -p tcp --dport 8080 -j RETURN
sudo iptables -I DOCKER-USER 3 -i "${HOST_NIC}" -p tcp --dport 8080 -j DROP

# ۲. مشاهده و راستی‌آزمایی قوانین فعال
sudo iptables -L DOCKER-USER -n -v --line-numbers
```

> **ماندگاری قوانین پس از راه‌اندازی مجدد سرور**: قوانین `DOCKER-USER` را از طریق سازوکار ماندگارسازی فایروال توزیع لینوکس (مانند `netfilter-persistent` یا یک واحد `systemd` پس از `docker.service`) ثبت کنید و پس از ریبوت سرور دوباره راستی‌آزمایی نمایید. در سرورهای مبتنی بر `nftables` خالص نیز معادل همین فیلتر روی زنجیره `forward` / جدول `inet` اعمال می‌شود.

### ۳.۳ بیانیه رسمی پذیرش ریسک HTTP داخلی در فاز پایلوت

- در طول فاز پایلوت داخلی، ترافیک بین مرورگر کاربران پایلوت و دروازه `nginx` روی پورت `8080` به‌صورت HTTP بدون رمزنگاری لایه انتقال (Plaintext HTTP) جابه‌جا می‌شود؛ از این‌رو محرمانگی نشست (`Authorization: Bearer avs_...`) و گذرواژه‌های ورود در حین انتقال، متکی به ایزوله‌سازی فیزیکی/منطقی شبکه داخلی سازمان و قوانین سخت‌گیرانه فایروال روی `<PILOT_SUBNET_CIDR>` است.
- **مرز ممنوعیت**: انتشار پورت `8080` روی اینترنت، شبکه‌های بی‌سیم عمومی یا زیرشبکه‌های غیرمجاز بدون فعال‌سازی TLS 1.2/1.3 روی `:443` (مطابق پیوست الف) اکیداً ممنوع است.
- ثبت امضای پذیرش این ریسک موقت در `docs/operations/PILOT_READINESS_CHECKLIST.md` پیش از شروع کار کاربران پایلوت الزامی است.

---

## بخش ۴ — استقرار گام‌به‌گام، اجرای کنترل‌شده مایگریشن و راه‌اندازی Super Admin

تمامی فرمان‌های زیر از ریشه مخزن `Archive-Documents` اجرا می‌شوند و برای رفع هرگونه ابهام، صراحتاً `--env-file deploy/.env` را همراه دارند.

> **مسیر خودکار استاندارد (پیشنهادی — برش ۱۲)**: به‌جای اجرای دستی تک‌تک گام‌های این بخش، می‌توانید از اسکریپت‌های نسخه‌مند و دارای گارد ایمنی `scripts/ops/` (مستندشده در [scripts/ops/README.md](../../scripts/ops/README.md)) استفاده کنید؛ تمامی گام‌های دستی زیر جهت شفافیت کامل و عیب‌یابی حفظ شده‌اند:
>
> ```bash
> # ۱. پیش‌بررسی فقط‌خواندنی میزبان، deploy/.env (0600 و Q1)، فایروال :8080 (Q4) و فضا
> ./scripts/ops/preflight.sh --require-firewall
>
> # ۲. پیش‌نمایش امن بدون تغییر (Dry-Run) پیش از نصب اولیه
> ./scripts/ops/install.sh --dry-run
>
> # ۳. نصب و راه‌اندازی کامل و ترتیبی (در سرورهای آفلاین/ایزوله پرچم --offline اضافه شود)
> ./scripts/ops/install.sh
> # ./scripts/ops/install.sh --offline --skip-password-prompt
> ```

### گام ۱ — بررسی خط پایه کد و ساخت ایمیج‌ها

```bash
# تایید شاخه و کامیت پایدار هدف
git branch --show-current
git rev-parse --short HEAD          # مورد انتظار: 6e9fa2b

# بررسی نحو فایل compose بدون چاپ اسرار روی لاگ مشترک (صرفاً بررسی کد خروج)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml config --quiet && echo "COMPOSE_CONFIG_OK"

# گارد پیش از استقرار: هشدار در صورت مغایرت پورت نهایی سرویس nginx با مقدار قطعی 8080 (بدون چاپ اسرار)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml config --format json | python3 -c '
import json, sys
ports = json.load(sys.stdin)["services"]["nginx"].get("ports", [])
bad = [str(p.get("published")) + ":" + str(p.get("target")) for p in ports if str(p.get("published")) != "8080" or str(p.get("target")) != "8080"]
print("WARN: nginx port mismatch ->", ", ".join(bad) or "<none>", "(expected 8080:8080)") if (not ports or bad) else print("PASS: nginx port verified as 8080:8080")
'

# در محیط متصل: ساخت ایمیج‌های backend و frontend
# (در محیط آفلاین که docker load انجام شده، این گام را رد کنید)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml build backend frontend
```

### گام ۲ — راه‌اندازی پایگاه داده `postgres` و اطمینان از سلامت نقش‌ها

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d postgres

# انتظار تا وضعیت healthy برای postgres
docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps postgres

# بررسی غیرمخرب ایجاد دو نقش مجزای archive_migrator و archive_runtime
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\du"'
```

> در اولین راه‌اندازی روی حجم خالی `postgres_data`، فایل `deploy/postgres/init-roles.sql` به‌صورت خودکار توسط `postgres:16-alpine` اجرا شده و نقش کم‌دسترسی `archive_runtime` را می‌سازد و دسترسی‌های پیش‌فرض `PUBLIC` را سلب می‌کند.

### گام ۳ — بکاپ اجباری پیش از مایگریشن (در سناریوی ارتقای سرور دارای داده)

- در **نصب اولیه (دیتابیس خالی)**: نیازی به بکاپ پیش از مهاجرت نیست.
- در **هرگونه ارتقا روی سرور دارای داده**: پیش از اجرای `alembic upgrade head`، گرفتن یک بکاپ هماهنگ کامل (دیتابیس + `vault_blob_storage/blobs`) مطابق [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md) **اجباری** است تا در صورت نیاز به Rollback شاخه B هیچ داده‌ای از دست نرود.

### گام ۴ — اجرای کنترل‌شده مایگریشن Alembic تا `0004_username_password_auth (head)`

زنجیره مایگریشن‌های سامانه تا خط پایه `6e9fa2b`:
`0001_initial_core_vault` → `0002_unique_group_admin_per_user` → `0003_document_lifecycle` → **`0004_username_password_auth (head)`**.

فایل `backend/alembic/env.py` صرفاً از `DATABASE_MIGRATION_URL` (نقش `archive_migrator`) استفاده می‌کند و در نبود آن به‌صورت Fail-Closed متوقف می‌شود:

```bash
# ۱. بررسی وضعیت فعلی و سرِ هدف پیش از اجرا
docker compose --env-file deploy/.env -f deploy/docker-compose.yml run --rm --no-deps backend alembic current
docker compose --env-file deploy/.env -f deploy/docker-compose.yml run --rm --no-deps backend alembic heads

# ۲. اجرای کنترل‌شده مایگریشن تا سرِ زنجیره
docker compose --env-file deploy/.env -f deploy/docker-compose.yml run --rm --no-deps backend alembic upgrade head

# ۳. تایید نهایی رسیدن به 0004_username_password_auth (head)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml run --rm --no-deps backend alembic current
```

خروجی خط آخر باید دقیقاً شامل `0004_username_password_auth (head)` باشد.

### گام ۵ — بالا آوردن به ترتیب سرویس‌های `backend`، `frontend` و `nginx`

```bash
# ۱. راه‌اندازی backend (در محیط آفلاین پرچم --no-build اضافه شود)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d backend

# ۲. بررسی لاگ راه‌اندازی backend (نباید SecurityConfigurationError یا خطای دسترسی وجود داشته باشد)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml logs --tail=40 backend

# ۳. راه‌اندازی frontend و سپس nginx
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d frontend
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d nginx

# ۴. تایید وضعیت هر ۴ کانتینر
docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps
```

### گام ۶ — راه‌اندازی اولیه Super Admin و تنظیم گذرواژه محلی با CLI ممیزی‌شده

دو ابزار خط فرمان ممیزی‌شده در `backend/app/cli/` برای راه‌اندازی امن Super Admin وجود دارد:

1. **ایجاد حساب اولیه Super Admin (تکرارپذیر / Idempotent — بدون گذرواژه در `.env`)**:

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend \
  python -m app.cli.bootstrap_super_admin
```

خروجی مورد انتظار در اولین اجرا: `bootstrap_super_admin status=CREATED user_id=<uuid> reason=...` (و در اجراهای بعدی `status=NOOP`).

2. **تنظیم گذرواژه محلی با ورود مخفی تعاملی (`getpass`) و اجبار به تغییر در نخستین ورود (`must_change_password=True`)**:

```bash
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -it backend \
  python -m app.cli.set_user_password --username superadmin
```

- گذرواژه از طریق ورودی مخفی ترمینال دریافت می‌شود و هرگز در خط فرمان (`ps`) یا لاگ ظاهر نمی‌شود (`SensitiveDataRedactionFilter` فعال است).
- در صورت نیاز به اتوماسیون غیرتعاملی، می‌توان گذرواژه را صرفاً از طریق متغیر موقت `TARGET_USER_PASSWORD` در حافظه همان دستور تزریق و بلافاصله پاک کرد (هرگز در فایل یا تاریخچه شل ذخیره نشود).
- **سیاست الزامی گذرواژه (`backend/app/domain/password_policy.py`)**: طول بین `12` تا `128` کاراکتر، شامل حداقل `3` کلاس از `4` کلاس (حروف بزرگ انگلیسی، حروف کوچک انگلیسی، ارقام، نمادها)، فاقد کاراکترهای کنترلی ASCII، و عدم تطابق یا دربرگرفتن نام کاربری.
- پرچم پیش‌فرض `must_change_password=True` است (توصیه‌شده؛ از `--no-force-change` در راه‌اندازی پایلوت استفاده نکنید) تا مدیر ارشد سامانه در نخستین ورود، گذرواژه خود را تغییر دهد. این عملیات رویداد `ADMIN_PASSWORD_RESET` را در `audit_logs` ثبت و تمامی نشست‌های قبلی کاربر را باطل می‌کند.

---

## بخش ۵ — چک‌لیست `Preflight` و مجموعه فرمان‌های `Smoke Test` پس از استقرار

### ۵.۱ چک‌لیست پیش از پذیرش ترافیک (`Preflight`)

> **اجرای خودکار `Preflight`**: اجرای `./scripts/ops/preflight.sh` (یا `./scripts/ops/preflight.sh --require-firewall` روی سرور پایلوت) تمامی بررسی‌های زیر را به‌صورت فقط‌خواندنی و بدون چاپ اسرار انجام داده و گزارش زمان‌دار را خارج از مخزن ثبت می‌کند.

پیش از اعلام آمادگی سرویس به کاربران پایلوت، تمامی موارد زیر باید `PASS` شوند:

```bash
# ۱. تایید وضعیت محیط production و غیرفعال بودن DEV_JWT_ISSUER_ENABLED داخل کانتینر backend
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend \
  python -c "from app.config import load_settings; s=load_settings(); print('APP_ENV=', s.app_env, 'DEV_JWT=', s.dev_jwt_issuer_enabled, 'OIDC_ISSUER=', s.oidc_issuer)"

# ۲. تایید عدم انتشار پورت‌های داخلی 5432 (postgres) و 8000 (backend) روی میزبان
ss -tlnp | grep -E ':(5432|8000)\b' && echo "FAIL: INTERNAL PORT EXPOSED" || echo "PASS: INTERNAL PORTS ISOLATED"

# ۳. تایید مالکیت 10001:10001 و سطح دسترسی 0700 روی blobs و staging درون کانتینر backend
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend \
  stat -c '%a %u:%g %n' /var/lib/archive-vault /var/lib/archive-vault/blobs /var/lib/archive-vault/staging

# ۴. تایید سرِ مایگریشن و دسترسی فایل deploy/.env
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend alembic current
stat -c '%a %n' deploy/.env
```

- [ ] `APP_ENV=production` و `DEV_JWT_ISSUER_ENABLED=False` تأیید شد.
- [ ] پورت‌های `5432` و `8000` روی میزبان منتشر نشده‌اند و تنها پورت لبه تثبیت‌شده `8080` (`NGINX_HTTP_PORT=8080` بدون هشدار مغایرت در `preflight.sh`) فعال است.
- [ ] فایروال میزبان (`DOCKER-USER` / `ufw`) اتصال به `:8080` را از یک IP خارج از `<PILOT_SUBNET_CIDR>` مسدود می‌کند.
- [ ] مالکیت `/var/lib/archive-vault/{blobs,staging}` دقیقاً `10001:10001` با دسترسی `700` است.
- [ ] `alembic current` دقیقاً `0004_username_password_auth (head)` است و `deploy/.env` دارای دسترسی `600` می‌باشد.

### ۵.۲ مجموعه فرمان‌های `Smoke Test` (قابل اجرا پس از استقرار)

> **اجرای خودکار `Smoke Test`**:
> - حالت پیش‌فرض **صفر-نوشتن روی پایگاه داده زنده** (مناسب پایش روزانه): `./scripts/ops/smoke-check.sh`
> - حالت کامل پس از نصب/بازیابی (شامل آزمون `401` و عدم تغییرپذیری `SQLSTATE 42501`): `./scripts/ops/smoke-check.sh --verify-auth-denial --verify-immutability`

```bash
BASE_URL="http://127.0.0.1:8080"

# ۱. بررسی صفحه اصلی رابط کاربری (200) و هدرهای امنیتی Nginx
curl -fsS -D - -o /dev/null "${BASE_URL}/" | grep -iE '^(HTTP/|X-Content-Type-Options:|X-Frame-Options:|Referrer-Policy:|Content-Security-Policy:)'

# ۲. بررسی سلامت API و وابستگی‌های PostgreSQL و storage (200 {"status":"ok"})
curl -fsS -w "\nHTTP_CODE=%{http_code}\n" "${BASE_URL}/api/v1/health"

# ۳. بررسی Default Deny بدون احراز هویت (باید همه 401 برگردانند)
for ep in /api/v1/me /api/v1/folders /api/v1/folders/tree /api/v1/admin/audit-logs; do
  code=$(curl -sS -o /dev/null -w "%{http_code}" "${BASE_URL}${ep}")
  echo "${ep} -> HTTP ${code}"
  test "${code}" = "401"
done

# ۴. بررسی Fail-Closed در برابر توکن Bearer غیرمحلی (OIDC غیرفعال در پایلوت -> باید 401 برگرداند)
code=$(curl -sS -o /dev/null -w "%{http_code}" -H "Authorization: Bearer invalid.jwt.token" "${BASE_URL}/api/v1/me")
echo "External JWT -> HTTP ${code}"
test "${code}" = "401"

# ۵. راستی‌آزمایی زنده قفل OpenAPI (دقیقاً 30 paths / 37 operations) مستقیماً داخل کانتینر backend
# (nginx صرفاً /api/v1/ را به backend هدایت می‌کند و /openapi.json را از بیرون منتشر نمی‌کند)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend \
  python -c "
import json, urllib.request
with urllib.request.urlopen('http://127.0.0.1:8000/openapi.json', timeout=5) as r:
    doc = json.loads(r.read().decode())
paths = doc.get('paths', {})
methods = {'get','put','post','delete','options','head','patch','trace'}
ops = sum(1 for p in paths.values() if isinstance(p, dict) for k in p if k.lower() in methods)
print(f'OPENAPI_LIVE: paths={len(paths)}, operations={ops}')
assert len(paths) == 30 and ops == 37, 'OpenAPI contract mismatch!'
"
```

### ۵.۳ آزمون انتها‌به‌انتهای ورود، بارگذاری در پوشه عمقی و دانلود با راستی‌آزمایی SHA-256

> **توجه**: اگر برای حساب `superadmin` پرچم `must_change_password=true` فعال باشد، پس از ورود اولیه ابتدا باید یک بار چرخش گذرواژه (`POST /api/v1/auth/change-password` یا از طریق صفحه ورود رابط کاربری) انجام شود و سپس توکن نشست تازه (`avs_*`) برای فراخوانی مسیرهای پوشه و سند استفاده گردد.

پس از تکمیل چرخش اولیه گذرواژه، راهبر می‌تواند مسیرهای درخت پوشه، بارگذاری سند در پوشه عمقی و دانلود راستی‌آزمایی‌شده با `SHA-256` را (در یک پوشه آزمایشی اختصاصی یا از طریق مرورگر مطابق `PILOT_READINESS_CHECKLIST.md`) با فرمان‌های زیر آزمون کند:

```bash
BASE_URL="http://127.0.0.1:8080"

# ۱. ورود محلی و دریافت توکن نشست (گذرواژه به‌صورت امن در متغیر موقت خوانده می‌شود)
read -r -s -p "Super Admin password: " SA_PASS; echo
TOKEN=$(SA_PASS="${SA_PASS}" python3 -c 'import json,os; print(json.dumps({"username":"superadmin","password":os.environ["SA_PASS"],"remember_me":False}))' \
  | curl -fsS -X POST "${BASE_URL}/api/v1/auth/login" -H "Content-Type: application/json" -d @- \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); assert d["access_token"].startswith("avs_"); print(d["access_token"])')
unset SA_PASS

# ۲. بررسی دریافت درخت پوشه‌ها (200)
curl -fsS -H "Authorization: Bearer ${TOKEN}" "${BASE_URL}/api/v1/folders/tree" | head -c 300; echo

# ۳. ایجاد ساختار عمقی آزمایشی (ریشه -> سطح ۲) و بارگذاری سند متنی معتبر
ROOT_ID=$(curl -fsS -X POST "${BASE_URL}/api/v1/admin/folders" \
  -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" \
  -d '{"name":"smoke-root","parent_id":null}' \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')

DEEP_ID=$(curl -fsS -X POST "${BASE_URL}/api/v1/admin/folders" \
  -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" \
  -d "{\"name\":\"smoke-leaf\",\"parent_id\":\"${ROOT_ID}\"}" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')

printf 'Archive-Documents pilot smoke payload\n' > /tmp/smoke_test.txt
ORIG_SHA=$(sha256sum /tmp/smoke_test.txt | awk '{print $1}')

DOC_ID=$(curl -fsS -X POST "${BASE_URL}/api/v1/folders/${DEEP_ID}/documents" \
  -H "Authorization: Bearer ${TOKEN}" \
  -F "file=@/tmp/smoke_test.txt;type=text/plain" \
  -F "document_number=SMOKE-001" \
  -F "document_date=2026-12-14" \
  -F "document_date_calendar=gregorian" \
  -F "document_source=Pilot-Smoke-Check" \
  -F "classification_level=INTERNAL" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["id"])')

# ۴. دانلود راستی‌آزمایی‌شده با SHA-256 و مقایسه بایت‌به‌بایت
curl -fsS -D /tmp/smoke_headers.txt -H "Authorization: Bearer ${TOKEN}" \
  "${BASE_URL}/api/v1/documents/${DOC_ID}/download" -o /tmp/smoke_downloaded.txt

DL_SHA=$(sha256sum /tmp/smoke_downloaded.txt | awk '{print $1}')
HDR_SHA=$(grep -i '^X-Content-SHA256:' /tmp/smoke_headers.txt | awk '{print $2}' | tr -d '\r')
echo "ORIG=${ORIG_SHA} | DL=${DL_SHA} | HDR=${HDR_SHA}"
test "${ORIG_SHA}" = "${DL_SHA}" && test "${ORIG_SHA}" = "${HDR_SHA}" && echo "SMOKE_DOWNLOAD_PARITY_PASS"

# ۵. ابطال نشست آزمایشی و پاک‌سازی فایل‌های موقت /tmp
curl -fsS -X POST -H "Authorization: Bearer ${TOKEN}" "${BASE_URL}/api/v1/auth/logout"
unset TOKEN
rm -f /tmp/smoke_test.txt /tmp/smoke_downloaded.txt /tmp/smoke_headers.txt
```

---

## بخش ۶ — پایش سلامت سرویس‌ها، آستانه‌های عملیاتی، پاک‌سازی لاگ و سیگنال‌های Fail-Closed

### ۶.۱ شاخص‌های پایش روزانه و آستانه‌های هشدار

| شاخص پایش | روش / فرمان بررسی | وضعیت عادی | آستانه هشدار (Warning) | آستانه بحرانی (Critical) |
| :--- | :--- | :--- | :--- | :--- |
| سلامت کانتینرها | `docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps` | هر ۴ سرویس `Up` و `postgres (healthy)` | هرگونه ری‌استارت غیرمنتظره | توقف یا `unhealthy` شدن هر سرویس |
| نقطه سلامت API | `curl -fsS http://127.0.0.1:8080/api/v1/health` | `HTTP 200 {"status":"ok"}` | تاخیر پاسخ `> 2s` | `HTTP 503 DEPENDENCY_UNAVAILABLE` یا عدم پاسخ |
| فضای دیسک `postgres_data` و میزبان | `df -h` و `docker system df` | مصرف `< 75%` | `75%–84%` | `>= 85%` (اقدام فوری پیش از `90%`) |
| فضای دیسک `vault_blob_storage` | `df -h` روی مسیر حجم‌های Docker | مصرف `< 75%` | `75%–84%` | `>= 85%` |
| فایل‌های مانده در `staging/` | `docker compose ... exec -T backend find /var/lib/archive-vault/staging -type f -mmin +60` | `0` فایل قدیمی | `1–5` فایل قدیمی‌تر از `60` دقیقه | انباشت مداوم فایل‌های `.tmp` |
| اتصالات و قفل‌های PostgreSQL | کوئری فقط‌خواندنی `pg_stat_activity` و `pg_locks` | بدون کوئری معطل طولانی (`idle in transaction`) | اتصالات `> 70%` `max_connections` | قفل مسدودکننده یا خطای اتصال |
| نرخ خطاهای امنیتی / بحرانی | بررسی لاگ‌های `nginx` و `backend` | `0` خطای `503 AUDIT_UNAVAILABLE` و `0` خطای `500 INTEGRITY_VERIFICATION_FAILED` | افزایش `429 RATE_LIMITED` یا `401` غیرعادی | **حتی `1` رخداد** `503 AUDIT_UNAVAILABLE` یا `500 INTEGRITY_VERIFICATION_FAILED` |

فرمان‌های پایش فقط‌خواندنی پایگاه داده (با نقش `archive_migrator` یا `archive_runtime` صرفاً `SELECT`):

```bash
# تعداد اتصالات فعال و وضعیت کوئری‌ها
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT state, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY state;"'

# حجم پایگاه داده و تعداد رکوردهای ممیزی
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size, (SELECT count(*) FROM audit_logs) AS audit_rows, (SELECT count(*) FROM document_versions) AS version_rows;"'
```

### ۶.۲ آگاهی از پاک‌سازی خودکار لاگ‌ها (`SensitiveDataRedactionFilter`)

در زمان راه‌اندازی `backend` و هر دو CLI (`bootstrap_super_admin` و `set_user_password`)، فیلتر `SensitiveDataRedactionFilter` (`backend/app/infrastructure/logging_redaction.py`) روی لاگر ریشه نصب می‌شود و به‌طور خودکار موارد زیر را پیش از چاپ در لاگ با `[REDACTED]` یا `[REDACTED_BINARY_PAYLOAD]` جایگزین می‌کند:
- هدرهای `Authorization`، `Cookie`، `Set-Cookie` و توکن‌های `Bearer` / `Basic`
- توکن‌های JWT و توکن‌های نشست محلی `avs_*`
- گذرواژه‌های رشته اتصال PostgreSQL (`DATABASE_URL` و `DATABASE_MIGRATION_URL`) و کلیدهای خصوصی PEM
- هش‌های `scrypt` و کلیدهای ساختاری حساس (`password`، `secret`، `token`، `api_key`، `file_bytes` و محتوای باینری)

> **هشدار عملیاتی**: وجود این فیلتر به معنای آزادی چاپ اسرار در اسکریپت‌های راهبری نیست. راهبران باید هنگام ارسال لاگ به سامانه پایش مرکزی سازمان یا ثبت تیکت، صرفاً شناسه درخواست `X-Request-ID`، کد وضعیت HTTP و کد خطای سامانه را گزارش دهند و هرگز محتوای `deploy/.env` یا توکن `avs_*` را در گزارش‌ها کپی نکنند.

### ۶.۳ سیگنال‌های بحرانی Fail-Closed و نحوه واکنش فوری

| کد HTTP و کد خطا | معنای فنی در هسته سامانه | علل محتمل | واکنش فوری راهبر (ممنوعیت‌ها و اقدام) |
| :--- | :--- | :--- | :--- |
| **`503 AUDIT_UNAVAILABLE`** | ثبت اجباری رویداد در `audit_logs` شکست خورده و عملیات به‌صورت Fail-Closed لغو (`ROLLBACK`) شده است. | پر شدن دیسک `postgres_data`، از دسترس خارج شدن `postgres`، قفل شدید جدول یا تغییر ناخواسته مجوز `INSERT` برای `archive_runtime`. | ۱. بررسی فوری `df -h` و لاگ `postgres`. ۲. **ممنوعیت مطلق**: هرگز `audit_logs` را `TRUNCATE` یا حذف نکنید و تریگر `trg_audit_logs_immutable` را دستکاری ننمایید. ۳. اجرای سناریوهای ۲ یا ۳ در [DRP.md](./DRP.md). |
| **`500 INTEGRITY_VERIFICATION_FAILED`** | محاسبه مجدد `SHA-256` فایل روی دیسک پیش از ارسال دانلود با `document_versions.sha256_digest` مطابقت نداشته و ارسال فایل متوقف شده است. | خرابی دیسک/فایل‌سیستم در `vault_blob_storage`، قطع ناقص کپی‌برداری یا دستکاری غیرمجاز فایل روی میزبان. | ۱. ثبت `X-Request-ID` و نگهداری شواهد لاگ (بدون بازنویسی فایل معیوب). ۲. بررسی سلامت دیسک میزبان (`dmesg` / خطاهای I/O). ۳. راستی‌آزمایی کل فایل‌های `blobs/` در برابر دیتابیس و بازیابی فایل سالم از آخرین بکاپ تاییدشده طبق [BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md). |
| **`503 DEPENDENCY_UNAVAILABLE`** | شکست بررسی سلامت در `/api/v1/health`. | قطع اتصال به `postgres` یا عدم وجود/خطای دسترسی روی `/var/lib/archive-vault/{blobs,staging}`. | بررسی وضعیت کانتینر `postgres`، لاگ `backend` و مالکیت `10001:10001` روی حجم `vault_blob_storage`. |
| **`429 RATE_LIMITED`** | عبور از سقف نرخ ورود (`20` درخواست در `60` ثانیه برای هر IP یا `10` درخواست برای هر نام کاربری). | تلاش غیرمجاز حدس گذرواژه یا ارسال نادرست `X-Real-IP` (تجمیع همه کاربران پشت یک IP NAT). | بررسی لاگ `nginx` برای تشخیص IP مبدا؛ در صورت وجود پروکسی بالادستی، اطمینان از انتقال صحیح `X-Real-IP`. |

---

## بخش ۷ — دستورالعمل ارتقای نسخه‌مند و بازگشت سریع به نسخه قبلی (`Upgrade & Rollback`) با حفظ داده‌ها

> **مسیر خودکار استاندارد ارتقا و بازگشت نسخه (برش ۱۲)**:
> اسکریپت `./scripts/ops/upgrade.sh` به‌صورت خودکار پیش‌بررسی (`preflight.sh`)، **بکاپ هماهنگ و رمزنگاری‌شده اجباری پیش از ارتقا** (`backup.sh --label pre-upgrade`)، تشخیص پویای تغییر اسکیما (`alembic current` در برابر `alembic heads`)، اعمال شرطی مایگریشن، راه‌اندازی ترتیبی، `smoke-check.sh` و ثبت ژورنال خارج از مخزن را اجرا می‌کند. در صورت هرگونه خطا، بلافاصله `nginx`/`frontend`/`backend` را متوقف کرده (هرگز `down -v` یا `alembic downgrade` کورکورانه اجرا نمی‌کند) و فرمان دقیق بازگشت **شاخه A** یا **شاخه B** را چاپ می‌نماید:
>
> ```bash
> # پیش‌نمایش امن ارتقا بدون هیچ تغییر یا ساخت ایمیج
> ./scripts/ops/upgrade.sh --key-file /etc/archive-documents-keys/backup.passphrase --dry-run
>
> # اجرای واقعی ارتقا (در سرور آفلاین پرچم --offline اضافه شود)
> ./scripts/ops/upgrade.sh --key-file /etc/archive-documents-keys/backup.passphrase
>
> # بازگشت صریح شاخه A (کدی/ایمیجی بدون تغییر اسکیما) به کامیت پایدار قبلی
> ./scripts/ops/upgrade.sh --rollback-branch-a --to-ref <STABLE_REF>
> ```

هرگاه پس از استقرار یک نسخه جدید، هر یک از آزمون‌های `Smoke Test` (بخش ۵) شکست بخورد یا نقص عملیاتی بحرانی مشاهده شود، بازگشت باید **بدون اتلاف وقت و دقیقاً بر اساس درخت تصمیم زیر** انجام شود.

> **قانون طلایی حفظ داده در Rollback**: اجرای دستور `docker compose down -v` **اکیداً ممنوع** است؛ پرچم `-v` حجم‌های پایدار `postgres_data` و `vault_blob_storage` را به‌طور کامل نابود می‌کند!

### ۷.۱ درخت تصمیم بازگشت نسخه

| وضعیت ارتقا | آیا مایگریشن Alembic جدیدی اجرا شده یا ساختار داده تغییر کرده است؟ | شاخه مجاز Rollback |
| :--- | :---: | :--- |
| تغییر صرفاً در کد `backend`، `frontend` یا ایمیج‌ها (سرِ اسکیما همچنان `0004_username_password_auth`) | **خیر** | **شاخه A — بازگشت سریع کد/ایمیج** (`RTO <= 15–30 min`، بدون دستکاری دیتابیس) |
| اجرای مایگریشن Alembic جدید (فراتر از `0004_username_password_auth`) یا بروز خطای داده‌ای پس از ارتقا | **بله** | **شاخه B — بازگشت آگاه از اسکیما با بازیابی هماهنگ بکاپ پیش از ارتقا** (`RTO <= 60 min`) |

### ۷.۲ شاخه A — بازگشت صرفاً کدی / ایمیجی (بدون تغییر اسکیما)

```bash
# ۱. ثبت لاگ‌های عیب‌یابی نسخه معیوب پیش از توقف سرویس‌ها (خارج از مخزن Git)
ROLLBACK_LOG_DIR="/tmp/archive-rollback-logs-$(date -u +%Y%m%d_%H%M%S)"
mkdir -p "${ROLLBACK_LOG_DIR}" && chmod 0700 "${ROLLBACK_LOG_DIR}"
docker compose --env-file deploy/.env -f deploy/docker-compose.yml logs --tail=500 backend nginx frontend > "${ROLLBACK_LOG_DIR}/stack.log"

# ۲. توقف سرویس‌های لایه برنامه (postgres و حجم‌های پایدار دست‌نخورده باقی می‌مانند)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml stop nginx frontend backend

# ۳. بازگشت مخزن به کامیت یا تگ پایدار قبلی (مثال: 6e9fa2b)
git checkout 6e9fa2b
git rev-parse --short HEAD

# ۴. بازسازی ایمیج‌های نسخه پایدار (یا در محیط آفلاین: بارگذاری بسته ایمیج نسخه قبلی با docker load)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml build backend frontend

# ۵. راه‌اندازی مجدد سرویس‌ها به ترتیب (بدون حذف حجم‌ها)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --no-deps backend
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --no-deps frontend
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --no-deps nginx

# ۶. راستی‌آزمایی فوری پس از Rollback
docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec -T backend alembic current
curl -fsS http://127.0.0.1:8080/api/v1/health
```

در پایان، کل چک‌لیست `Smoke Test` بخش ۵.۲ (سلامت، هدرهای امنیتی، `401` و قرارداد OpenAPI `30/37`) را مجدداً اجرا و تأیید کنید.

### ۷.۳ شاخه B — بازگشت آگاه از اسکیما (Point-in-Time DB + Blob Restore)

در سامانه‌ای با تریگرهای تغییرناپذیری (`42501`) و پیوند دقیق میان جدول `document_versions` و فایل‌های `vault_blob_storage/blobs`، اجرای کورکورانه `alembic downgrade` ممکن است باعث ناسازگاری متادیتا با فایل‌های روی دیسک یا شکست روی محدودیت‌های ممیزی شود. بنابراین، روش قطعی و ایمن برای بازگشت از ارتقای دارای تغییر اسکیما، **بازگردانی هماهنگ بکاپ اجباری پیش از ارتقا** است:

1. ترافیک کاربران را فوراً متوقف کنید (`docker compose --env-file deploy/.env -f deploy/docker-compose.yml stop nginx frontend backend`).
2. لاگ‌های عیب‌یابی را مشابه گام ۱ شاخه A ذخیره کنید.
3. مخزن سورس را به کامیت/تگ پایدار پیش از ارتقا (مثلاً `6e9fa2b`) برگردانید و ایمیج‌های پایدار را آماده کنید.
4. بسته بکاپ اجباری پیش از ارتقا (`db_<timestamp>.dump` و `blobs_<timestamp>.tar.gz` همراه با `SHA256SUMS`) را رمزگشایی و چک‌سام آن را تأیید کنید.
5. عملیات بازیابی تمیز و هماهنگ پایگاه داده (مقداردهی مجدد `init-roles.sql` + `pg_restore` با نقش `archive_migrator`) و بازگردانی `blobs/` به همراه بازسازی `staging/` با مالکیت `10001:10001` (`0700`/`0640`) را دقیقاً مطابق **[BACKUP_AND_RESTORE.md](./BACKUP_AND_RESTORE.md)** و سناریوی ۴ در **[DRP.md](./DRP.md)** اجرا نمایید.
6. سرویس‌های `backend`، `frontend` و `nginx` نسخه پایدار را بالا بیاورید و موارد زیر را پیش از بازگشایی دسترسی کاربران تأیید کنید:
   - تطابق `alembic current` با نسخه پایدار (`0004_username_password_auth (head)`)
   - پاسخ `200 {"status":"ok"}` از `/api/v1/health`
   - آزمون دانلود با راستی‌آزمایی `SHA-256` روی اسناد موجود
   - فعال بودن تریگرهای `42501` روی `audit_logs` و `document_versions`

### ۷.۴ الزام دائمی هم‌گامی اسکریپت‌های عملیاتی در نسخه‌ها و برش‌های بعدی (`Version-Sync & Upgrade Parity Rule`)

مطابق قاعده دائمی ثبت‌شده در [scripts/ops/README.md](../../scripts/ops/README.md)، در تمام برش‌ها و نسخه‌های آینده سامانه، هیچ تغییری در متغیرهای محیطی (`deploy/.env.example` / `config.py`)، مایگریشن‌های Alembic، جداول عمومی PostgreSQL، ساختار `deploy/`، مسیرهای ذخیره‌سازی، ابزارهای CLI یا قرارداد OpenAPI مجاز به عبور از **Gate 4** و **Gate 5** نیست مگر آنکه هم‌گامی اسکریپت‌های `scripts/ops/*.sh` با نسخه جدید بررسی، در صورت نیاز به‌روزرسانی و با `bash -n` و آزمون ایزوله راستی‌آزمایی شده باشد.

---

## بخش ۸ — وضعیت نهایی استقرار و پورت `8080`

- **وضعیت نهایی استقرار (سرور اصلی)**: پس از `Restart` سرور، دسترسی سامانه به‌صورت پایدار برقرار است و کانتینر `nginx` روی پورت تثبیت‌شده `8080` (`NGINX_HTTP_PORT=8080`) با نگاشت Docker دقیقاً `8080:8080` فعال است.
- **مرزبندی محیط‌ها**: لپ‌تاپ توسعه صرفاً محیط دولوپ و شبیه‌سازی ایزوله است و هیچ ارتباط شبکه‌ای با سرور اصلی و کلاینت واسط ندارد؛ از این‌رو تست‌های نهایی مرجع و ملاک تأیید عملیاتی منحصراً مربوط به **سرور اصلی** است.
- **چک‌لیست راستی‌آزمایی پس از استقرار / پس از `Restart` سرور اصلی**:
  - [ ] بررسی وضعیت پایدار هر ۴ کانتینر و تأیید نگاشت `8080:8080` برای کانتینر `nginx`
  - [ ] تست سلامت اندپوینت `/api/v1/health` روی پورت `8080` و دریافت `200 {"status":"ok"}`
  - [ ] اطمینان از خالی بودن زنجیره `DOCKER-USER` از قوانین مزاحم/مسدودکننده در وضعیت فعلی سرور
  - [ ] اطمینان از عدم وجود و عدم ردیابی فایل `.env` در Git

```bash
# ۱. بررسی وضعیت کانتینرها و نگاشت پورت 8080:8080
docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps

# ۲. تست سلامت سرویس روی پورت 8080
curl -fsS -w "\nHTTP_CODE=%{http_code}\n" http://127.0.0.1:8080/api/v1/health

# ۳. اطمینان از خالی بودن زنجیره DOCKER-USER (صرفاً قانون پیش‌فرض RETURN بدون قاعده مسدودکننده)
sudo iptables -S DOCKER-USER

# ۴. اطمینان از عدم وجود deploy/.env در ردیابی Git (خروجی هر دو باید فاقد .env باشد)
git ls-files deploy/.env
git status --short
```

---

## پیوست الف — راهنمای اختیاری فعال‌سازی TLS 1.2 / 1.3 روی پورت `:443` (پس از فاز پایلوت — غیرمسدودکننده)

> **تذکر مهم (`Q4`)**: اجرای این پیوست برای شروع فاز پایلوت داخلی **الزامی نیست** و صرفاً به عنوان مرجع استاندارد برای سخت‌سازی پس از پایلوت یا ارائه سرویس خارج از شبکه داخلی محدودشده تدوین شده است.

برای فعال‌سازی HTTPS بدون هیچ تغییری در فایل‌های قفل‌شده `deploy/docker-compose.yml` و `deploy/nginx/nginx.conf`:

1. یک نمونه `Nginx` روی خود سیستم‌عامل میزبان نصب کرده و گواهی دیجیتال صادرشده توسط مرجع صدور گواهی سازمانی (CA داخلی) و کلید خصوصی آن را با سطح دسترسی `0600` (متعلق به `root:root`) در `/etc/ssl/archive-documents/` مستقر کنید.
2. از طریق فایروال میزبان (`DOCKER-USER` / `ufw`)، دسترسی بیرونی به پورت `8080/tcp` را به‌طور کامل مسدود کرده و صرفاً دسترسی لوپ‌بک (`127.0.0.1:8080`) و پورت `443/tcp` را از زیرشبکه‌های مجاز باز نگه دارید.
3. پیکربندی نمونه `Nginx` میزبان (تطابق کامل با `client_max_body_size 55m`، `proxy_request_buffering off` و انتقال `X-Real-IP` برای `LoginRateLimiter`):

```nginx
server {
    listen 443 ssl http2;
    server_name archive.internal.example;

    ssl_certificate     /etc/ssl/archive-documents/fullchain.pem;
    ssl_certificate_key /etc/ssl/archive-documents/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_session_timeout 10m;

    server_tokens off;
    client_max_body_size 55m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_request_buffering off;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }
}
```

> هنگام فعال‌سازی این لایه در آینده، توجه کنید که `deploy/nginx/nginx.conf` به `backend` هدر `X-Real-IP: $remote_addr` ارسال می‌کند؛ در صورت نیاز به حفظ IP واقعی کلاینت پس از افزودن پروکسی میزبان در فاز پس از پایلوت، تغییر تنظیمات اعتماد به پروکسی (`set_real_ip_from 127.0.0.1; real_ip_header X-Real-IP;`) باید در چارچوب یک برش SDD جدید و مصوب اعمال شود.
