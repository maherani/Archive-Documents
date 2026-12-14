# دفترچه راهنمای پشتیبان‌گیری هماهنگ، رمزنگاری و بازیابی بدون اتلاف داده (Backup & Restore Runbook)

**سامانه**: Archive-Documents (خزانه آرشیو اسناد)  
**نسخه خط پایه (Baseline)**: کامیت پایدار `6e9fa2b` روی شاخه `002-vault-ui-redesign`  
**سرِ اسکیمای پایگاه داده (Alembic Head)**: `0004_username_password_auth (head)`  
**هدف نقطه بازیابی مصوب پایلوت (`RPO`)**: حداکثر `24` ساعت (پشتیبان‌گیری شبانه + بکاپ اجباری پیش از هر ارتقا/تغییر)  
**رمزنگاری استاندارد در سکون (`Q3`)**: `OpenSSL` (`aes-256-cbc` با `-pbkdf2 -iter 600000 -salt`)  
**انتقال خارج از سرور (`Q3`)**: `SSH`/`rsync` (یا `scp`) همراه با راستی‌آزمایی `SHA256SUMS` در مقصد راه دور  
**اسناد مکمل**: [DEPLOYMENT_RUNBOOK.md](./DEPLOYMENT_RUNBOOK.md) · [DRP.md](./DRP.md) · [PILOT_READINESS_CHECKLIST.md](./PILOT_READINESS_CHECKLIST.md) · [scripts/ops/README.md](../../scripts/ops/README.md)

---

## بخش ۱ — معماری ثبات دوحجمی (Dual-Volume Consistency)

وضعیت پایدار سامانه Archive-Documents در **دو حجم مجزای Docker** ذخیره می‌شود و هرگونه پشتیبان‌گیری معتبر باید هر دو حجم را در یک نقطه زمانی هم‌تراز (`Consistent`) ثبت کند:

| حجم پایدار | سرویس مالک | محتوای حیاتی | الزامات امنیتی و مجوزها |
| :--- | :--- | :--- | :--- |
| `postgres_data` | `postgres` (`postgres:16-alpine`) | `14` جدول آرشیوی (`users`، `groups`، `group_memberships`، `folders`، `folder_closure`، `folder_creation_requests`، `group_folder_permissions`، `documents`، `document_versions`، `system_tags`، `folder_system_tags`، `document_system_tags`، `audit_logs`، `auth_sessions`) + `alembic_version` + تابع `SECURITY DEFINER` (`purge_soft_deleted_document`) + تریگرهای `42501` + نقش‌های `archive_migrator` و `archive_runtime` | نقش مهاجرت `archive_migrator` برای دامپ/بازیابی؛ نقش کم‌دسترسی `archive_runtime` برای اجرا؛ تریگرهای `trg_audit_logs_immutable` و `trg_document_versions_immutable` |
| `vault_blob_storage` (`/var/lib/archive-vault`) | `backend` (`UID:GID 10001:10001`) | پوشه `blobs/<h0:2>/<h2:4>/<uuid>` (فایل‌های باینری تغییرناپذیر مطابق `document_versions.storage_key` و `sha256_digest`)؛ پوشه `staging/` صرفاً فایل‌های موقت بارگذاری در حال انجام است و **نباید** در بکاپ وارد شود. | مالکیت دقیق `10001:10001`؛ دسترسی پوشه‌ها `0700` و دسترسی فایل‌های باینری `0640` |

### چرا هماهنگی زمانی میان پایگاه داده و فایل‌های `blobs/` حیاتی است؟

1. **در زمان بارگذاری سند**: هسته سامانه ابتدا فایل را در `staging/` استریم و هش `SHA-256` را محاسبه می‌کند، سپس فایل را به‌صورت اتمیک به `blobs/` منتقل می‌کند و در نهایت تراکنش PostgreSQL را `COMMIT` می‌نماید (در صورت لغو تراکنش، فایل تازه پاک می‌شود).
2. **در زمان حذف دائمی مرحله ۲ (Stage-2 Permanent Purge)**: سامانه ابتدا رکوردهای حذف‌شده را در پایگاه داده `COMMIT` می‌کند و بلافاصله پس از آن، فایل‌های بی‌ارجاع را از `blobs/` پاک می‌نماید.
3. **نتیجه عملیاتی**: اگر هنگام اجرای یک بکاپ آنلاین بدون توقف، عملیات حذف مرحله ۲ هم‌زمان رخ دهد، ممکن است یک ردیف در `pg_dump` به فایلی اشاره کند که چند ثانیه بعد پیش از اتمام `tar` از `blobs/` پاک شده است (ارجاع معلق و شکست `500 INTEGRITY_VERIFICATION_FAILED` در بازیابی).

