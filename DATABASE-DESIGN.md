# طراحی جامع دیتابیس بارینو (Barino SQLite Database Design)

- **نسخه سند:** `1.0`
- **موتور هدف:** `SQLite 3.37+` (با فعال‌سازی اجباری `PRAGMA foreign_keys = ON;`، حالت `WAL` برای هم‌زمانی خواندن و نوشتن، و جدول‌های `STRICT` جهت تضمین نوع داده‌ها)
- **مبنای مرجع:** `agentic-scheduling-blueprint/docs/SRS.md`، `AGENTS.md`، `docs/dashboard-specification.md` و `docs/user-journey.md`

---

## ۱. اصول و قراردادهای طراحی در SQLite

1. **نوع داده‌های دقیق و سازگار با SQLite (`STRICT`):**
   - **شناسه‌ها (`id`):** از نوع `TEXT PRIMARY KEY` در قالب UUIDv7 یا ULID ذخیره می‌شوند تا قابلیت تولید امن در سمت کلاینت/آفلاین راننده (`client_proof_id`) و همگام‌سازی بدون برخورد حفظ شود.
   - **مبالغ مالی به ریال ایران (`IRR`):** منحصراً به‌صورت `INTEGER` (عدد صحیح ۶۴ بیتی در SQLite تا $9 \times 10^{18}$ ریال، بدون اعشار `REAL`/`FLOAT`) ذخیره می‌شوند.
   - **زمان و تاریخ:** تمام مهرهای زمانی با نوع `TEXT` در قالب استاندارد **ISO-8601 UTC** (مثلاً `2026-12-07T15:30:00Z`) ذخیره می‌شوند. محاسبه سررسید و روز کاری بر پایه منطقه زمانی `Asia/Tehran` انجام شده و تاریخ شمسی صرفاً برای نمایش یا ستون کمکی جستجو (`due_date_jalali`) نگهداری می‌شود.
   - **مقادیر منطقی (`Boolean`):** در SQLite با `INTEGER` (`0` یا `1`) و محدودیت `CHECK (col IN (0, 1))` تعریف می‌شوند.
   - **وضعیت‌ها (`Enums`):** در SQLite به‌جای نوع `ENUM` اختصاصی، با `TEXT NOT NULL CHECK (status IN (...))` کنترل می‌شوند.
2. **حفاظت از داده‌های تغییرناپذیر (Append-Only & Immutability):**
   - جداول مدارک تحویل (`delivery_proofs`)، رویدادهای وضعیت (`distribution_events`, `cheque_events`) و لاگ‌های حسابرسی (`audit_logs`) **تغییرناپذیر** هستند؛ حذف فیزیکی در این جداول ممنوع بوده و با تریگرهای SQLite مسدود می‌شوند.
   - در سفارش توزیع، مقدار درخواستی (`planned_qty`) پس از قفل شدن سفارش هرگز بازنویسی نمی‌شود؛ مقدار واقعی در `delivered_qty` و اختلاف در `discrepancy_qty` ثبت می‌گردد.
3. **قانون چک‌ها و جلوگیری از بیش‌تخصیصی:**
   - هیچ چکی تا پیش از وضعیت `CLEARED` نقد محسوب نمی‌شود.
   - مجموع مبالغ تخصیص فعال (`ACTIVE`) در جدول `cheque_allocations` نمی‌تواند از `cheques.amount_irr` فراتر برود (کنترل در سطح سرویس + تریگر SQLite).
4. **امنیت و نرمال‌سازی:**
   - گذرواژه‌ها با `Argon2id` هش می‌شوند و هیچ رمز خام یا کد OTP خام در دیتابیس ذخیره نمی‌شود (`password_hash`, `code_hash`).
   - برای جستجوی سریع و دقیق فارسی/عربی، ستون‌های نام و کد با نرمال‌سازی `ي/ك` و ارقام لاتین نمایه‌گذاری (`INDEX`) می‌شوند.

---

## ۲. فهرست دسته‌بندی‌شده جداول (۲۵ جدول در ۶ دامنه)

| دامنه | جداول اصلی |
|---|---|
| **۱. هویت، نقش‌ها و مجوزها (Identity & RBAC)** | `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_sessions`, `otp_challenges` |
| **۲. پروفایل‌های نقش‌محور و کاتالوگ (Profiles & Catalog)** | `wholesaler_profiles`, `driver_profiles`, `driver_kyc_documents`, `shops`, `products` |
| **۳. توزیع کالا و تخصیص (Distribution & Dispatch)** | `delivery_lists`, `delivery_list_items`, `driver_assignments`, `distribution_events` |
| **۴. تحویل، اختلاف، عکس و امضا (POD & Disputes)** | `delivery_proofs`, `shopkeeper_issue_reports` |
| **۵. مالی، فاکتور و چک‌ها (Invoices & Cheques)** | `invoices`, `cheques`, `cheque_allocations`, `cheque_reminders`, `cheque_events` |
| **۶. اعلان‌ها و حسابرسی (Notifications & Audit)** | `notifications`, `audit_logs` |

*(جمع کل: **۲۵ جدول استاندارد و نرمال‌سازی‌شده در سطح 3NF** همراه با تمام کلیدهای خارجی و نمایه).*

---

## ۳. نمودار موجودیت-رابطه (ERD) با استاندارد Mermaid

```mermaid
erDiagram
    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned_to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "included_in"
    users ||--o{ user_sessions : "opens"
    users ||--o{ otp_challenges : "verifies"

    users ||--o| wholesaler_profiles : "owns_business"
    users ||--o| driver_profiles : "has_driver_profile"
    users ||--o{ shops : "owns_shop"
    driver_profiles ||--o{ driver_kyc_documents : "submits"

    wholesaler_profiles ||--o{ products : "manages"
    wholesaler_profiles ||--o{ shops : "registers_customer"
    wholesaler_profiles ||--o{ delivery_lists : "creates"

    shops ||--o{ delivery_lists : "receives"
    driver_profiles ||--o{ delivery_lists : "assigned_current"
    delivery_lists ||--o{ delivery_list_items : "contains"
    products ||--o{ delivery_list_items : "referenced_by"

    delivery_lists ||--o{ driver_assignments : "dispatched_via"
    driver_profiles ||--o{ driver_assignments : "accepts"
    delivery_lists ||--o{ distribution_events : "logs_history"

    delivery_lists ||--o| delivery_proofs : "sealed_with"
    delivery_lists ||--o{ shopkeeper_issue_reports : "disputed_by"
    users ||--o{ shopkeeper_issue_reports : "reports"

    delivery_lists ||--o| invoices : "generates"
    wholesaler_profiles ||--o{ cheques : "holds"
    shops ||--o{ cheques : "issues"
    delivery_lists ||--o{ cheques : "linked_to_optional"

    cheques ||--o{ cheque_allocations : "settles"
    invoices ||--o{ cheque_allocations : "paid_by"
    cheques ||--o{ cheque_reminders : "reminded_by"
    cheques ||--o{ cheque_events : "audits"

    users ||--o{ notifications : "notified_via"
    users ||--o{ audit_logs : "performs"
```

