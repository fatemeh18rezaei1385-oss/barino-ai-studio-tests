# Domain Glossary — Persian ↔ English

Canonical vocabulary for Barino. Code, database columns, API fields and ADRs use the English term.
UI copy, SMS templates and support scripts use the Persian term. Update this file whenever a new
domain concept is introduced.

## Actors

| English | Persian | Notes |
|---|---|---|
| Wholesale owner | صاحب عمده‌فروشی | Business account that plans delivery lists, assigns drivers, owns invoices and cheques. Role code `WHOLESALE_OWNER`. |
| Driver | راننده | Person who moves the goods, advances stops and captures delivery evidence. Role code `DRIVER`. |
| Shopkeeper | مغازه‌دار | Shop that receives goods, signs the delivery and may issue a cheque. Role code `SHOPKEEPER`. |
| Signer | امضاکننده | Person signing at the shop; must be linked to the shop (owner or authorised employee). |
| Business | کسب‌وکار | Registered owner or shop entity; owns addresses, contacts and financial records. |
| Operations / support | پشتیبانی فنی | System operator, not a product role in this version. |

## Distribution

| English | Persian | Notes |
|---|---|---|
| Delivery list | لیست توزیع / لیست تحویل روز | The day's plan: stops, items and route order. Aggregate root. |
| Stop | ایستگاه / مقصد | One shop to visit on a list. |
| Cargo item | قلم بار | Goods line: name, unit, planned quantity, weight, declared value. |
| Planned quantity | تعداد برنامه‌ریزی‌شده | What the owner intended to send. Never overwritten by a correction. |
| Delivered quantity | تعداد تحویل‌شده | What the shop actually received; drives stock and receivables. |
| Correction | اصلاحیه | Explicit change to a quantity or item at hand-over, with reason and evidence. |
| Reason code | کد دلیل | `SHORTAGE`, `DAMAGE`, `REFUSED`, `SUBSTITUTION`, `OTHER`. |
| Route order | ترتیب مسیر | Sequence of stops; reorderable and audited. |
| Dispatch | ارسال به راننده | Publishing a list and assigning it to a driver. |
| Assignment | تخصیص | Binding a list to one driver. One active driver per list. |
| Reassignment | تخصیص مجدد | New assignment record that supersedes the previous one. |
| Work queue | کارتابل راننده | The driver's assigned stops and their states. |
| En route | در راه | Driver is on the way to the stop. |
| Delivered | تحویل شد | Terminal success state for a stop; requires proof. |
| Failed | تحویل نشد | Attempted, not completed; reason required. |
| Disputed | دارای اختلاف | Delivery recorded with a shopkeeper objection. |
| Delivery status board | تابلوی وضعیت تحویل | Owner view of delivered / en route / issue counts. |
| Daily report | گزارش روز | End-of-day summary: shops visited, complete, disputed, not visited. |
| Waybill | بارنامه | The physical or rendered document listing the load. |
| Consignment code | کد بارنامه | Human-readable reference; never an authorization token. |
| Proof of delivery (POD) | مدرک تحویل | Immutable evidence bundle for one stop. |
| Delivery receipt | رسید تحویل | Rendered document/PDF derived from the POD. |
| Signature | امضا | Canvas capture stored as an image plus metadata. |
| OTP | رمز یک‌بارمصرف | Six-digit code confirming the shopkeeper's mobile at hand-over. |
| Evidence manifest | مانیفست شواهد | Canonical JSON of metadata and file hashes. |
| Hash seal | مهر هش | SHA-256 over the canonical manifest. |
| Amendment | اصلاحیه مدرک | Superseding evidence record referencing the original. |
| Paper waybill | بارنامه کاغذی | Exception path requiring owner review. |
| Geolocation | موقعیت مکانی | Optional coarse, consent-based location for operations. |

## Cheques and finance

| English | Persian | Notes |
|---|---|---|
| Cheque | چک | A negotiable instrument; not cash until cleared. |
| Post-dated cheque | چک مدت‌دار | Due date in the future. |
| Cheque serial number | شماره چک | Sensitive; masked for non-owners. |
| Drawer | صادرکننده چک | Shopkeeper who issued the cheque. |
| Beneficiary | ذی‌نفع | Party entitled to the amount; usually the wholesale owner. |
| Due date | تاریخ سررسید | Jalali display, UTC instant for computation. |
| Cheque reminder | یادآوری چک | Pre-due message to the drawer, one per cheque per day at most. |
| Registered | ثبت‌شده | Recorded, not yet deposited. |
| In collection | در جریان وصول | Presented to the bank. |
| Cleared / passed | پاس شد | Funds confirmed; the only status that moves cash. |
| Bounced | برگشت خورد | Rejected by the bank; reopens allocations and triggers follow-up. |
| Represented | ارائه مجدد | Presented again after a bounce. |
| Returned | برگشت داده شد | Returned to the beneficiary; terminal. |
| Legal action | اقدام حقوقی | Escalated after bounce/return. |
| Cancelled | ابطال‌شده | Cancelled before deposit. |
| Settlement | تسویه | Final reconciliation of a receivable. |
| Allocation | تخصیص چک | Applying all or part of a cheque amount to invoices. |
| Receivable | مطالبات | Amount owed by a shopkeeper. |
| Ledger entry | سند حسابداری | Double-entry line; append-only. |
| Reversal | برگشت سند | Compensating entry, never a deletion. |
| Cheque ageing | گزارش عمر چک | Cheques grouped by time to/from due date. |
| Bank inquiry | استعلام چک | Advisory bank check (صیاد / استعلام), not authoritative. |

## Money and time

| English | Persian | Notes |
|---|---|---|
| Rial (IRR) | ریال | Stored unit; integer only. |
| Toman | تومان | Display convenience only (10 Rial = 1 Toman); never stored. |
| Instant | لحظه | UTC timestamp in storage and API. |
| Business day | روز کاری | Evaluated in `Asia/Tehran` with a configurable holiday calendar. |
| Jalali date | تاریخ شمسی | Display only; never the sole persisted representation. |
| Payment terms | شرایط پرداخت | Cash, card, credit, cheque. |
| Quiet hours | ساعات عدم ارسال | No reminders are sent in this window. |

## Naming rules

- `delivery_list` is the aggregate; do not use `order`, `route` or `trip` in code.
- `stop` is a shop visit; `shop` is the business; `shopkeeper` is the person/account.
- `wholesale_owner` is the business role; do not use `shipper`, `merchant` or `vendor`.
- `driver` is the person and the role; do not use `carrier`.
- `delivery_proof` is the evidence entity; `receipt` is the rendered document.
- `correction` is an explicit quantity/item change; never call it an "edit".
- Use the British spelling `cheque` in all identifiers, including API fields and tables.
- Tracking codes, consignment codes and cheque serials are never authorization tokens.