---

## بخش ۲ — سیاست و زمان‌بندی پشتیبان‌گیری مصوب پایلوت (`Q2`)

### ۲.۱ روش اصلی پایلوت: پشتیبان‌گیری شبانه با توقف کوتاه (`Nightly Quiesced Maintenance Snapshot`)

مطابق تصمیم مصوب پایلوت (`Q2`):
- **پنجره بکاپ شبانه**: هر شب در ساعت کم‌تردد (مثلاً `02:00` به وقت محلی) کانتینر `backend` به مدت کوتاه (در ابعاد پایلوت حدود `15` تا `30` ثانیه) متوقف می‌شود، در حالی که `postgres` همچنان روشن می‌ماند.
- با توقف کوتاه `backend`، هیچ نوشتن، بارگذاری یا حذف مرحله ۲ هم‌زمان انجام نمی‌شود و تصویر پایگاه داده (`db_<TS>.dump`) و فایل‌های آرشیو (`blobs_<TS>.tar.gz`) با **تضمین ۱۰۰٪ ثبات اتمیک** تولید می‌شوند.
- **بکاپ اجباری پیش از ارتقا یا تغییر (Pre-Upgrade Snapshot)**: پیش از هرگونه ارتقای کد، اجرای مایگریشن Alembic یا تغییر زیرساختی، اجرای دستی همین فرآیند بکاپ **الزامی** است.
- **حداکثر نقطه اتلاف داده (`RPO`)**: در حالت استاندارد پایلوت `<= 24` ساعت (و در صورت نیاز سازمانی قابل افزایش به ۲ یا ۴ نوبت در شبانه‌روز برای کاهش `RPO` به `<= 6` ساعت بدون هیچ تغییر کدی).

### ۲.۲ روش جایگزین غیراصلی (فقط در شرایطی که توقف کوتاه `backend` ممکن نباشد)

در شرایط اضطراری که توقف `15–30` ثانیه‌ای `backend` مقدور نیست، می‌توان از **بکاپ آنلاین مرتب‌شده (Ordered MVCC Snapshot)** استفاده کرد **مشروط به رعایت هم‌زمان دو قید الزامی**:
1. تعلیق اداری کامل هرگونه عملیات حذف دائمی مرحله ۲ (`POST /api/v1/admin/documents/{id}/purge`) در طول پنجره بکاپ؛
2. اجرای قطعی `pg_dump` (تصویر سازگار MVCC) **پیش از** آرشیو گرفتن از پوشه `blobs/` (تا هیچ `storage_key` ثبت‌شده در دامپ، در لحظه آرشیو فایل‌ها غایب نباشد).

> روش پیش‌فرض و رسمی پایلوت، **روش ۲.۱ (توقف کوتاه `backend`)** است.

---

## بخش ۳ — اجرای گام‌به‌گام بکاپ هماهنگ، تولید `manifest.json` و `SHA256SUMS`

> **مسیر خودکار استاندارد با `scripts/ops/backup.sh` (پیشنهادی — برش ۱۲)**:
> اسکریپت `./scripts/ops/backup.sh` تمامی مراحل بخش ۳ و ۴ را به‌صورت اتمیک با توقف کوتاه `backend` و `trap` بازیابی خودکار، کشف **پویای** همه جداول عمومی از `pg_tables`، حذف `staging/`، رمزنگاری `OpenSSL` (`aes-256-cbc -pbkdf2 -iter 600000 -salt`)، گارد خروج مسیر و کلید (`0600`) از مخزن، حالت `--dry-run` و انتقال اختیاری `--offhost` (`SSH`/`rsync` + راستی‌آزمایی راه دور) اجرا می‌کند:
>
> ```bash
> # ۱. پیش‌نمایش امن بدون توقف سرویس یا ایجاد فایل (Dry-Run)
> ./scripts/ops/backup.sh --key-file /etc/archive-documents-keys/backup.passphrase --dry-run
>
> # ۲. اجرای بکاپ هماهنگ شبانه محلی (خارج از مخزن)
> ./scripts/ops/backup.sh --key-file /etc/archive-documents-keys/backup.passphrase --label nightly
>
> # ۳. اجرای بکاپ هماهنگ به همراه انتقال امن SSH/rsync و راستی‌آزمایی SHA256SUMS روی سرور ثانویه/NAS
> ./scripts/ops/backup.sh \
>   --key-file /etc/archive-documents-keys/backup.passphrase \
>   --label nightly \
>   --offhost \
>   --remote-target "<BACKUP_SSH_USER>@<BACKUP_NAS_OR_HOST_IP>:/srv/archive-documents-backups/pilot" \
>   --ssh-key /etc/archive-documents-keys/backup_transfer_ed25519
> ```
>
> گام‌های دستی زیر جهت شفافیت کامل معماری و ممیزی عملیاتی حفظ شده‌اند.

