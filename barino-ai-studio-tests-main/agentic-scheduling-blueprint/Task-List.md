# Task List

Project-wide intake and delivery control for **Barino** («بارینو») — **wholesale goods distribution management software** (`نرم‌افزار مدیریت توزیع کالا برای عمده‌فروشی‌ها`) with daily distribution lists, actual vs. planned delivered quantities, handwritten finger-drawn touchscreen signatures, cargo/receipt photos, daily/monthly reports, and cheque due-date/reminder/status management. It is **not** an e-commerce store or consumer marketplace.

Every feature is registered here before implementation. A task is not Ready until its `SPEC.md` and `PLAN.md` exist and are reviewed (`AGENTS.md` §4, §19).

Backlog IDs follow `docs/SRS.md` §4 (`BF-01` … `BF-32`). The three public product roles are `WHOLESALE_OWNER` (عمده‌فروش), `DRIVER` (راننده), and `SHOPKEEPER` (مغازه‌دار). No fourth public signup role exists in this version (internal operations/admin moderation is scoped separately for production readiness under `ADM-01`–`ADM-05`).

## Status definitions

- `Proposed` — captured, not specified.
- `Specifying` — SPEC/PLAN being prepared.
- `Review` — awaiting product/architecture approval.
- `Ready` — approved and eligible for implementation.
- `In Progress` — implementation underway using TDD.
- `Blocked` — waiting for a dependency or decision.
- `In Review` — implementation complete, awaiting review/verification.
- `Done` — Definition of Done satisfied.
- `Deferred` — postponed with rationale.

## Priority definitions

- `P0` — release blocker: security, evidence integrity, core distribution correctness, financial correctness.
- `P1` — required for the complete end-to-end wholesale release (including auto-dispatch extensibility, PDFs, daily/monthly reports, cheque views).
- `P2` — valuable operational enhancement after the core flow.
- `P3` — optional/future enhancement (offline driver PWA queue, external bank/maps).

SRS priority mapping: `MVP ترم` → P0/P1, `تکمیل ترم` → P1/P2, `فاز بعد` → P3/Deferred.

## Feature intake checklist

- [ ] Assign/confirm a `BF-##` ID from `docs/SRS.md` §4 and a `T-##` branch task below.
- [ ] Create/update `docs/features/<ID>-<short-name>/SPEC.md` and `PLAN.md`.
- [ ] Define the wholesaler / driver / shopkeeper journeys as applicable.
- [ ] Add testable acceptance criteria, including concurrency, offline, and time-boundary cases.
- [ ] Identify data, API, authorization, privacy, evidence, financial and operational impact.
- [ ] Create the required ADR(s), or record why none is needed.
- [ ] Review and approve before implementation.
- [ ] Implement Red → Green → Refactor.
- [ ] Update this file and the feature PLAN on completion.

## Capability Backlog (`BF-01` … `BF-32`)