---

## ۴. تشریح دقیق جداول، ستون‌ها، انواع داده و روابط

### ۴.۱ دامنه هویت، نقش‌ها و مجوزها (`Identity & RBAC`)

#### ۱) جدول `users` (حساب‌های کاربری)
- **نقش:** نگهداری هویت یکتا با شماره موبایل و وضعیت امنیتی ورود.
- **روابط:** `1:N` با `user_roles`، `user_sessions`، `otp_challenges`، `notifications`، `audit_logs`؛ `1:1` اختیاری با `wholesaler_profiles` یا `driver_profiles`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه یکتای کاربر (UUID/ULID) |
| `mobile` | `TEXT` | `NOT NULL UNIQUE` | شماره موبایل استاندارد ایران (`09xxxxxxxxx`) |
| `full_name` | `TEXT` | `NOT NULL` | نام کامل یا نام مسئول |
| `password_hash` | `TEXT` | `NOT NULL` | هش Argon2id گذرواژه |
| `primary_role_code` | `TEXT` | `NOT NULL CHECK(primary_role_code IN ('WHOLESALE_OWNER','DRIVER','SHOPKEEPER'))` | نقش اصلی ثبت‌نام‌شده |
| `mobile_verified` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(mobile_verified IN (0,1))` | تایید شماره با OTP |
| `status` | `TEXT` | `NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','LOCKED','SUSPENDED'))` | وضعیت حساب |
| `failed_login_attempts` | `INTEGER` | `NOT NULL DEFAULT 0` | شمارنده تلاش ناموفق (قفل پس از ۵ خطا) |
| `locked_until_utc` | `TEXT` | `NULL` | زمان پایان قفل موقت |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ایجاد حساب |
| `updated_at_utc` | `TEXT` | `NOT NULL` | آخرین ویرایش |

#### ۲) جدول `roles` (نقش‌های سیستم)
- **نقش:** تعریف نقش‌های پایه (`WHOLESALE_OWNER`, `DRIVER`, `SHOPKEEPER` و در صورت نیاز عملیاتی `INTERNAL_OPS`).
- **روابط:** `N:M` با `users` (از طریق `user_roles`) و `N:M` با `permissions` (از طریق `role_permissions`).

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | شناسه عددی نقش |
| `code` | `TEXT` | `NOT NULL UNIQUE` | کد سیستمی نقش (`WHOLESALE_OWNER`, `DRIVER`, `SHOPKEEPER`) |
| `title_fa` | `TEXT` | `NOT NULL` | عنوان فارسی (`صاحب عمده‌فروشی`, `راننده`, `مغازه‌دار`) |
| `is_public_signup` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(is_public_signup IN (0,1))` | مجاز در ثبت‌نام عمومی (`1` برای ۳ نقش اصلی) |

#### ۳) جدول `permissions` (مجوزهای دسترسی ریزدانه)
- **نقش:** تعریف تک‌تک مجوزهای عملیاتی سیستم (مانند `dist:create`, `dist:assign`, `pod:submit`, `cheque:read`, `cheque:write`, `report:export`).

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | شناسه مجوز |
| `code` | `TEXT` | `NOT NULL UNIQUE` | کلید یکتای مجوز (`dist:create`, `cheque:manage`, ...) |
| `resource` | `TEXT` | `NOT NULL` | موجودیت هدف (`distribution`, `driver`, `shop`, `cheque`, `report`) |
| `action` | `TEXT` | `NOT NULL` | نوع عملیات (`read`, `create`, `update`, `cancel`, `export`, `seal`) |
| `description_fa` | `TEXT` | `NOT NULL` | شرح مجوز به فارسی |

#### ۴) جدول `user_roles` (جدول واسط کاربر-نقش)
- **روابط:** `N:1` به `users.id` و `N:1` به `roles.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | شناسه کاربر |
| `role_id` | `INTEGER` | `NOT NULL REFERENCES roles(id) ON DELETE CASCADE` | شناسه نقش |
| `assigned_at_utc` | `TEXT` | `NOT NULL` | زمان انتساب |
| *(کلید ترکیبی)* | — | `PRIMARY KEY (user_id, role_id)` | جلوگیری از تکرار نقش برای یک کاربر |

#### ۵) جدول `role_permissions` (جدول واسط نقش-مجوز)
- **روابط:** `N:1` به `roles.id` و `N:1` به `permissions.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `role_id` | `INTEGER` | `NOT NULL REFERENCES roles(id) ON DELETE CASCADE` | شناسه نقش |
| `permission_id` | `INTEGER` | `NOT NULL REFERENCES permissions(id) ON DELETE CASCADE` | شناسه مجوز |
| *(کلید ترکیبی)* | — | `PRIMARY KEY (role_id, permission_id)` | کلید اصلی ترکیبی |

#### ۶) جدول `user_sessions` (نشست‌های احراز هویت)
- **روابط:** `N:1` به `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه نشست |
| `user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | کاربر مالک نشست |
| `refresh_token_hash` | `TEXT` | `NOT NULL UNIQUE` | هش توکن تازه‌سازی |
| `remember_me` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(remember_me IN (0,1))` | نشست ماندگار |
| `user_agent` | `TEXT` | `NULL` | مشخصات مرورگر/دستگاه |
| `ip_address` | `TEXT` | `NULL` | آدرس IP کلاینت |
| `expires_at_utc` | `TEXT` | `NOT NULL` | زمان انقضا |
| `revoked_at_utc` | `TEXT` | `NULL` | زمان ابطال (در خروج یا تغییر رمز) |