> **قانون بهداشت مخزن**: مسیر کاری بکاپ (`BACKUP_BASE`) باید **کاملاً خارج از مخزن Git** (مانند `/var/backups/archive-documents` یا `~/archive-documents-backups`) با سطح دسترسی `0700` باشد. همچنین از همان ایمیج ساخته‌شده `backend` (دارای **GNU `tar`** با پشتیبانی `--numeric-owner` و بدون نیاز به دریافت ایمیج اضافه در محیط‌های آفلاین) برای آرشیو `vault_blob_storage` استفاده می‌شود.

### گام ۱ — آماده‌سازی مسیر کاری امن خارج از مخزن

```bash
set -euo pipefail

REPO_DIR="/path/to/Archive-Documents"   # مسیر مخزن روی سرور پایلوت
BACKUP_BASE="/var/backups/archive-documents"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="${BACKUP_BASE}/staging-${TS}"
OUT_DIR="${BACKUP_BASE}/bundles/${TS}"

umask 077
mkdir -p "${WORK_DIR}" "${OUT_DIR}"
chmod 0700 "${BACKUP_BASE}" "${WORK_DIR}" "${OUT_DIR}"

cd "${REPO_DIR}"
```

### گام ۲ — توقف کوتاه `backend`، تهیه بکاپ هماهنگ DB + `blobs/` و شروع مجدد فوری `backend`

استفاده از `trap` تضمین می‌کند که حتی در صورت بروز خطا در میانه اسکریپت، سرویس `backend` دوباره روشن شود:

```bash
COMPOSE="docker compose --env-file deploy/.env -f deploy/docker-compose.yml"
restart_backend() {
  ${COMPOSE} start backend >/dev/null 2>&1 || true
}
trap restart_backend EXIT

# ۱. توقف کوتاه backend برای ثبات اتمیک دو حجم (postgres همچنان روشن می‌ماند)
${COMPOSE} stop backend

# ۲. تهیه دامپ باینری فشرده PostgreSQL 16 با نقش archive_migrator (شامل اسکیما، داده‌ها، توابع، تریگرها و GRANTها)
${COMPOSE} exec -T postgres sh -c \
  'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=6 --no-password' \
  > "${WORK_DIR}/db_${TS}.dump"

# ۳. آرشیو پوشه blobs/ با حفظ مالکیت عددی 10001:10001 و حذف کامل پوشه موقت staging/
# استفاده از ایمیج backend (دارای GNU tar) با استریم به خروجی استاندارد برای سازگاری آفلاین و بدون تداخل UID میزبان
${COMPOSE} run --rm --no-deps -T --entrypoint "" backend \
  tar --numeric-owner -czf - -C /var/lib/archive-vault blobs \
  > "${WORK_DIR}/blobs_${TS}.tar.gz"

# ۴. جمع‌آوری فراداده‌های راستی‌آزمایی پیش از روشن کردن مجدد backend (نقطه زمانی دقیقاً یکسان)
ALEMBIC_REV=$(${COMPOSE} run --rm --no-deps -T backend alembic current 2>/dev/null | head -n 1 | tr -d '\r')
GIT_SHA=$(git rev-parse --short HEAD)
BLOB_FILE_COUNT=$(tar -tzf "${WORK_DIR}/blobs_${TS}.tar.gz" | awk '!/\/$/' | wc -l | tr -d ' ')

ROW_COUNTS_JSON=$(${COMPOSE} exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "
SELECT json_object_agg(tbl, cnt) FROM (
  SELECT '\''users'\'' AS tbl, count(*) AS cnt FROM users UNION ALL
  SELECT '\''groups'\'', count(*) FROM groups UNION ALL
  SELECT '\''group_memberships'\'', count(*) FROM group_memberships UNION ALL
  SELECT '\''folders'\'', count(*) FROM folders UNION ALL
  SELECT '\''folder_closure'\'', count(*) FROM folder_closure UNION ALL
  SELECT '\''folder_creation_requests'\'', count(*) FROM folder_creation_requests UNION ALL
  SELECT '\''group_folder_permissions'\'', count(*) FROM group_folder_permissions UNION ALL
  SELECT '\''documents'\'', count(*) FROM documents UNION ALL
  SELECT '\''document_versions'\'', count(*) FROM document_versions UNION ALL
  SELECT '\''system_tags'\'', count(*) FROM system_tags UNION ALL
  SELECT '\''folder_system_tags'\'', count(*) FROM folder_system_tags UNION ALL
  SELECT '\''document_system_tags'\'', count(*) FROM document_system_tags UNION ALL
  SELECT '\''audit_logs'\'', count(*) FROM audit_logs UNION ALL
  SELECT '\''auth_sessions'\'', count(*) FROM auth_sessions
) s;
"')

# ۵. روشن کردن فوری backend و بررسی سلامت
${COMPOSE} start backend
trap - EXIT
curl -fsS http://127.0.0.1:8080/api/v1/health
```