| ID | Area | Feature | Roles | Priority | Status | Depends on | Spec |
|---|---|---|---|---:|---|---|---|
| BF-01 | Foundation | Three-role sign-up, login, OTP verification, sessions, logout | All | P0 | In Progress | — | `docs/features/F-002-identity/SPEC.md`¹ |
| BF-02 | Foundation | Wholesaler/shop/driver profiles, shop book & product catalog | All | P0 | Proposed | BF-01 | pending |
| BF-03 | Foundation | Driver KYC: identity, licence, vehicle, insurance | Driver | P0 | Proposed | BF-01, BF-04 | pending |
| BF-04 | Foundation | RBAC, object-level ownership, sensitive-data masking | All | P0 | Proposed | BF-01 | pending |
| BF-05 | Distribution | Create, edit, cancel and view daily distribution lists | Wholesaler | P0 | Proposed | BF-02, BF-04 | pending |
| BF-06 | Distribution | Cargo items: shop, product, planned quantity, weight, value, packaging | Wholesaler | P0 | Proposed | BF-05 | pending |
| BF-07 | Distribution | Multi-stop distribution lists with route order and time windows | Wholesaler, Driver | P1 | Proposed | BF-05 | pending |
| BF-08 | Distribution | Delivery pricing and quotation lock | Wholesaler | P1 | Proposed | BF-02, BF-06 | pending |
| BF-09 | Distribution | Distribution list and stop state machines with event history | All | P0 | Proposed | BF-05 | pending |
| BF-10 | Dispatch | Manage requests/drivers, manual assignment & extensible auto-dispatch | Wholesaler, Driver | P0 | Proposed | BF-03, BF-05 | pending |
| BF-11 | Dispatch | Atomic driver acceptance; one active run (`409` on race) | Driver | P0 | Proposed | BF-10 | pending |
| BF-12 | Driver | Driver work queue with route, shops, items, planned qty & contacts | Driver | P0 | Proposed | BF-10, BF-11 | pending |
| BF-13 | Delivery | Live stop status, delivery timestamp and delay/ETA updates | Driver, Wholesaler | P0 | Proposed | BF-09 | pending |
| BF-14 | Tracking | Shopkeeper incoming goods view & unguessable tracking link | Wholesaler, Shopkeeper | P1 | Proposed | BF-09, BF-13 | pending |
| BF-15 | Delivery | Shopkeeper OTP at hand-over | Driver, Shopkeeper | P0 | Proposed | BF-12 | pending |
| BF-16 | Delivery | Finger-drawn touchscreen handwritten signature canvas (not biometric) | Driver, Shopkeeper | P0 | Proposed | BF-12 | pending |
| BF-17 | Delivery | Actual delivered qty, planned-vs-actual discrepancy, cargo & receipt photos, SHA-256 seal | Driver, Shopkeeper | P0 | Proposed | BF-15, BF-16 | pending |
| BF-18 | Delivery | Delivery receipt and downloadable PDF | All | P1 | Proposed | BF-17 | pending |
| BF-19 | Delivery | Failed delivery and exception handling with photos | Driver, Shopkeeper | P1 | Proposed | BF-17 | pending |
| BF-20 | Cheques | Register cheque: bank, serial, amount (IRR), issue/due date, drawer, images | Wholesaler | P0 | Proposed | BF-04 | pending |
| BF-21 | Cheques | Cheque lifecycle: collection, cleared (پاس), bounced (برگشت), represented, returned | Wholesaler | P0 | Proposed | BF-20 | pending |
| BF-22 | Cheques | Partial/full allocation of a cheque to invoices with amount cap | Wholesaler | P1 | Proposed | BF-20, BF-25 | pending |
| BF-23 | Cheques | One-click and scheduled cheque due-date reminder (`Asia/Tehran`) | Wholesaler, Shopkeeper | P1 | Proposed | BF-20, BF-27 | pending |
| BF-24 | Cheques | Shopkeeper cheque view, due dates, cleared/bounced status & hand-over confirmation | Shopkeeper | P1 | Proposed | BF-20 | pending |
| BF-25 | Finance | Invoices (from actual delivered qty), receivables, double-entry ledger & settlement | Wholesaler | P0 | Proposed | BF-06, BF-20 | pending |
| BF-26 | Reporting | Live three-role dashboards: today's distribution, discrepancies, cheques | All | P0 | In Progress² | BF-09, BF-20 | pending |
| BF-27 | Notifications | SMS/email/in-app notifications and outbox worker | All | P0 | Proposed | BF-01, BF-15, BF-23 | pending |
| BF-28 | Disputes | Planned-vs-delivered discrepancy, damage & shortage reconciliation | All | P1 | Proposed | BF-17, BF-25 | pending |
| BF-29 | Reporting | Daily & monthly reports (deliveries, discrepancies, driver KPIs, cheque status) | Wholesaler, Driver | P1 | Proposed | BF-17, BF-21 | pending |
| BF-30 | Security | Audit log, rate limiting, password reset, Persian search normalization | All | P0 | Proposed | BF-04 | pending |
| BF-31 | Offline | Driver PWA with offline evidence queue (photos + finger signature + qty) | Driver | P3 | Deferred | BF-12, BF-17 | pending |
| BF-32 | Integrations | Bank cheque inquiry, payment gateway, maps/geocoding | All | P3 | Deferred | BF-21, BF-27 | pending |