#### ۷) جدول `otp_challenges` (کدهای یک‌بارمصرف تایید موبایل، بازیابی رمز و تحویل)
- **روابط:** `N:1` اختیاری به `users.id` یا `delivery_lists.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه درخواست OTP |
| `user_id` | `TEXT` | `NULL REFERENCES users(id) ON DELETE SET NULL` | کاربر هدف (در صورت وجود) |
| `delivery_list_id` | `TEXT` | `NULL REFERENCES delivery_lists(id) ON DELETE CASCADE` | شناسه سفارش برای OTP لحظه تحویل |
| `target_mobile` | `TEXT` | `NOT NULL` | شماره موبایل مقصد |
| `purpose` | `TEXT` | `NOT NULL CHECK(purpose IN ('SIGNUP','PASSWORD_RESET','DELIVERY_CONFIRM'))` | کاربرد کد |
| `code_hash` | `TEXT` | `NOT NULL` | هش ۶ رقمی OTP (هرگز خام ذخیره نمی‌شود) |
| `attempts` | `INTEGER` | `NOT NULL DEFAULT 0` | تعداد تلاش اشتباه |
| `max_attempts` | `INTEGER` | `NOT NULL DEFAULT 5` | سقف مجاز تلاش |
| `expires_at_utc` | `TEXT` | `NOT NULL` | زمان انقضا (حداکثر ۲ دقیقه برای بازیابی) |
| `verified_at_utc` | `TEXT` | `NULL` | زمان تایید موفق |

---

### ۴.۲ دامنه پروفایل‌های نقش‌محور و کاتالوگ

#### ۸) جدول `wholesaler_profiles` (پروفایل عمده‌فروشی)
- **روابط:** `1:1` با `users.id`؛ `1:N` با `products`، `shops`، `delivery_lists`، `cheques`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه عمده‌فروشی (`tenant_id`) |
| `owner_user_id` | `TEXT` | `NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT` | کاربر مالک کسب‌وکار |
| `business_name` | `TEXT` | `NOT NULL` | نام پخش/عمده‌فروشی (نمایش روی رسید) |
| `address` | `TEXT` | `NULL` | نشانی انبار مرکزی |
| `sms_reminder_template` | `TEXT` | `NULL` | الگوی پیام یادآوری چک |
| `created_at_utc` | `TEXT` | `NOT NULL` | تاریخ ثبت |

#### ۹) جدول `driver_profiles` (پروفایل رانندگان ناوگان)
- **روابط:** `1:1` اختیاری با `users.id` (وقتی راننده ثبت‌نام شده است)؛ `N:1` با `wholesaler_profiles.id` (برای راننده‌های تعریف‌شده توسط عمده‌فروش)؛ `1:N` با `driver_kyc_documents` و `driver_assignments`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه پروفایل راننده |
| `user_id` | `TEXT` | `NULL UNIQUE REFERENCES users(id) ON DELETE SET NULL` | حساب کاربری راننده |
| `wholesaler_id` | `TEXT` | `NULL REFERENCES wholesaler_profiles(id) ON DELETE SET NULL` | عمده‌فروشی ثبت‌کننده راننده |
| `display_name` | `TEXT` | `NOT NULL` | نام کامل راننده |
| `mobile` | `TEXT` | `NOT NULL` | شماره تماس راننده |
| `vehicle_type` | `TEXT` | `NOT NULL` | نوع خودرو (نیسان آبی، ایسوزو، ...) |
| `plate_number` | `TEXT` | `NOT NULL` | شماره پلاک خودرو |
| `kyc_status` | `TEXT` | `NOT NULL DEFAULT 'PENDING' CHECK(kyc_status IN ('PENDING','UNDER_REVIEW','VERIFIED','REJECTED'))` | وضعیت احراز هویت طبق BF-03 |
| `availability_status` | `TEXT` | `NOT NULL DEFAULT 'AVAILABLE' CHECK(availability_status IN ('AVAILABLE','ON_ROUTE','OFFLINE','SUSPENDED'))` | وضعیت فعلی برای Auto-Dispatch |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ایجاد |

#### ۱۰) جدول `driver_kyc_documents` (مدارک احراز هویت راننده)
- **روابط:** `N:1` به `driver_profiles.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه مدرک |
| `driver_id` | `TEXT` | `NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE` | راننده صاحب مدرک |
| `doc_type` | `TEXT` | `NOT NULL CHECK(doc_type IN ('DRIVING_LICENSE','NATIONAL_CARD','VEHICLE_CARD','INSURANCE'))` | نوع مدرک |
| `doc_number_masked` | `TEXT` | `NULL` | شماره مدرک به‌صورت ماسک‌شده |
| `file_storage_key` | `TEXT` | `NOT NULL` | مسیر ذخیره‌سازی امن خارج از وب‌روت |
| `expires_at_utc` | `TEXT` | `NULL` | تاریخ انقضای گواهینامه/بیمه |
| `review_status` | `TEXT` | `NOT NULL DEFAULT 'PENDING' CHECK(review_status IN ('PENDING','APPROVED','REJECTED'))` | وضعیت تایید |
| `rejection_reason` | `TEXT` | `NULL` | علت رد در صورت نقص مدرک |
| `uploaded_at_utc` | `TEXT` | `NOT NULL` | زمان بارگذاری |

#### ۱۱) جدول `shops` (دفتر مغازه‌ها و مغازه‌داران)
- **روابط:** `N:1` به `wholesaler_profiles.id`، `N:1` اختیاری به `users.id` (حساب مغازه‌دار متصل)، `1:N` به `delivery_lists` و `cheques`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه مغازه |
| `wholesaler_id` | `TEXT` | `NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE CASCADE` | عمده‌فروشی ثبت‌کننده |
| `shopkeeper_user_id` | `TEXT` | `NULL REFERENCES users(id) ON DELETE SET NULL` | حساب مغازه‌دار در سامانه |
| `shop_name` | `TEXT` | `NOT NULL` | نام مغازه (مثلاً سوپرمارکت احمدی) |
| `owner_name` | `TEXT` | `NOT NULL` | نام مغازه‌دار / مسئول تحویل |
| `mobile` | `TEXT` | `NOT NULL` | موبایل مغازه‌دار (مبنای اتصال حساب و OTP) |
| `address` | `TEXT` | `NOT NULL` | نشانی کامل مغازه |
| `receiving_hours` | `TEXT` | `NULL` | ساعات پذیرش بار |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ثبت |