### گام ۳ — تولید `manifest_<TS>.json`، چک‌سام داخلی `SHA256SUMS` و بسته‌بندی یکپارچه

```bash
# تولید manifest.json شامل متادیتای دقیق برای راستی‌آزمایی پس از بازیابی
TS="${TS}" GIT_SHA="${GIT_SHA}" ALEMBIC_REV="${ALEMBIC_REV}" \
BLOB_FILE_COUNT="${BLOB_FILE_COUNT}" ROW_COUNTS_JSON="${ROW_COUNTS_JSON}" \
python3 - <<'PY' > "${WORK_DIR}/manifest_${TS}.json"
import json, os
manifest = {
    "timestamp_utc": os.environ["TS"],
    "git_commit": os.environ["GIT_SHA"],
    "alembic_revision": os.environ["ALEMBIC_REV"],
    "backup_mode": "quiesced_maintenance_snapshot",
    "artifacts": {
        "database_dump": f"db_{os.environ['TS']}.dump",
        "blobs_archive": f"blobs_{os.environ['TS']}.tar.gz",
    },
    "blob_file_count": int(os.environ["BLOB_FILE_COUNT"]),
    "table_row_counts": json.loads(os.environ["ROW_COUNTS_JSON"]),
}
print(json.dumps(manifest, indent=2, sort_keys=True))
PY

# تولید SHA256SUMS داخلی برای هر سه فایل داخل بسته
(
  cd "${WORK_DIR}"
  sha256sum "db_${TS}.dump" "blobs_${TS}.tar.gz" "manifest_${TS}.json" > SHA256SUMS
  sha256sum -c SHA256SUMS
)

# تجمیع بسته یکپارچه خام جهت رمزنگاری
tar -cf "${WORK_DIR}/archive_bundle_${TS}.tar" -C "${WORK_DIR}" \
  "db_${TS}.dump" "blobs_${TS}.tar.gz" "manifest_${TS}.json" SHA256SUMS
```

---

## بخش ۴ — رمزنگاری استاندارد با `OpenSSL`، نگهداری کلید و انتقال امن خارج از سرور (`Q3`)

### ۴.۱ مدیریت و نگهداری کلید رمزنگاری (Off-Host / Off-Repo Key Custody)

1. **تولید کلید/عبارت عبور با آنتروپی بالا (فقط یک‌بار هنگام راه‌اندازی یا در دوره‌های چرخش کلید)**:
   ```bash
   # فایل کلید صرفاً با دسترسی 0600 در مسیر محافظت‌شده روی میزبان بکاپ و یک نسخه پشتیبان آفلاین در گاوصندوق امن سازمان
   sudo mkdir -p /etc/archive-documents-keys && sudo chmod 0700 /etc/archive-documents-keys
   openssl rand -base64 48 | sudo tee /etc/archive-documents-keys/backup.passphrase >/dev/null
   sudo chmod 0600 /etc/archive-documents-keys/backup.passphrase
   ```
2. **قوانین غیرقابل‌تخطی نگهداری کلید**:
   - کلید رمزنگاری **هرگز** نباید داخل مخزن Git، داخل `deploy/.env` یا کنار فایل‌های بکاپ روی سرور ثانویه/NAS ذخیره شود.
   - یک نسخه آفلاین/فیزیکی از کلید (در پاکت مهروموم‌شده یا مخزن آفلاین مدیر ارشد سامانه) **باید** خارج از سرور اصلی نگهداری شود؛ در صورت نابودی کامل سرور اصلی (سناریوی ۵ در `DRP.md`)، بدون این کلید، بکاپ‌های رمزنگاری‌شده قابل بازیابی نخواهند بود.

### ۴.۲ رمزنگاری بسته با `OpenSSL` (`aes-256-cbc` + `pbkdf2` `-iter 600000` `-salt`)