¹ `BF-01` currently references legacy folder `docs/features/F-002-identity/`; it will be migrated/renamed to `BF-01-identity` when re-approved.  
² `BF-26` currently has a static UI-only landing page in `standalone/dashboard.html`; live metrics, navigation, and reports are not implemented.

---

## Incremental Delivery Task List (`T-01` … `T-44` — Independent Git Branches)

| ID | عنوان | مرتبط به `BF` | نقش مرتبط | اولویت | وابستگی | Branch پیشنهادی | Acceptance Criteria | تست موردنیاز | وضعیت |
|---|---|---|---|---:|---|---|---|---|---|
| T-01 | هم‌ترازی کامل مستندات با تعریف مرجع بارینو | All | همه | P0 | — | `docs/t01-align-barino-domain` | `SRS.md`، `AGENTS.md` و `Task-List.md` هم‌تراز شدند؛ باقی‌مانده: هم‌ترازی `ARCHITECTURE.md`، `ROADMAP.md` و `F-002` | بازبینی مستندات | In Progress |
| T-02 | پاکسازی کدهای قدیمی `standalone/` | BF-01 | همه | P1 | T-01 | `chore/t02-cleanup-standalone` | حذف کدهای مرده دو‌نقشی `SHIPPER/CARRIER` از `app.js`/`app.ts` و رفع ناسازگاری CJS در `serve.js` بدون تغییر ظاهر | E2E احراز هویت | Proposed |
| T-03 | راه‌اندازی اسکلت بک‌اند FastAPI و PostgreSQL | Base | سیستمی | P0 | T-01 | `feat/t03-backend-skeleton` | ساختار ماژولار `backend/`، اتصال Postgres، Alembic و `/api/v1/health` پاسخ `200 OK` | Pytest smoke | Proposed |
| T-04 | تکمیل اسکلت `frontend/` Vue 3 و مهاجرت ۳ نقش | BF-01 | همه | P0 | T-01 | `feat/t04-vue-three-role-shell` | ایجاد `main.ts`، `App.vue`، Router، Pinia، RTL/Vazirmatn و تبدیل `account.ts` به ۳ نقش بارینو | Vitest domain | Proposed |
| T-05 | ثبت‌نام واقعی سرورساید با Argon2id و OTP | BF-01 | همه | P0 | T-03 | `feat/t05-auth-register-otp-api` | عدم ذخیره رمز یا OTP خام؛ TTL ۲ دقیقه و محدودیت نرخ | Pytest auth + rate-limit | Proposed |
| T-06 | ورود، خروج و نشست امن (`HttpOnly` + `CSRF`) | BF-01 | همه | P0 | T-05 | `feat/t06-cookie-sessions-csrf` | ریدایرکت کاربر بدون نشست، CSRF و قفل ۱۵ دقیقه‌ای پس از ۵ خطا | Pytest + Playwright | Proposed |
| T-07 | اتصال صفحات ورود/ثبت‌نام Vue به API واقعی | BF-01 | همه | P0 | T-04, T-06 | `feat/t07-vue-auth-pages` | ثبت‌نام و ورود واقعی هر ۳ نقش و انتقال به داشبورد | Playwright auth | Proposed |
| T-08 | بازیابی و تغییر رمز عبور با OTP | BF-01, BF-30 | همه | P1 | T-06 | `feat/t08-password-reset-flow` | تغییر موفق رمز و ابطال نشست‌های قبلی | Pytest + Playwright | Proposed |
| T-09 | میدل‌ور RBAC و کنترل مالکیت شیء | BF-04 | همه | P0 | T-06 | `feat/t09-rbac-object-ownership` | پاسخ ۴۰۳/۴۰۴ برای درخواست غیرمالک یا نقش غیرمجاز | Pytest security matrix | Proposed |
| T-10 | پروفایل‌های سه‌نقشی و آدرس انبار/مغازه | BF-02 | همه | P0 | T-09 | `feat/t10-role-profiles-api-ui` | ثبت و ویرایش پروفایل و آدرس برای عمده‌فروش، راننده و مغازه‌دار | Pytest + Playwright | Proposed |
| T-11 | مدیریت مدارک راننده و خودرو (KYC) | BF-03 | راننده | P0 | T-10 | `feat/t11-driver-kyc-docs` | آپلود گواهینامه، پلاک و بیمه خارج از webroot با وضعیت `PENDING` | Pytest + Playwright | Proposed |
| T-12 | دفتر مغازه‌ها و فهرست کالاهای عمده‌فروش | BF-02 | عمده‌فروش | P0 | T-10 | `feat/t12-shop-and-catalog-book` | تعریف و جستجوی مغازه‌های طرف قرارداد و کالاها جهت انتخاب در لیست توزیع | Pytest + Playwright | Proposed |
| T-13 | موتور جستجو و نرمال‌سازی فارسی سراسری | BF-30 | همه | P1 | T-04 | `feat/t13-persian-search-filters` | نرمال‌سازی `۰-۹`/`٠-٩` و `ي/ك`، فیلتر تاریخ شمسی و نوار چسبان موبایل | Vitest + Playwright | Proposed |
| T-14 | ماشین وضعیت لیست توزیع و ایستگاه‌ها | BF-09 | همه | P0 | T-09 | `feat/t14-distribution-state-machine` | رد انتقال‌های غیرمجاز و ثبت رویداد زمان‌دار برای هر تغییر وضعیت | Pytest state machine | Proposed |
| T-15 | ایجاد و مدیریت لیست توزیع روزانه | BF-05, BF-06, BF-07 | عمده‌فروش | P0 | T-12, T-14 | `feat/t15-daily-distribution-list` | انتخاب مغازه، کالا، تعداد درخواستی، ترتیب مسیر و ویرایش پیش از بارگیری | Pytest + Playwright | Proposed |
| T-16 | مدیریت رانندگان و درخواست‌های توزیع | BF-05, BF-10 | عمده‌فروش | P0 | T-11, T-15 | `feat/t16-manage-drivers-requests` | مشاهده لیست درخواست‌های فعال، وضعیت رانندگان و فیلتر روز/وضعیت | Pytest + Playwright | Proposed |
| T-17 | تخصیص دستی درخواست به راننده و پذیرش اتمیک | BF-10, BF-11 | عمده‌فروش، راننده | P0 | T-16 | `feat/t17-manual-driver-dispatch` | واگذاری به راننده، قفل هم‌زمانی دیتابیس و پاسخ `409` در پذیرش هم‌زمان | Pytest concurrency + E2E | Proposed |
| T-18 | موتور قابل توسعه تخصیص خودکار راننده (Auto-Dispatch) | BF-10 | عمده‌فروش، راننده | P1 | T-17 | `feat/t18-auto-dispatch-engine` | رابط `DispatcherStrategy` و الگوریتم امتیازدهی/پیشنهاد خودکار بر پایه مسیر، ظرفیت و KYC | Pytest unit + integration | Proposed |
| T-19 | کارتابل مسیر و سفارش‌های راننده | BF-12 | راننده | P0 | T-17 | `feat/t19-driver-route-queue` | نمایش ایستگاه‌های امروز، کالاها و تعداد درخواستی با جستجو و اسکرول در موبایل | Playwright E2E | Proposed |
| T-20 | ثبت بارگیری، وضعیت در مسیر و زمان دقیق | BF-13 | راننده | P0 | T-19 | `feat/t20-driver-pickup-transit` | تغییر وضعیت به `PICKED_UP` و `IN_TRANSIT` با مهر زمان UTC/تهران | Pytest + Playwright | Proposed |
| T-21 | ثبت مقدار واقعی تحویل و اختلاف اقلام | BF-17 | راننده | P0 | T-20 | `feat/t21-actual-qty-discrepancy` | ورود مقدار واقعی تحویل، محاسبه خودکار اختلاف با مقدار درخواستی و ثبت اجباری علت | Pytest + Vitest + E2E | Proposed |
| T-22 | آپلود و نگهداری امن عکس بار و رسید | BF-17 | راننده | P0 | T-20 | `feat/t22-cargo-receipt-photos` | ثبت عکس کالاهای تحویلی و رسید با پیش‌نمایش و دریافت از طریق Signed URL | Pytest + Playwright | Proposed |
| T-23 | کامپوننت بوم امضای دستی مغازه‌دار با انگشت | BF-16 | راننده، مغازه‌دار | P0 | T-04 | `feat/t23-finger-signature-canvas` | بوم امضای دستی لمسی/موس (`touch-action: none`) با پاک‌کردن؛ متمایز از اثر انگشت بیومتریک | Vitest + Playwright | Proposed |
| T-24 | نهایی‌سازی تحویل، OTP، زمان و قفل POD | BF-15, BF-16, BF-17 | راننده، مغازه‌دار | P0 | T-21, T-22, T-23 | `feat/t24-delivery-pod-seal` | OTP گیرنده + مقدار واقعی + عکس + امضای دستی + ارسال Idempotent و قفل POD با SHA-256 | Pytest + Playwright | Proposed |
| T-25 | ثبت تحویل ناموفق و استثناها | BF-19 | راننده | P1 | T-20 | `feat/t25-failed-delivery-flow` | ثبت `DELIVERY_FAILED` با دلیل و عکس مدرک و اعلان فوری به عمده‌فروش | Pytest + Playwright | Proposed |
| T-26 | تولید رسید دیجیتال و دانلود PDF فارسی | BF-18 | همه | P1 | T-24 | `feat/t26-delivery-receipt-pdf` | خروجی PDF فارسی با اقلام درخواستی/تحویلی، اختلاف، امضای دستی و زمان | Pytest + Playwright | Proposed |
| T-27 | پورتال مغازه‌دار: بارهای در راه و رسیدها | BF-14, BF-18 | مغازه‌دار | P0 | T-24, T-26 | `feat/t27-shopkeeper-incoming-receipts` | نمایش بارهای در راه، اقلام و بایگانی رسیدهای PDF با دسترسی ایزوله | Pytest + Playwright | Proposed |
| T-28 | ثبت چک دریافتی و مدیریت سررسید | BF-20 | عمده‌فروش | P0 | T-12 | `feat/t28-cheque-registration` | ثبت بانک، سری، مبلغ صحیح ریال (`BIGINT`)، سررسید شمسی و تصویر چک | Pytest + Playwright | Proposed |
| T-29 | چرخه عمر چک: ثبت پاس‌شدن یا برگشت‌خوردن | BF-21, BF-22, BF-25 | عمده‌فروش | P0 | T-28 | `feat/t29-cheque-pass-bounce-flow` | ماشین وضعیت `CLEARED`/`BOUNCED`، دفتر کل غیرقابل حذف و بازگشایی بدهی در برگشت | Pytest + Playwright | Proposed |
| T-30 | یادآوری پرداخت چک (تقویم کاری تهران) | BF-23 | عمده‌فروش، مغازه‌دار | P0 | T-28 | `feat/t30-cheque-due-reminders` | یادآور پیش از سررسید در روزهای کاری `Asia/Tehran` با پیش‌نمایش پیام | Pytest + Playwright | Proposed |
| T-31 | نمای چک‌ها و سررسید در پورتال مغازه‌دار | BF-24 | مغازه‌دار | P1 | T-29 | `feat/t31-shopkeeper-cheques-view` | نمایش چک‌ها، سررسیدها، وضعیت پاس/برگشت و تأیید تحویل چک (فقط‌خواندنی مالی) | Pytest + Playwright | Proposed |
| T-32 | کارتابل پیگیری و آشتی اختلافات کالا | BF-28 | عمده‌فروش، مغازه‌دار | P1 | T-24 | `feat/t32-discrepancy-resolution` | مقایسه مقدار درخواستی/تحویلی، عکس و ثبت نتیجه اصلاحیه | Pytest + Playwright | Proposed |
| T-33 | داشبورد زنده عمده‌فروش (توزیع و چک) | BF-26 | عمده‌فروش | P0 | T-24, T-29 | `feat/t33-wholesaler-live-dashboard` | جایگزینی کارت‌های ایستا با آمار لحظه‌ای توزیع امروز، اختلاف‌ها و سررسید چک‌ها | Pytest + Playwright | Proposed |
| T-34 | داشبورد زنده راننده و مغازه‌دار | BF-26 | راننده، مغازه‌دار | P0 | T-19, T-27, T-31 | `feat/t34-driver-shop-dashboards` | آمار زنده ایستگاه‌های باقی‌مانده راننده و بارهای در راه/چک‌های مغازه‌دار | Playwright E2E | Proposed |
| T-35 | گزارش‌های روزانه و ماهانه بارینو | BF-29 | عمده‌فروش، راننده | P1 | T-33 | `feat/t35-daily-monthly-reports` | گزارش روزانه و ماهانه توزیع، اختلاف اقلام، عملکرد رانندگان و چک‌ها + CSV | Pytest + Playwright | Proposed |
| T-36 | مرکز اعلان‌های درون‌برنامه‌ای و Outbox پیامکی | BF-27 | همه | P0 | T-05, T-30 | `feat/t36-notifications-outbox` | صف Outbox با بازآزمایی پیامک‌های OTP/تخصیص/تحویل/یادآور چک و زنگوله اعلان‌ها | Pytest worker + E2E | Proposed |
| T-37 | لاگ حسابرسی امنیت (`AuditEvent`) و نشست‌ها | BF-30 | همه | P0 | T-09 | `feat/t37-audit-log-security` | ثبت عملیات حساس بدون افشای رمز/OTP/تصویر چک در لاگ‌های متنی | Pytest security | Proposed |
| T-38 | پنل ادمین داخلی — تأیید KYC و مدیریت حساب | ADM-01, ADM-02 | ادمین داخلی | P1 | T-11, T-37 | `feat/t38-admin-kyc-moderation` | مسیر ایزوله `/admin` برای تأیید/رد مدارک راننده و رفع قفل/تعلیق حساب | Pytest + Playwright | Proposed |
| T-39 | پنل ادمین داخلی — پایش Outbox و تعطیلات تهران | ADM-03..05 | ادمین داخلی | P2 | T-36, T-38 | `feat/t39-admin-outbox-holidays` | مشاهده خطای پیامک، بازبینی لاگ و تنظیم تقویم تعطیلات رسمی تهران | Pytest + Playwright | Proposed |
| T-40 | حالت PWA و صف آفلاین راننده | BF-31 | راننده | P3 | T-24 | `feat/t40-driver-offline-queue` | ذخیره موقت مقدار تحویل، عکس و امضای دستی در IndexedDB و ارسال Idempotent آنلاین | Playwright offline | Proposed |
| T-41 | تست‌های E2E توزیع، تحویل و امضای دستی | QA | عمده‌فروش، راننده | P0 | T-24 | `test/t41-e2e-distribution-pod` | فعال‌سازی `test.fixme` و پوشش کامل ساخت لیست، مقدار واقعی/اختلاف و بوم امضا | Playwright desktop/mobile | Proposed |
| T-42 | تست‌های E2E مغازه‌دار، چک‌ها و گزارش‌ها | QA | مغازه‌دار، عمده‌فروش | P0 | T-35 | `test/t42-e2e-cheques-reports` | پوشش جستجو/اسکرول، دانلود PDF، چرخه پاس/برگشت چک، گزارش ماهانه و ۴۰۳ | Playwright desktop/mobile | Proposed |
| T-43 | بازبینی دسترس‌پذیری (WCAG) و موبایل `360px` | QA | همه | P1 | T-41, T-42 | `qa/t43-a11y-mobile-audit` | کنترل پیمایش کیبورد، ARIA و نبود اسکرول افقی غیرمنتظره در همه صفحات | Playwright + Axe | Proposed |
| T-44 | استقرار Vercel و خط لوله CI/CD | Ops | سیستمی | P0 | T-41, T-42 | `ops/t44-vercel-cicd-deploy` | تنظیم `vercel.json`، پروکسی امن کوکی، CI تست خودکار و بررسی بیلد تولید | CI + Smoke Prod URL | Proposed |