#### ۱۲) جدول `products` (کاتالوگ کالاهای عمده‌فروشی)
- **روابط:** `N:1` به `wholesaler_profiles.id`؛ `1:N` به `delivery_list_items`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه کالا |
| `wholesaler_id` | `TEXT` | `NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE CASCADE` | مالک کاتالوگ |
| `name` | `TEXT` | `NOT NULL` | نام کالا (مثلاً کارتن روغن سرخ‌کردنی) |
| `unit` | `TEXT` | `NOT NULL DEFAULT 'عدد'` | واحد شمارش (کارتن، کیسه، بسته، عدد) |
| `default_unit_price_irr` | `INTEGER` | `NOT NULL CHECK(default_unit_price_irr >= 0)` | قیمت پایه به ریال صحیح |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))` | فعال/غیرفعال در فرم ثبت سفارش |

---

### ۴.۳ دامنه توزیع کالا، تخصیص و مسیر (`Distribution & Dispatch`)

#### ۱۳) جدول `delivery_lists` (لیست‌های توزیع / سفارش‌های ایستگاهی)
- **روابط:** `N:1` به `wholesaler_profiles.id`، `N:1` به `shops.id`، `N:1` اختیاری به `driver_profiles.id`؛ `1:N` به `delivery_list_items`، `driver_assignments`، `distribution_events`، `shopkeeper_issue_reports`؛ `1:1` به `delivery_proofs` و `invoices`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه یکتای توزیع |
| `code` | `TEXT` | `NOT NULL UNIQUE` | کد انسانی سفارش (`BRN-1405-101`) |
| `wholesaler_id` | `TEXT` | `NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT` | عمده‌فروش صادرکننده |
| `shop_id` | `TEXT` | `NOT NULL REFERENCES shops(id) ON DELETE RESTRICT` | مغازه مقصد |
| `current_driver_id` | `TEXT` | `NULL REFERENCES driver_profiles(id) ON DELETE SET NULL` | راننده تخصیص‌یافته فعلی |
| `route_order` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(route_order >= 1)` | ترتیب ایستگاه در مسیر راننده |
| `dispatch_date_tehran` | `TEXT` | `NOT NULL` | تاریخ روز کاری تهران (`YYYY-MM-DD`) |
| `date_jalali` | `TEXT` | `NOT NULL` | تاریخ شمسی نمایش (`۱۴۰۵/۰۹/۱۱`) |
| `status` | `TEXT` | `NOT NULL CHECK(status IN ('PENDING','ASSIGNED','PICKED_UP','EN_ROUTE','DELIVERED','DELIVERED_WITH_DISCREPANCY','FAILED','CANCELLED'))` | وضعیت فعلی ماشین حالت |
| `dispatch_mode` | `TEXT` | `NOT NULL DEFAULT 'MANUAL' CHECK(dispatch_mode IN ('MANUAL','AUTO_EXTENSIBLE'))` | نحوه تخصیص (دستی / پیشنهاد خودکار) |
| `rate_locked` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(rate_locked IN (0,1))` | قفل‌بودن نرخ و اقلام پس از انتشار |
| `planned_total_irr` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(planned_total_irr >= 0)` | جمع کل ارزش درخواستی (ریال) |
| `delivered_total_irr` | `INTEGER` | `NULL CHECK(delivered_total_irr >= 0)` | جمع ارزش تحویلی واقعی (ریال) |
| `discrepancy_reason` | `TEXT` | `NULL CHECK(discrepancy_reason IN ('SHORTAGE','DAMAGE','REFUSED','SUBSTITUTION','OTHER','FAILED_DELIVERY','CANCELLED'))` | علت اختلاف یا عدم تحویل |
| `discrepancy_note` | `TEXT` | `NULL` | توضیح متنی تکمیلی |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ایجاد |
| `updated_at_utc` | `TEXT` | `NOT NULL` | آخرین به‌روزرسانی |

#### ۱۴) جدول `delivery_list_items` (اقلام کالا در هر سفارش توزیع)
- **روابط:** `N:1` به `delivery_lists.id` و `N:1` اختیاری به `products.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه ردیف کالا |
| `delivery_list_id` | `TEXT` | `NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE` | سفارش توزیع والد |
| `product_id` | `TEXT` | `NULL REFERENCES products(id) ON DELETE SET NULL` | مرجع کاتالوگ (در صورت انتخاب از لیست) |
| `item_name_snapshot` | `TEXT` | `NOT NULL` | نام کالا در لحظه انتشار (ثابت و غیرقابل تغییر) |
| `unit_snapshot` | `TEXT` | `NOT NULL` | واحد کالا در لحظه انتشار |
| `unit_price_irr` | `INTEGER` | `NOT NULL CHECK(unit_price_irr >= 0)` | نرخ قفل‌شده واحد به ریال |
| `planned_qty` | `INTEGER` | `NOT NULL CHECK(planned_qty > 0)` | تعداد درخواستی قفل‌شده |
| `delivered_qty` | `INTEGER` | `NULL CHECK(delivered_qty >= 0)` | مقدار واقعی تحویل‌داده‌شده (ثبت راننده) |
| `discrepancy_qty` | `INTEGER` | `GENERATED ALWAYS AS (CASE WHEN delivered_qty IS NULL THEN 0 ELSE delivered_qty - planned_qty END) STORED` | ستون محاسبه‌شده اختلاف (`تحویلی - درخواستی`) |

#### ۱۵) جدول `driver_assignments` (تاریخچه و قفل اتمیک تخصیص راننده)
- **نقش:** تضمین اینکه هر سفارش در هر لحظه حداکثر **یک** تخصیص `ACTIVE` دارد (از طریق `UNIQUE INDEX` جزئی در SQLite).
- **روابط:** `N:1` به `delivery_lists.id` و `driver_profiles.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه تخصیص |
| `delivery_list_id` | `TEXT` | `NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE` | سفارش توزیع |
| `driver_id` | `TEXT` | `NOT NULL REFERENCES driver_profiles(id) ON DELETE RESTRICT` | راننده تخصیص‌یافته |
| `assigned_by_user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | کاربر تخصیص‌دهنده |
| `assignment_status` | `TEXT` | `NOT NULL CHECK(assignment_status IN ('ACTIVE','REASSIGNED','RELEASED','COMPLETED','CANCELLED'))` | وضعیت این تخصیص |
| `assigned_at_utc` | `TEXT` | `NOT NULL` | زمان تخصیص |
| `ended_at_utc` | `TEXT` | `NULL` | زمان پایان یا بازتخصیص |

#### ۱۶) جدول `distribution_events` (تاریخچه رویدادها و تایم‌لین توزیع)
- **نقش:** جدول Append-Only برای ثبت تمام رویدادها (ایجاد، تخصیص، بارگیری، در مسیر، تأخیر، تحویل ناموفق، لغو، تکمیل تحویل).
- **روابط:** `N:1` به `delivery_lists.id` و `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه رویداد |
| `delivery_list_id` | `TEXT` | `NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE` | سفارش مرتبط |
| `actor_user_id` | `TEXT` | `NULL REFERENCES users(id) ON DELETE SET NULL` | عامل تغییر |
| `event_type` | `TEXT` | `NOT NULL` | نوع رویداد (`CREATED`, `ASSIGNED`, `PICKED_UP`, `EN_ROUTE`, `DELAY`, `FAILED`, `DELIVERED`, `CANCELLED`) |
| `label_fa` | `TEXT` | `NOT NULL` | شرح فارسی رویداد در تایم‌لین |
| `reason_or_note` | `TEXT` | `NULL` | علت یا توضیح اضافه |
| `occurred_at_utc` | `TEXT` | `NOT NULL` | زمان دقیق وقوع |