```bash
KEY_FILE="/etc/archive-documents-keys/backup.passphrase"
ENC_FILE="${OUT_DIR}/archive_bundle_${TS}.tar.gz.enc"

# فشرده‌سازی و رمزنگاری استاندارد با OpenSSL (بدون نمایش کلید در ps)
gzip -c "${WORK_DIR}/archive_bundle_${TS}.tar" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
      -pass "file:${KEY_FILE}" \
      -out "${ENC_FILE}"

chmod 0600 "${ENC_FILE}"

# تولید فایل چک‌سام بیرونی برای راستی‌آزمایی پس از انتقال خارج از سرور
(
  cd "${OUT_DIR}"
  sha256sum "archive_bundle_${TS}.tar.gz.enc" > SHA256SUMS
  chmod 0600 SHA256SUMS
)

# پاک‌سازی فوری فایل‌های خام رمزنگاری‌نشده از مسیر staging موقت
rm -rf "${WORK_DIR}"
```

### ۴.۳ انتقال امن خارج از سرور (`SSH`/`rsync` یا `scp`) و راستی‌آزمایی راه دور

انتقال به سرور پشتیبان ثانویه یا NAS داخلی با احراز هویت کلید SSH اختصاصی (بدون گذرواژه تعاملی):

```bash
REMOTE_USER="<BACKUP_SSH_USER>"
REMOTE_HOST="<BACKUP_NAS_OR_HOST_IP>"
REMOTE_DIR="/srv/archive-documents-backups/pilot/${TS}"
SSH_KEY="/etc/archive-documents-keys/backup_transfer_ed25519"

# ۱. ایجاد پوشه مقصد با دسترسی محدود روی سرور ثانویه
ssh -i "${SSH_KEY}" -o BatchMode=yes -o StrictHostKeyChecking=accept-new \
  "${REMOTE_USER}@${REMOTE_HOST}" "mkdir -p '${REMOTE_DIR}' && chmod 0700 '${REMOTE_DIR}'"

# ۲. انتقال امن بسته رمزنگاری‌شده و SHA256SUMS با rsync روی SSH
rsync -avz --chmod=F600 -e "ssh -i ${SSH_KEY} -o BatchMode=yes" \
  "${OUT_DIR}/archive_bundle_${TS}.tar.gz.enc" \
  "${OUT_DIR}/SHA256SUMS" \
  "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_DIR}/"

# (جایگزین در صورت نبود rsync روی NAS مقصد: استفاده از scp -i "${SSH_KEY}" "${OUT_DIR}/archive_bundle_${TS}.tar.gz.enc" "${OUT_DIR}/SHA256SUMS" "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_DIR}/")

# ۳. راستی‌آزمایی اجباری SHA256SUMS در مقصد راه دور (عدم تطابق -> هشدار فوری به راهبر)
ssh -i "${SSH_KEY}" -o BatchMode=yes "${REMOTE_USER}@${REMOTE_HOST}" \
  "cd '${REMOTE_DIR}' && sha256sum -c SHA256SUMS"
```

---

## بخش ۵ — سیاست نگهداری بکاپ‌ها (`Retention Policy`) و زمان‌بندی خودکار پایلوت

| طبقه بکاپ | تناوب تولید | محل نگهداری | مدت نگهداری مصوب پایلوت | توضیح |
| :--- | :--- | :--- | :--- | :--- |
| **شبانه (`Daily`)** | هر شب ساعت `02:00` | نسخه محلی موقت + نسخه اصلی روی سرور ثانویه / NAS | `7` روز روی میزبان اصلی، `30` روز روی سرور ثانویه | تضمین `RPO <= 24h` |
| **هفتگی (`Weekly`)** | جمعه‌ها ساعت `02:00` | سرور ثانویه / NAS | `12` هفته (`~3` ماه) | حفاظت در برابر خطاهای دیرکشف |
| **پیش از ارتقا (`Pre-Upgrade`)** | پیش از هر تغییر نسخه یا مایگریشن | سرور ثانویه / NAS (برچسب‌گذاری با کامیت هدف) | حداقل `30` روز پس از پایداری ارتقا | مبنای Rollback شاخه B |
| **تمرین بازیابی (`Restore Drill`)** | پیش از شروع پایلوت + ماهانه | محیط ایزوله موقت (بدون تماس با دیتابیس زنده) | ثبت گزارش تاییدشده در مستندات عملیات | اثبات مستمر بازیابی‌پذیری صفر-اتلاف |

> برای زمان‌بندی شبانه، فراخوانی `./scripts/ops/backup.sh --key-file /etc/archive-documents-keys/backup.passphrase --label nightly --offhost --remote-target ... --ssh-key ...` را از طریق یک تایمر `systemd` یا `cron` شبانه اجرا کنید (لاگ‌های زمان‌دار با پالایش خودکار اسرار در `/var/log/archive-documents-ops` ثبت می‌شوند).

---