---

## Current sprint — Sprint 0

Goal: aligned official documentation (`SRS.md`, `AGENTS.md`, `Task-List.md`), verified `standalone/` three-role authentication demo and Playwright E2E baseline before entering Phase 3 implementation (`T-02`–`T-07`).

| Workstream | Scope | State |
|---|---|---|
| Documentation (Phase 2) | `SRS.md`, `AGENTS.md`, `Task-List.md` aligned to official Barino wholesale distribution domain, finger-drawn signature rule, auto-dispatch extensibility & 44-branch backlog | Done (awaiting user review) |
| Legacy doc cleanup (`T-01` remainder) | `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/adr/`, `docs/features/F-002-identity/` alignment | Proposed |
| BF-01 UI | `standalone/login.html` and `standalone/register.html`: 3-role selection, validation, demo OTP, session guard | In Review |
| BF-26 UI | Role-aware post-login landing (`standalone/dashboard.html`) with static feature cards | In Review |
| Automated E2E baseline | `tests/e2e/` Playwright suite (18 active passing checks + 6 `test.fixme` operational contracts) via Express ESM `server.js` | Done |
| Production Backend & Vue App | FastAPI, PostgreSQL, Argon2id, HttpOnly/CSRF, SMS outbox, Vue 3 migration (`T-03`+) | Proposed |