---

### ۴.۴ دامنه مدارک تحویل، امضای دستی و اعتراض مغازه‌دار

#### ۱۷) جدول `delivery_proofs` (مدرک دیجیتال تحویل - POD قفل‌شده)
- **نقش:** نگهداری یکتای مدارک تحویل با تضمین عدم تکرار از طریق `client_proof_id` (Idempotency) و مهر هش SHA-256. تغییر یا حذف پس از ثبت با تریگر مسدود است.
- **روابط:** `1:1` با `delivery_lists.id`؛ `N:1` به `driver_profiles.id` و `otp_challenges.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه مدرک تحویل |
| `delivery_list_id` | `TEXT` | `NOT NULL UNIQUE REFERENCES delivery_lists(id) ON DELETE RESTRICT` | سفارش تحویل‌شده (رابطه ۱:۱) |
| `driver_id` | `TEXT` | `NOT NULL REFERENCES driver_profiles(id) ON DELETE RESTRICT` | راننده ثبت‌کننده تحویل |
| `client_proof_id` | `TEXT` | `NOT NULL UNIQUE` | کلید idempotency برای جلوگیری از ثبت تکراری (حتی در آفلاین PWA) |
| `otp_challenge_id` | `TEXT` | `NULL REFERENCES otp_challenges(id) ON DELETE RESTRICT` | مرجع کد OTP تاییدشده |
| `otp_verified` | `INTEGER` | `NOT NULL CHECK(otp_verified = 1)` | الزام تایید OTP پیش از ثبت |
| `signer_name` | `TEXT` | `NOT NULL` | نام شخص تحویل‌گیرنده در مغازه |
| `signature_storage_key` | `TEXT` | `NOT NULL` | مسیر تصویر/بردار امضای دستی رسم‌شده با انگشت روی `<canvas>` |
| `cargo_photo_key` | `TEXT` | `NULL` | مسیر فایل عکس بار |
| `receipt_photo_key` | `TEXT` | `NULL` | مسیر فایل عکس رسید کاغذی |
| `device_id` | `TEXT` | `NULL` | شناسه دستگاه ثبت‌کننده |
| `evidence_seal_sha256` | `TEXT` | `NOT NULL` | هش ۶۴ کاراکتری SHA-256 مانیفست شواهد |
| `delivered_at_utc` | `TEXT` | `NOT NULL` | زمان دقیق تحویل در UTC |
| `is_locked` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(is_locked = 1)` | وضعیت قفل تغییرناپذیر |

#### ۱۸) جدول `shopkeeper_issue_reports` (گزارش مغایرت و اعتراض مغازه‌دار)
- **روابط:** `N:1` به `delivery_lists.id` و `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه گزارش مغایرت |
| `delivery_list_id` | `TEXT` | `NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE` | سفارش مورد اعتراض |
| `reported_by_user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | کاربر مغازه‌دار |
| `issue_note` | `TEXT` | `NOT NULL` | متن گزارش مغایرت یا آسیب |
| `resolution_status` | `TEXT` | `NOT NULL DEFAULT 'OPEN' CHECK(resolution_status IN ('OPEN','REVIEWED_BY_OWNER','RESOLVED'))` | وضعیت رسیدگی عمده‌فروش |
| `owner_response_note` | `TEXT` | `NULL` | پاسخ ممیزی عمده‌فروش |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ثبت گزارش |

---

### ۴.۵ دامنه فاکتورها، چک‌ها و یادآوری‌ها

#### ۱۹) جدول `invoices` (فاکتور مالی بر پایه تحویل واقعی)
- **روابط:** `1:1` با `delivery_lists.id`؛ `N:1` به `wholesaler_profiles.id` و `shops.id`؛ `1:N` به `cheque_allocations`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه فاکتور |
| `invoice_number` | `TEXT` | `NOT NULL UNIQUE` | شماره فاکتور |
| `delivery_list_id` | `TEXT` | `NOT NULL UNIQUE REFERENCES delivery_lists(id) ON DELETE RESTRICT` | سفارش مبنای فاکتور |
| `wholesaler_id` | `TEXT` | `NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT` | صادرکننده فاکتور |
| `shop_id` | `TEXT` | `NOT NULL REFERENCES shops(id) ON DELETE RESTRICT` | مغازه بدهکار |
| `total_amount_irr` | `INTEGER` | `NOT NULL CHECK(total_amount_irr >= 0)` | مبلغ نهایی بر اساس `delivered_qty` (ریال) |
| `paid_amount_irr` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(paid_amount_irr >= 0)` | جمع تسویه‌شده قطعی (فقط از چک `CLEARED` یا نقد) |
| `status` | `TEXT` | `NOT NULL CHECK(status IN ('ISSUED','PARTIALLY_PAID','PAID','REOPENED'))` | وضعیت تسویه |
| `issued_at_utc` | `TEXT` | `NOT NULL` | زمان صدور |

#### ۲۰) جدول `cheques` (دفتر چک‌های دریافتی)
- **روابط:** `N:1` به `wholesaler_profiles.id`، `shops.id` و اختیاری به `delivery_lists.id`؛ `1:N` به `cheque_allocations`، `cheque_reminders` و `cheque_events`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه چک |
| `wholesaler_id` | `TEXT` | `NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT` | عمده‌فروش دارنده چک |
| `shop_id` | `TEXT` | `NOT NULL REFERENCES shops(id) ON DELETE RESTRICT` | مغازه صادرکننده چک |
| `delivery_list_id` | `TEXT` | `NULL REFERENCES delivery_lists(id) ON DELETE SET NULL` | سفارش مرتبط (اختیاری) |
| `serial_number` | `TEXT` | `NOT NULL` | شماره سریال صیادی/چک |
| `bank_name` | `TEXT` | `NOT NULL` | نام بانک |
| `amount_irr` | `INTEGER` | `NOT NULL CHECK(amount_irr > 0)` | مبلغ چک به ریال صحیح |
| `due_date_utc` | `TEXT` | `NOT NULL` | تاریخ سررسید برای محاسبه سررسید تهران |
| `due_date_jalali` | `TEXT` | `NOT NULL` | تاریخ سررسید شمسی (`۱۴۰۵/۰۹/۱۸`) |
| `status` | `TEXT` | `NOT NULL CHECK(status IN ('RECEIVED','IN_COLLECTION','CLEARED','BOUNCED','REPRESENTED','RETURNED','CANCELLED'))` | وضعیت ماشین حالت چک (فقط `CLEARED` نقد است) |
| `cheque_image_key` | `TEXT` | `NULL` | تصویر اسکن چک (اختیاری) |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ثبت چک |

#### ۲۱) جدول `cheque_allocations` (تخصیص چک به فاکتورها)
- **نقش:** کنترل سقف مجموع تخصیص‌های فعال (`ACTIVE`) به مبلغ چک و بازگشایی خودکار هنگام برگشت خوردن چک (`BOUNCED`).
- **روابط:** `N:1` به `cheques.id` و `invoices.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه تخصیص |
| `cheque_id` | `TEXT` | `NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT` | چک تخصیص‌داده‌شده |
| `invoice_id` | `TEXT` | `NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT` | فاکتور مقصد |
| `allocated_amount_irr` | `INTEGER` | `NOT NULL CHECK(allocated_amount_irr > 0)` | مبلغ تخصیص به ریال |
| `allocation_status` | `TEXT` | `NOT NULL CHECK(allocation_status IN ('ACTIVE','SETTLED','REOPENED_BY_BOUNCE','CANCELLED'))` | وضعیت تخصیص |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ثبت |