## بخش ۶ — دستورالعمل بازیابی کامل روی هدف تمیز (Clean-Target Full Restore)

> **مسیر خودکار محافظت‌شده با `scripts/ops/restore.sh` (پیشنهادی — برش ۱۲)**:
> اسکریپت `./scripts/ops/restore.sh` ابتدا (پیش از تماس با هر کانتینر یا دیتابیس) `SHA256SUMS` بیرونی، رمزگشایی `OpenSSL` و `SHA256SUMS` داخلی را راستی‌آزمایی می‌کند، بدون پرچم صریح `--yes-i-understand-clean-target` از اجرا سر باز می‌زند، در صورت وجود جدول قبلی بدون `--recreate-db` متوقف می‌شود، و پس از بازیابی، برابری `100%` پویای همه جداول `manifest.json`، `SHA-256` همه فایل‌های `blobs/`، مالکیت `10001:10001` (`0700`/`0640`) + بازسازی `staging/`، عدم تغییرپذیری `SQLSTATE 42501` تحت هر دو نقش و `smoke-check.sh` را خودکار تأیید می‌نماید:
>
> ```bash
> # ۱. راستی‌آزمایی رمزنگاری و چک‌سام بسته در حالت --dry-run (بدون لمس محیط هدف)
> ./scripts/ops/restore.sh \
>   --bundle "/var/backups/archive-documents/bundles/<TS_LABEL>" \
>   --key-file /etc/archive-documents-keys/backup.passphrase \
>   --dry-run
>
> # ۲. اجرای واقعی بازیابی روی هدف تمیز (در صورت بازسازی دیتابیس موجود --recreate-db اضافه شود)
> ./scripts/ops/restore.sh \
>   --bundle "/var/backups/archive-documents/bundles/<TS_LABEL>" \
>   --key-file /etc/archive-documents-keys/backup.passphrase \
>   --yes-i-understand-clean-target --recreate-db
> ```

> **قاعده حیاتی درباره تریگرهای عدم تغییرپذیری (`SQLSTATE 42501`)**: هرگز `pg_restore` را روی پایگاه داده کثیف و دارای داده‌های قبلی اجرا نکنید؛ وجود تریگرهای `trg_audit_logs_immutable` و `trg_document_versions_immutable` و کلیدهای اصلی موجود باعث خطای بازیابی می‌شود. بازیابی باید **همواره روی یک پایگاه داده تازه و تمیز مقداردهی‌شده با `deploy/postgres/init-roles.sql`** و یک حجم تمیز `vault_blob_storage` انجام شود.

### گام ۱ — دریافت بسته رمزنگاری‌شده، راستی‌آزمایی `SHA256SUMS` و رمزگشایی با `OpenSSL`

```bash
set -euo pipefail

TS="<TARGET_BACKUP_TIMESTAMP>"            # مثال: 20261214T020000Z
KEY_FILE="/etc/archive-documents-keys/backup.passphrase"
RESTORE_SRC="/var/backups/archive-documents/restore-in-${TS}"
RESTORE_WORK="/var/backups/archive-documents/restore-work-${TS}"

umask 077
mkdir -p "${RESTORE_SRC}" "${RESTORE_WORK}"
chmod 0700 "${RESTORE_SRC}" "${RESTORE_WORK}"

# (در صورت بازیابی از سرور ثانویه/NAS، ابتدا فایل‌های archive_bundle_${TS}.tar.gz.enc و SHA256SUMS را به RESTORE_SRC منتقل کنید)

# ۱. راستی‌آزمایی یکپارچگی بسته رمزنگاری‌شده پیش از رمزگشایی
(cd "${RESTORE_SRC}" && sha256sum -c SHA256SUMS)

# ۲. رمزگشایی استاندارد با OpenSSL و بازگشایی بسته داخلی
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -in "${RESTORE_SRC}/archive_bundle_${TS}.tar.gz.enc" \
  -pass "file:${KEY_FILE}" \
  | gunzip -c \
  | tar -xf - -C "${RESTORE_WORK}"

# ۳. راستی‌آزمایی چک‌سام داخلی db_${TS}.dump، blobs_${TS}.tar.gz و manifest_${TS}.json
(cd "${RESTORE_WORK}" && sha256sum -c SHA256SUMS)
```

### گام ۲ — آماده‌سازی هدف تمیز (`postgres` با `init-roles.sql` + حجم خالی `vault_blob_storage`)

در سناریوی بازیابی روی سرور تازه یا بازسازی کامل سرور فعلی (پس از اطمینان از نگهداری نسخه بکاپ معتبر خارج از سرور):