Explicitly out of Sprint 0: real SMS delivery, KYC upload, daily distribution lists, finger signature canvas, cheque workflows, backend APIs.

### Sprint 0 delivery checklist

- [x] `SRS.md`, `AGENTS.md`, and `Task-List.md` aligned to the official Barino wholesale distribution model (`T-01` core docs).
- [x] `standalone/login.html` — branded split layout, mobile + password, remember-me, 3-role demo quick-fill, lockout after 5 failures, accessible errors.
- [x] `standalone/register.html` — role choice (`WHOLESALE_OWNER` / `DRIVER` / `SHOPKEEPER`), dynamic name label, password strength, terms, OTP step with countdown and resend.
- [x] `standalone/assets/auth.css` & `auth.js` — self-contained RTL design system and demo runtime (`localStorage` demo only).
- [x] `standalone/assets/fonts/Vazirmatn-Variable.woff2` — bundled font, no CDN.
- [x] Root Express ESM `server.js` + `package.json` syntax checks (`npm run build` / `npm run lint`).
- [x] Automated Playwright E2E suite in `agentic-scheduling-blueprint/tests/e2e/` (18 active passing tests on desktop & mobile + 6 `test.fixme` future contracts).
- [ ] Clean up dead legacy `SHIPPER`/`CARRIER` code in `standalone/assets/app.js`/`app.ts` and `serve.js` (`T-02`).
- [ ] Align remaining legacy docs (`ARCHITECTURE.md`, `ROADMAP.md`, `ADRs`, `F-002-identity`).
- [ ] Backend endpoints, password hashing, sessions, SMS, rate limiting, password reset (`T-03`–`T-08`).