#### ۲۲) جدول `cheque_reminders` (یادآورهای ارسالی سررسید چک)
- **روابط:** `N:1` به `cheques.id` و `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه یادآور |
| `cheque_id` | `TEXT` | `NOT NULL REFERENCES cheques(id) ON DELETE CASCADE` | چک هدف |
| `sent_by_user_id` | `TEXT` | `NULL REFERENCES users(id) ON DELETE SET NULL` | ارسال‌کننده (مالک یا سیستم) |
| `channel` | `TEXT` | `NOT NULL CHECK(channel IN ('SMS','WHATSAPP','IN_APP'))` | کانال ارسال |
| `message_preview` | `TEXT` | `NOT NULL` | متن پیام ارسالی با مبلغ و تاریخ سررسید |
| `delivery_state` | `TEXT` | `NOT NULL DEFAULT 'SENT' CHECK(delivery_state IN ('QUEUED','SENT','FAILED'))` | وضعیت ارسال |
| `sent_at_utc` | `TEXT` | `NOT NULL` | زمان ثبت یادآور |

#### ۲۳) جدول `cheque_events` (تاریخچه ممیزی وضعیت چک - Append-Only)
- **روابط:** `N:1` به `cheques.id` و `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه رویداد چک |
| `cheque_id` | `TEXT` | `NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT` | چک مرتبط |
| `actor_user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT` | کاربر تغییردهنده وضعیت |
| `from_status` | `TEXT` | `NULL` | وضعیت قبلی |
| `to_status` | `TEXT` | `NOT NULL` | وضعیت جدید |
| `source` | `TEXT` | `NOT NULL DEFAULT 'MANUAL' CHECK(source IN ('MANUAL','BANK','IMPORT'))` | منبع تغییر |
| `reason` | `TEXT` | `NULL` | توضیح تغییر |
| `occurred_at_utc` | `TEXT` | `NOT NULL` | زمان دقیق وقوع |

---

### ۴.۶ دامنه اعلان‌ها و لاگ‌های حسابرسی (`Notifications & Audit`)

#### ۲۴) جدول `notifications` (اعلان‌ها و صف پیام‌ها)
- **روابط:** `N:1` به `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه اعلان |
| `recipient_user_id` | `TEXT` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | کاربر دریافت‌کننده |
| `category` | `TEXT` | `NOT NULL CHECK(category IN ('ASSIGNMENT','DELIVERY','DISCREPANCY','CHEQUE_DUE','CHEQUE_BOUNCED','KYC'))` | نوع اعلان |
| `title_fa` | `TEXT` | `NOT NULL` | عنوان اعلان |
| `body_fa` | `TEXT` | `NOT NULL` | متن اعلان |
| `related_entity_type` | `TEXT` | `NULL` | نوع موجودیت مرتبط |
| `related_entity_id` | `TEXT` | `NULL` | شناسه موجودیت مرتبط |
| `is_read` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(is_read IN (0,1))` | وضعیت خوانده‌شدن |
| `created_at_utc` | `TEXT` | `NOT NULL` | زمان ایجاد |

#### ۲۵) جدول `audit_logs` (لاگ‌های حسابرسی امنیتی و عملیاتی - Append-Only)
- **نقش:** ثبت غیرقابل حذف و غیرقابل ویرایش تمام عملیات حساس (ورود، تغییر وضعیت توزیع، ثبت مدرک تحویل، دسترسی به تصویر امضا، تغییر وضعیت چک).
- **روابط:** `N:1` اختیاری به `users.id`.

| ستون | نوع در SQLite | محدودیت‌ها | توضیح |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | شناسه لاگ |
| `actor_user_id` | `TEXT` | `NULL REFERENCES users(id) ON DELETE SET NULL` | کاربر انجام‌دهنده عملیات |
| `actor_role_code` | `TEXT` | `NULL` | نقش کاربر در لحظه انجام عملیات |
| `action_code` | `TEXT` | `NOT NULL` | کد عملیات (`AUTH_LOGIN`, `DIST_CANCEL`, `POD_SEAL`, `CHEQUE_CLEAR`, `SIGNED_URL_VIEW`, ...) |
| `entity_type` | `TEXT` | `NOT NULL` | جدول/موجودیت هدف |
| `entity_id` | `TEXT` | `NOT NULL` | شناسه رکورد هدف |
| `metadata_json` | `TEXT` | `NULL` | جزئیات ساختاریافته JSON (بدون رمز، OTP خام یا شماره ملی کامل) |
| `ip_address` | `TEXT` | `NULL` | آدرس IP درخواست |
| `occurred_at_utc` | `TEXT` | `NOT NULL` | زمان دقیق رویداد |

---

## ۵. اسکریپت کامل DDL قابل اجرا در SQLite

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- =========================================================
-- 1. Identity & RBAC
-- =========================================================

CREATE TABLE users (
    id TEXT PRIMARY KEY,
    mobile TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    primary_role_code TEXT NOT NULL CHECK (primary_role_code IN ('WHOLESALE_OWNER', 'DRIVER', 'SHOPKEEPER')),
    mobile_verified INTEGER NOT NULL DEFAULT 0 CHECK (mobile_verified IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED', 'SUSPENDED')),
    failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until_utc TEXT NULL,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL,
    is_public_signup INTEGER NOT NULL DEFAULT 1 CHECK (is_public_signup IN (0, 1))
) STRICT;

CREATE TABLE permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    resource TEXT NOT NULL,
    action TEXT NOT NULL,
    description_fa TEXT NOT NULL
) STRICT;