```bash
cd /path/to/Archive-Documents
COMPOSE="docker compose --env-file deploy/.env -f deploy/docker-compose.yml"

# ۱. توقف سرویس‌های لایه برنامه
${COMPOSE} stop nginx frontend backend

# ۲. در صورت وجود دیتابیس خراب روی همین میزبان:
# توقف postgres و حذف حجم خراب (فقط پس از تایید سلامت بسته بکاپ در گام ۱!)
${COMPOSE} rm -sf postgres
# نام دقیق حجم postgres_data را پیش از حذف با docker volume ls بررسی کنید:
# docker volume rm <COMPOSE_PROJECT>_postgres_data

# ۳. راه‌اندازی postgres تازه؛ init-roles.sql به صورت خودکار نقش‌های archive_migrator و archive_runtime را می‌سازد
${COMPOSE} up -d postgres
until ${COMPOSE} exec -T postgres sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; do
  sleep 1
done
```

> **حالت جایگزین (بازسازی دیتابیس داخل همان کانتینر `postgres` بدون حذف حجم)**: می‌توان از طریق `archive_migrator` دیتابیس را به صورت تمیز بازسازی کرد (`DROP DATABASE` / `CREATE DATABASE`) و سپس فایل `deploy/postgres/init-roles.sql` را به‌صورت دستی با `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/init-roles.sql` اجرا نمود.

### گام ۳ — بازیابی پایگاه داده با نقش `archive_migrator` (`pg_restore`)

```bash
# اجرای pg_restore با نقش مالک/مهاجرت (archive_migrator)
# توقف فوری در صورت هرگونه خطا (--exit-on-error) و حفظ مالکیت SECURITY DEFINER و GRANTهای archive_runtime
${COMPOSE} exec -T postgres sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error --verbose' \
  < "${RESTORE_WORK}/db_${TS}.dump"
```

### گام ۴ — بازیابی فایل‌های `blobs/`، بازسازی `staging/` و اعمال دقیق مالکیت `10001:10001`

> **هشدار حیاتی**: اگر پوشه `staging/` بازسازی نشود یا مالکیت `/var/lib/archive-vault` به `10001:10001` تنظیم نگردد، نقطه سلامت `/api/v1/health` خطای `503 DEPENDENCY_UNAVAILABLE` و عملیات بارگذاری خطای `EACCES` برمی‌گردانند.

```bash
# استخراج blobs/ با GNU tar و بازسازی staging/ همراه با اعمال دقیق 10001:10001 و مجوزهای 0700/0640
${COMPOSE} run --rm --no-deps -T --user 0:0 --entrypoint "" backend sh -c '
  set -eu
  rm -rf /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  tar --numeric-owner -xzf - -C /var/lib/archive-vault
  mkdir -p /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  chown -R 10001:10001 /var/lib/archive-vault
  chmod 0700 /var/lib/archive-vault /var/lib/archive-vault/blobs /var/lib/archive-vault/staging
  find /var/lib/archive-vault/blobs -type d -exec chmod 0700 {} +
  find /var/lib/archive-vault/blobs -type f -exec chmod 0640 {} +
' < "${RESTORE_WORK}/blobs_${TS}.tar.gz"
```

### گام ۵ — بالا آوردن سرویس‌ها و راستی‌آزمایی اجباری پس از بازیابی (Post-Restore Verification)

پیش از بازگشایی دسترسی کاربران، هر **۵ آزمون زیر** باید `100% PASS` شوند:

```bash
# ۱. راه‌اندازی سرویس‌های لایه برنامه
${COMPOSE} up -d backend frontend nginx

# ۲. بررسی سرِ Alembic (باید دقیقاً 0004_username_password_auth (head) باشد)
${COMPOSE} exec -T backend alembic current

# ۳. بررسی تطابق ۱۰۰٪ تعداد ردیف‌های همه ۱۴ جدول با manifest_${TS}.json
${COMPOSE} exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "
SELECT json_object_agg(tbl, cnt) FROM (
  SELECT '\''users'\'' AS tbl, count(*) AS cnt FROM users UNION ALL
  SELECT '\''groups'\'', count(*) FROM groups UNION ALL
  SELECT '\''group_memberships'\'', count(*) FROM group_memberships UNION ALL
  SELECT '\''folders'\'', count(*) FROM folders UNION ALL
  SELECT '\''folder_closure'\'', count(*) FROM folder_closure UNION ALL
  SELECT '\''folder_creation_requests'\'', count(*) FROM folder_creation_requests UNION ALL
  SELECT '\''group_folder_permissions'\'', count(*) FROM group_folder_permissions UNION ALL
  SELECT '\''documents'\'', count(*) FROM documents UNION ALL
  SELECT '\''document_versions'\'', count(*) FROM document_versions UNION ALL
  SELECT '\''system_tags'\'', count(*) FROM system_tags UNION ALL
  SELECT '\''folder_system_tags'\'', count(*) FROM folder_system_tags UNION ALL
  SELECT '\''document_system_tags'\'', count(*) FROM document_system_tags UNION ALL
  SELECT '\''audit_logs'\'', count(*) FROM audit_logs UNION ALL
  SELECT '\''auth_sessions'\'', count(*) FROM auth_sessions
) s;
"'

# ۴. بررسی ۱۰۰٪ وجود فایل و تطابق SHA-256 تمامی document_versions.storage_key روی دیسک (۰ گم‌شده، ۰ خراب)
${COMPOSE} exec -T backend python - <<'PY'
import asyncio, hashlib
from pathlib import Path
from sqlalchemy import text
from app.config import load_settings
from app.infrastructure.db.session import DatabaseSessionManager

async def verify_all_blobs() -> None:
    s = load_settings()
    db = DatabaseSessionManager.from_runtime_settings(s)
    try:
        async with db.session() as session:
            rows = (await session.execute(
                text("SELECT id, storage_key, sha256_digest, size_bytes FROM document_versions")
            )).all()
        checked = 0
        for vid, key, expected_sha, expected_size in rows:
            path = Path(s.local_storage_root) / key
            assert path.is_file(), f"MISSING BLOB: version={vid} key={key}"
            data = path.read_bytes()
            assert len(data) == expected_size, f"SIZE MISMATCH: version={vid}"
            actual_sha = hashlib.sha256(data).hexdigest()
            assert actual_sha == expected_sha, f"SHA256 MISMATCH: version={vid}"
            checked += 1
        print(f"BLOB_INTEGRITY_PASS: verified={checked}, missing=0, corrupt=0")
    finally:
        await db.dispose()

asyncio.run(verify_all_blobs())
PY

# ۵. بررسی سلامت API (200) و فعال بودن تریگرهای عدم تغییرپذیری (SQLSTATE 42501) تحت هر دو نقش
curl -fsS -w "\nHTTP_CODE=%{http_code}\n" http://127.0.0.1:8080/api/v1/health

${COMPOSE} exec -T postgres sh -c '
  for role_pair in "${POSTGRES_USER}:${POSTGRES_PASSWORD}" "${POSTGRES_RUNTIME_USER}:${POSTGRES_RUNTIME_PASSWORD}"; do
    ROLE="${role_pair%%:*}"
    PW="${role_pair#*:}"
    PGPASSWORD="${PW}" psql -h 127.0.0.1 -U "${ROLE}" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "
      DO \$\$
      BEGIN
        BEGIN
          DELETE FROM audit_logs;
          RAISE EXCEPTION '\''FAIL: audit_logs delete succeeded'\'';
        EXCEPTION WHEN insufficient_privilege THEN
          RAISE NOTICE '\''PASS (%): audit_logs immutable (SQLSTATE=%)'\'', current_user, SQLSTATE;
        END;
        BEGIN
          DELETE FROM document_versions;
          RAISE EXCEPTION '\''FAIL: document_versions delete succeeded'\'';
        EXCEPTION WHEN insufficient_privilege THEN
          RAISE NOTICE '\''PASS (%): document_versions immutable (SQLSTATE=%)'\'', current_user, SQLSTATE;
        END;
      END \$\$;
    "
  done
'

# ۶. پاک‌سازی امن فایل‌های موقت رمزگشایی‌شده پس از اتمام موفق بازیابی
rm -rf "${RESTORE_WORK}" "${RESTORE_SRC}"
```

در گام پایانی، یک ورود واقعی (`POST /api/v1/auth/login`) و دانلود یک سند از طریق `GET /api/v1/documents/{id}/download` انجام دهید و تطابق هدر `X-Content-SHA256` را تأیید نمایید.

> **شواهد راستی‌آزمایی عملی (`Isolated Restore Drill`)**: این دستورالعمل به‌صورت کامل روی کانتینرهای ایزوله موقت (بدون تماس با دیتابیس زنده) در تاریخ `2026-12-14` با `0%` اتلاف داده (`14/14` جدول، `4/4` فایل باینری، `4/4` دانلود تاییدشده با `SHA-256` و `4/4` خطای `42501` تحت هر دو نقش؛ زمان بکاپ و رمزنگاری `0.357s` و زمان بازیابی تمیز `2.619s`) اجرا و تأیید شده است؛ جزئیات کامل در `specs/002-vault-ui-redesign/slice-11-production-pilot-ops/restore-drill-report.md` ثبت شده است.