## Known documentation debt

These older technical documents still contain legacy marketplace vocabulary (`shipper`, `carrier`, `recipient`) and must be aligned before their dependent implementation tasks move to `Ready`:

- `docs/ARCHITECTURE.md` — module map and party model.
- `docs/ROADMAP.md` — phases still named for the marketplace.
- `docs/adr/0003-proof-of-delivery-evidence.md` through `0008-authentication-sessions.md` — align role codes and evidence/cheque details with `SRS.md` v3.0+.
- `docs/features/F-002-identity/SPEC.md` and `PLAN.md` — two-role draft; needs migration to `BF-01-identity` three-role model.

## Change log

| Date | Change |
|---|---|
| 2026-11-16 | Initial backlog for an appointment-scheduling product. Superseded. |
| 2026-11-17 | Backlog rewritten for cargo delivery, POD and cheque settlement; marketplace roles. Superseded. |
| 2026-11-17 | Dependency-free `standalone/` auth demo delivered (two roles). |
| 2026-11-24 | Login page made self-contained with hardcoded test credentials. Superseded. |
| 2026-11-25 | Backlog aligned to the three-role wholesale model (`BF-01`–`BF-32`); auth pages rebuilt on the new design; role-aware dashboard landing. |
| 2026-12-02 | Phase 2 documentation update: aligned `SRS.md`, `AGENTS.md`, and `Task-List.md` to official Barino wholesale distribution reference, finger-drawn signature rule, extensible auto-dispatch, daily/monthly reports, and added 44-branch roadmap (`T-01`–`T-44`). |