CREATE TABLE user_roles (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at_utc TEXT NOT NULL,
    PRIMARY KEY (user_id, role_id)
) STRICT;

CREATE TABLE role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
) STRICT;

CREATE TABLE user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    remember_me INTEGER NOT NULL DEFAULT 0 CHECK (remember_me IN (0, 1)),
    user_agent TEXT NULL,
    ip_address TEXT NULL,
    expires_at_utc TEXT NOT NULL,
    revoked_at_utc TEXT NULL
) STRICT;

-- =========================================================
-- 2. Profiles & Catalog
-- =========================================================

CREATE TABLE wholesaler_profiles (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    business_name TEXT NOT NULL,
    address TEXT NULL,
    sms_reminder_template TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE driver_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NULL UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    wholesaler_id TEXT NULL REFERENCES wholesaler_profiles(id) ON DELETE SET NULL,
    display_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    plate_number TEXT NOT NULL,
    kyc_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED')),
    availability_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE', 'ON_ROUTE', 'OFFLINE', 'SUSPENDED')),
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE driver_kyc_documents (
    id TEXT PRIMARY KEY,
    driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL CHECK (doc_type IN ('DRIVING_LICENSE', 'NATIONAL_CARD', 'VEHICLE_CARD', 'INSURANCE')),
    doc_number_masked TEXT NULL,
    file_storage_key TEXT NOT NULL,
    expires_at_utc TEXT NULL,
    review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    rejection_reason TEXT NULL,
    uploaded_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE shops (
    id TEXT PRIMARY KEY,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE CASCADE,
    shopkeeper_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    shop_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    address TEXT NOT NULL,
    receiving_hours TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE products (
    id TEXT PRIMARY KEY,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'عدد',
    default_unit_price_irr INTEGER NOT NULL CHECK (default_unit_price_irr >= 0),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

-- =========================================================
-- 3. Distribution, Dispatch & OTP
-- =========================================================

CREATE TABLE delivery_lists (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
    current_driver_id TEXT NULL REFERENCES driver_profiles(id) ON DELETE SET NULL,
    route_order INTEGER NOT NULL DEFAULT 1 CHECK (route_order >= 1),
    dispatch_date_tehran TEXT NOT NULL,
    date_jalali TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN (
        'PENDING', 'ASSIGNED', 'PICKED_UP', 'EN_ROUTE',
        'DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'FAILED', 'CANCELLED'
    )),
    dispatch_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (dispatch_mode IN ('MANUAL', 'AUTO_EXTENSIBLE')),
    rate_locked INTEGER NOT NULL DEFAULT 1 CHECK (rate_locked IN (0, 1)),
    planned_total_irr INTEGER NOT NULL DEFAULT 0 CHECK (planned_total_irr >= 0),
    delivered_total_irr INTEGER NULL CHECK (delivered_total_irr >= 0),
    discrepancy_reason TEXT NULL CHECK (discrepancy_reason IN (
        'SHORTAGE', 'DAMAGE', 'REFUSED', 'SUBSTITUTION', 'OTHER', 'FAILED_DELIVERY', 'CANCELLED'
    )),
    discrepancy_note TEXT NULL,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE otp_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    delivery_list_id TEXT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    target_mobile TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('SIGNUP', 'PASSWORD_RESET', 'DELIVERY_CONFIRM')),
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    expires_at_utc TEXT NOT NULL,
    verified_at_utc TEXT NULL
) STRICT;

CREATE TABLE delivery_list_items (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    product_id TEXT NULL REFERENCES products(id) ON DELETE SET NULL,
    item_name_snapshot TEXT NOT NULL,
    unit_snapshot TEXT NOT NULL,
    unit_price_irr INTEGER NOT NULL CHECK (unit_price_irr >= 0),
    planned_qty INTEGER NOT NULL CHECK (planned_qty > 0),
    delivered_qty INTEGER NULL CHECK (delivered_qty >= 0),
    discrepancy_qty INTEGER GENERATED ALWAYS AS (
        CASE WHEN delivered_qty IS NULL THEN 0 ELSE delivered_qty - planned_qty END
    ) STORED
) STRICT;

CREATE TABLE driver_assignments (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE RESTRICT,
    assigned_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    assignment_status TEXT NOT NULL CHECK (assignment_status IN ('ACTIVE', 'REASSIGNED', 'RELEASED', 'COMPLETED', 'CANCELLED')),
    assigned_at_utc TEXT NOT NULL,
    ended_at_utc TEXT NULL
) STRICT;

-- تضمین حداکثر یک تخصیص فعال برای هر سفارش در سطح دیتابیس
CREATE UNIQUE INDEX idx_unique_active_assignment
ON driver_assignments(delivery_list_id)
WHERE assignment_status = 'ACTIVE';

CREATE TABLE distribution_events (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    actor_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    label_fa TEXT NOT NULL,
    reason_or_note TEXT NULL,
    occurred_at_utc TEXT NOT NULL
) STRICT;

-- =========================================================
-- 4. Proof of Delivery & Disputes
-- =========================================================

CREATE TABLE delivery_proofs (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL UNIQUE REFERENCES delivery_lists(id) ON DELETE RESTRICT,
    driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE RESTRICT,
    client_proof_id TEXT NOT NULL UNIQUE,
    otp_challenge_id TEXT NULL REFERENCES otp_challenges(id) ON DELETE RESTRICT,
    otp_verified INTEGER NOT NULL CHECK (otp_verified = 1),
    signer_name TEXT NOT NULL,
    signature_storage_key TEXT NOT NULL,
    cargo_photo_key TEXT NULL,
    receipt_photo_key TEXT NULL,
    device_id TEXT NULL,
    evidence_seal_sha256 TEXT NOT NULL,
    delivered_at_utc TEXT NOT NULL,
    is_locked INTEGER NOT NULL DEFAULT 1 CHECK (is_locked = 1)
) STRICT;

CREATE TABLE shopkeeper_issue_reports (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    reported_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    issue_note TEXT NOT NULL,
    resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN', 'REVIEWED_BY_OWNER', 'RESOLVED')),
    owner_response_note TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

-- =========================================================
-- 5. Invoices & Cheques
-- =========================================================

CREATE TABLE invoices (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL UNIQUE,
    delivery_list_id TEXT NOT NULL UNIQUE REFERENCES delivery_lists(id) ON DELETE RESTRICT,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
    total_amount_irr INTEGER NOT NULL CHECK (total_amount_irr >= 0),
    paid_amount_irr INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount_irr >= 0),
    status TEXT NOT NULL CHECK (status IN ('ISSUED', 'PARTIALLY_PAID', 'PAID', 'REOPENED')),
    issued_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE cheques (
    id TEXT PRIMARY KEY,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
    delivery_list_id TEXT NULL REFERENCES delivery_lists(id) ON DELETE SET NULL,
    serial_number TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    amount_irr INTEGER NOT NULL CHECK (amount_irr > 0),
    due_date_utc TEXT NOT NULL,
    due_date_jalali TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN (
        'RECEIVED', 'IN_COLLECTION', 'CLEARED', 'BOUNCED', 'REPRESENTED', 'RETURNED', 'CANCELLED'
    )),
    cheque_image_key TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE cheque_allocations (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    allocated_amount_irr INTEGER NOT NULL CHECK (allocated_amount_irr > 0),
    allocation_status TEXT NOT NULL CHECK (allocation_status IN ('ACTIVE', 'SETTLED', 'REOPENED_BY_BOUNCE', 'CANCELLED')),
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE cheque_reminders (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE CASCADE,
    sent_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    channel TEXT NOT NULL CHECK (channel IN ('SMS', 'WHATSAPP', 'IN_APP')),
    message_preview TEXT NOT NULL,
    delivery_state TEXT NOT NULL DEFAULT 'SENT' CHECK (delivery_state IN ('QUEUED', 'SENT', 'FAILED')),
    sent_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE cheque_events (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT,
    actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    from_status TEXT NULL,
    to_status TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'BANK', 'IMPORT')),
    reason TEXT NULL,
    occurred_at_utc TEXT NOT NULL
) STRICT;

-- =========================================================
-- 6. Notifications & Audit Logs
-- =========================================================

CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('ASSIGNMENT', 'DELIVERY', 'DISCREPANCY', 'CHEQUE_DUE', 'CHEQUE_BOUNCED', 'KYC')),
    title_fa TEXT NOT NULL,
    body_fa TEXT NOT NULL,
    related_entity_type TEXT NULL,
    related_entity_id TEXT NULL,
    is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    actor_role_code TEXT NULL,
    action_code TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    metadata_json TEXT NULL,
    ip_address TEXT NULL,
    occurred_at_utc TEXT NOT NULL
) STRICT;

-- =========================================================
-- 7. Performance Indexes & Integrity Triggers
-- =========================================================

CREATE INDEX idx_delivery_lists_wholesaler_date ON delivery_lists(wholesaler_id, dispatch_date_tehran, status);
CREATE INDEX idx_delivery_lists_driver_status ON delivery_lists(current_driver_id, status, route_order);
CREATE INDEX idx_delivery_lists_shop_status ON delivery_lists(shop_id, status);
CREATE INDEX idx_shops_mobile ON shops(mobile);
CREATE INDEX idx_cheques_wholesaler_due ON cheques(wholesaler_id, status, due_date_utc);
CREATE INDEX idx_cheques_shop_status ON cheques(shop_id, status);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, occurred_at_utc);
CREATE INDEX idx_notifications_unread ON notifications(recipient_user_id, is_read, created_at_utc);

-- جلوگیری از حذف یا ویرایش مدارک تحویل قفل‌شده و لاگ‌های حسابرسی
CREATE TRIGGER trg_prevent_pod_update
BEFORE UPDATE ON delivery_proofs
BEGIN
    SELECT RAISE(ABORT, 'delivery_proofs is immutable once sealed');
END;

CREATE TRIGGER trg_prevent_pod_delete
BEFORE DELETE ON delivery_proofs
BEGIN
    SELECT RAISE(ABORT, 'delivery_proofs cannot be deleted');
END;

CREATE TRIGGER trg_prevent_audit_log_mutation
BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER trg_prevent_audit_log_delete
BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs cannot be deleted');
END;

-- جلوگیری از تخصیص بیش از مبلغ چک در سطح دیتابیس
CREATE TRIGGER trg_enforce_cheque_allocation_cap
BEFORE INSERT ON cheque_allocations
WHEN NEW.allocation_status = 'ACTIVE'
BEGIN
    SELECT RAISE(ABORT, 'total active allocations exceed cheque amount')
    WHERE (
        COALESCE((SELECT SUM(allocated_amount_irr) FROM cheque_allocations
                  WHERE cheque_id = NEW.cheque_id AND allocation_status = 'ACTIVE'), 0)
        + NEW.allocated_amount_irr
    ) > (SELECT amount_irr FROM cheques WHERE id = NEW.cheque_id);
END;
```

---

## ۶. خلاصه نگاشت روابط کلیدی (Cardinality Summary)

| رابطه | نوع رابطه | قانون تجاری حاکم |
|---|---|---|
| `users` ↔ `roles` | `N:M` (از طریق `user_roles`) | کنترل دسترسی نقش‌محور (RBAC) |
| `roles` ↔ `permissions` | `N:M` (از طریق `role_permissions`) | تفکیک مجوزها (مانند مسدودسازی `cheque:*` برای راننده) |
| `wholesaler_profiles` → `shops` | `1:N` | هر عمده‌فروش دفتر مغازه‌های ایزوله خود را دارد |
| `wholesaler_profiles` → `delivery_lists` | `1:N` | هر سفارش متعلق به یک عمده‌فروش و یک مغازه است |
| `delivery_lists` → `delivery_list_items` | `1:N` | نگهداری `planned_qty` قفل‌شده و `delivered_qty` واقعی |
| `delivery_lists` → `driver_assignments` | `1:N` (حداکثر ۱ `ACTIVE`) | تضمین اتمیک عدم تخصیص هم‌زمان دو راننده |
| `delivery_lists` → `delivery_proofs` | `1:1` | قفل‌شدن مدرک تحویل (امضای دستی، عکس، OTP و هش) بدون امکان حذف |
| `delivery_lists` → `shopkeeper_issue_reports` | `1:N` | امکان ثبت گزارش مغایرت یا اعتراض توسط مغازه‌دار |
| `cheques` ↔ `invoices` | `N:M` (از طریق `cheque_allocations`) | تسویه جزئی/چندگانه فاکتور با کنترل سقف مبلغ چک و بازگشایی در `BOUNCED` |
| `cheques` → `cheque_reminders` و `cheque_events` | `1:N` | تاریخچه کامل یادآورها و حسابرسی تغییر وضعیت مالی |
| `users` → `audit_logs` | `1:N` (Append-Only) | ثبت غیرقابل حذف تمام رخدادهای حساس سامانه |
