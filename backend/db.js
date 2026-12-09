import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  generateId,
  hashPassword,
  nowUtcIso,
  sha256Hex,
  tehranDateParts,
} from './security.js'

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    mobile TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    primary_role_code TEXT NOT NULL CHECK (primary_role_code IN ('WHOLESALE_OWNER', 'DRIVER', 'SHOPKEEPER', 'INTERNAL_OPS')),
    mobile_verified INTEGER NOT NULL DEFAULT 0 CHECK (mobile_verified IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING_VERIFICATION', 'LOCKED', 'SUSPENDED')),
    failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until_utc TEXT NULL,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL,
    is_public_signup INTEGER NOT NULL DEFAULT 1 CHECK (is_public_signup IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    resource TEXT NOT NULL,
    action TEXT NOT NULL,
    description_fa TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS user_roles (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    assigned_at_utc TEXT NOT NULL,
    PRIMARY KEY (user_id, role_id)
) STRICT;

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
) STRICT;

CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    remember_me INTEGER NOT NULL DEFAULT 0 CHECK (remember_me IN (0, 1)),
    user_agent TEXT NULL,
    ip_address TEXT NULL,
    expires_at_utc TEXT NOT NULL,
    revoked_at_utc TEXT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS wholesaler_profiles (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    business_name TEXT NOT NULL,
    address TEXT NULL,
    sms_reminder_template TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS driver_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NULL UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    wholesaler_id TEXT NULL REFERENCES wholesaler_profiles(id) ON DELETE SET NULL,
    display_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    plate_number TEXT NOT NULL,
    capacity_label TEXT NOT NULL DEFAULT 'استاندارد',
    kyc_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED')),
    availability_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE', 'ON_ROUTE', 'OFFLINE', 'SUSPENDED')),
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS driver_kyc_documents (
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

CREATE TABLE IF NOT EXISTS shops (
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

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'عدد',
    default_unit_price_irr INTEGER NOT NULL CHECK (default_unit_price_irr >= 0),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS delivery_lists (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
    current_driver_id TEXT NULL REFERENCES driver_profiles(id) ON DELETE SET NULL,
    route_order INTEGER NOT NULL DEFAULT 1 CHECK (route_order >= 1),
    dispatch_date_tehran TEXT NOT NULL,
    date_jalali TEXT NOT NULL,
    month_key TEXT NOT NULL,
    is_today INTEGER NOT NULL DEFAULT 1 CHECK (is_today IN (0, 1)),
    status TEXT NOT NULL CHECK (status IN (
        'PENDING', 'ASSIGNED', 'PICKED_UP', 'EN_ROUTE',
        'DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'FAILED', 'CANCELLED'
    )),
    dispatch_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (dispatch_mode IN ('MANUAL', 'AUTO_EXTENSIBLE')),
    rate_locked INTEGER NOT NULL DEFAULT 1 CHECK (rate_locked IN (0, 1)),
    delivery_fee_irr INTEGER NOT NULL DEFAULT 1200000 CHECK (delivery_fee_irr >= 0),
    planned_total_irr INTEGER NOT NULL DEFAULT 0 CHECK (planned_total_irr >= 0),
    delivered_total_irr INTEGER NULL CHECK (delivered_total_irr >= 0),
    discrepancy_reason TEXT NULL,
    discrepancy_note TEXT NULL,
    accepted_at_utc TEXT NULL,
    created_at_utc TEXT NOT NULL,
    updated_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS otp_challenges (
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

CREATE TABLE IF NOT EXISTS delivery_list_items (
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

CREATE TABLE IF NOT EXISTS driver_assignments (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE RESTRICT,
    assigned_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    assignment_status TEXT NOT NULL CHECK (assignment_status IN ('ACTIVE', 'REASSIGNED', 'RELEASED', 'COMPLETED', 'CANCELLED')),
    assigned_at_utc TEXT NOT NULL,
    ended_at_utc TEXT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_assignment
ON driver_assignments(delivery_list_id)
WHERE assignment_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS distribution_events (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    actor_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    label_fa TEXT NOT NULL,
    at_jalali TEXT NOT NULL,
    reason_or_note TEXT NULL,
    occurred_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS delivery_proofs (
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
    delivered_at_jalali TEXT NOT NULL,
    delivered_at_utc TEXT NOT NULL,
    is_locked INTEGER NOT NULL DEFAULT 1 CHECK (is_locked = 1)
) STRICT;

CREATE TABLE IF NOT EXISTS shopkeeper_issue_reports (
    id TEXT PRIMARY KEY,
    delivery_list_id TEXT NOT NULL REFERENCES delivery_lists(id) ON DELETE CASCADE,
    reported_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    issue_note TEXT NOT NULL,
    resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN', 'REVIEWED_BY_OWNER', 'RESOLVED')),
    owner_response_note TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS invoices (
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

CREATE TABLE IF NOT EXISTS cheques (
    id TEXT PRIMARY KEY,
    wholesaler_id TEXT NOT NULL REFERENCES wholesaler_profiles(id) ON DELETE RESTRICT,
    shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
    delivery_list_id TEXT NULL REFERENCES delivery_lists(id) ON DELETE SET NULL,
    serial_number TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    amount_irr INTEGER NOT NULL CHECK (amount_irr > 0),
    issue_date_jalali TEXT NOT NULL,
    due_date_utc TEXT NOT NULL,
    due_date_jalali TEXT NOT NULL,
    days_until_due INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN (
        'REGISTERED', 'IN_COLLECTION', 'CLEARED', 'BOUNCED', 'REPRESENTED', 'RETURNED', 'CANCELLED'
    )),
    bounced_reason TEXT NOT NULL DEFAULT '',
    shopkeeper_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (shopkeeper_confirmed IN (0, 1)),
    cheque_image_key TEXT NULL,
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS cheque_allocations (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    allocated_amount_irr INTEGER NOT NULL CHECK (allocated_amount_irr > 0),
    allocation_status TEXT NOT NULL CHECK (allocation_status IN ('ACTIVE', 'SETTLED', 'REOPENED_BY_BOUNCE', 'CANCELLED')),
    created_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS cheque_reminders (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE CASCADE,
    sent_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    channel TEXT NOT NULL CHECK (channel IN ('SMS', 'WHATSAPP', 'IN_APP')),
    message_preview TEXT NOT NULL,
    delivery_state TEXT NOT NULL DEFAULT 'SENT' CHECK (delivery_state IN ('QUEUED', 'SENT', 'FAILED')),
    sent_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS cheque_events (
    id TEXT PRIMARY KEY,
    cheque_id TEXT NOT NULL REFERENCES cheques(id) ON DELETE RESTRICT,
    actor_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    from_status TEXT NULL,
    to_status TEXT NOT NULL,
    label_fa TEXT NOT NULL,
    at_jalali TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'BANK', 'IMPORT')),
    reason TEXT NULL,
    occurred_at_utc TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS notifications (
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

CREATE TABLE IF NOT EXISTS audit_logs (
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

CREATE INDEX IF NOT EXISTS idx_delivery_lists_wholesaler_date ON delivery_lists(wholesaler_id, dispatch_date_tehran, status);
CREATE INDEX IF NOT EXISTS idx_delivery_lists_driver_status ON delivery_lists(current_driver_id, status, route_order);
CREATE INDEX IF NOT EXISTS idx_delivery_lists_shop_status ON delivery_lists(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_shops_mobile ON shops(mobile);
CREATE INDEX IF NOT EXISTS idx_cheques_wholesaler_due ON cheques(wholesaler_id, status, due_date_utc);
CREATE INDEX IF NOT EXISTS idx_cheques_shop_status ON cheques(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, occurred_at_utc);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(recipient_user_id, is_read, created_at_utc);

CREATE TRIGGER IF NOT EXISTS trg_prevent_pod_update
BEFORE UPDATE ON delivery_proofs
BEGIN
    SELECT RAISE(ABORT, 'delivery_proofs is immutable once sealed');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_pod_delete
BEFORE DELETE ON delivery_proofs
BEGIN
    SELECT RAISE(ABORT, 'delivery_proofs cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_audit_log_mutation
BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_audit_log_delete
BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_enforce_cheque_allocation_cap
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
`

function makeSampleSignatureSvg() {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110" viewBox="0 0 320 110">' +
    '<rect width="320" height="110" fill="#ffffff"/>' +
    '<path d="M36 74 C58 32, 74 88, 96 52 C112 28, 128 82, 154 58 C178 36, 198 76, 232 48 C252 34, 272 58, 286 44" ' +
    'fill="none" stroke="#08574f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<line x1="28" y1="88" x2="292" y2="88" stroke="#cbd8d3" stroke-width="1.2" stroke-dasharray="4 4"/>' +
    '</svg>'
  )
}

function makeSamplePhotoSvg(kind, code) {
  const isCargo = kind === 'cargo'
  const bg = isCargo ? '#eef8f5' : '#fff8eb'
  const accent = isCargo ? '#0a6a60' : '#b54708'
  const title = isCargo ? 'تصویر بار تحویلی' : 'تصویر رسید کاغذی'
  const sub = `${code || 'BRN'} · ثبت در محل`
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">' +
    `<rect width="320" height="180" rx="10" fill="${bg}"/>` +
    `<rect x="14" y="14" width="292" height="152" rx="8" fill="#ffffff" stroke="${accent}" stroke-width="1.8" stroke-dasharray="6 4"/>` +
    `<rect x="44" y="42" width="70" height="54" rx="8" fill="${bg}" stroke="${accent}" stroke-width="2"/>` +
    `<path d="M56 76 L74 58 L92 74 L104 64 L112 76" fill="none" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<text x="132" y="64" font-family="Tahoma, sans-serif" font-size="15" font-weight="bold" fill="#10201d">${title}</text>` +
    `<text x="132" y="88" font-family="Tahoma, sans-serif" font-size="12" fill="#5b6e69">${sub}</text>` +
    `<text x="132" y="124" font-family="Tahoma, sans-serif" font-size="11" fill="${accent}">مستند پیوست‌شده در بارینو</text>` +
    '</svg>'
  )
}

export function seedDefaultProductsForWholesaler(db, wholesalerId) {
  const products = [
    { id: generateId('prd'), name: 'کارتن روغن سرخ‌کردنی', unit: 'کارتن', price: 1450000 },
    { id: generateId('prd'), name: 'کیسه برنج هاشمی ۱۰ کیلویی', unit: 'کیسه', price: 1200000 },
    { id: generateId('prd'), name: 'کارتن ماکارونی ۷۰۰ گرمی', unit: 'کارتن', price: 680000 },
    { id: generateId('prd'), name: 'بسته چای ممتاز ۵۰۰ گرمی', unit: 'بسته', price: 420000 },
    { id: generateId('prd'), name: 'شیر پاستوریزه کم‌چرب (شانه)', unit: 'شانه', price: 310000 },
  ]
  const stmt = db.prepare(
    `INSERT INTO products (id, wholesaler_id, name, unit, default_unit_price_irr, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`
  )
  products.forEach((p) => stmt.run(p.id, wholesalerId, p.name, p.unit, p.price))
}

function seedRolesAndPermissions(db) {
  const roles = [
    { code: 'WHOLESALE_OWNER', title: 'صاحب عمده‌فروشی', pub: 1 },
    { code: 'DRIVER', title: 'راننده', pub: 1 },
    { code: 'SHOPKEEPER', title: 'مغازه‌دار', pub: 1 },
    { code: 'INTERNAL_OPS', title: 'اپراتور داخلی', pub: 0 },
  ]
  const insertRole = db.prepare(
    `INSERT OR IGNORE INTO roles (code, title_fa, is_public_signup) VALUES (?, ?, ?)`
  )
  roles.forEach((r) => insertRole.run(r.code, r.title, r.pub))

  const permissions = [
    ['dist:create', 'distribution', 'create', 'ایجاد لیست توزیع جدید و قفل نرخ'],
    ['dist:read', 'distribution', 'read', 'مشاهده سفارش‌های توزیع'],
    ['dist:cancel', 'distribution', 'cancel', 'لغو سفارش توزیع'],
    ['dist:assign', 'distribution', 'assign', 'تخصیص راننده'],
    ['driver:route_update', 'distribution', 'update', 'ثبت وضعیت مسیر و تحویل ناموفق'],
    ['pod:submit', 'delivery_proof', 'create', 'ثبت مقدار واقعی، عکس، OTP و امضای دستی'],
    ['pod:read', 'delivery_proof', 'read', 'مشاهده شواهد تحویل و دانلود رسید'],
    ['dispute:create', 'issue_report', 'create', 'ثبت گزارش مغایرت مغازه‌دار'],
    ['dispute:resolve', 'issue_report', 'update', 'حل‌وفصل گزارش مغایرت'],
    ['user:manage', 'user', 'manage', 'مدیریت کاربران و پروفایل‌ها'],
    ['shop:manage', 'shop', 'manage', 'مدیریت دفتر مغازه‌ها'],
    ['driver:manage', 'driver', 'manage', 'مدیریت ناوگان رانندگان'],
    ['kyc:submit', 'kyc', 'create', 'بارگذاری مدارک احراز هویت راننده'],
    ['kyc:verify', 'kyc', 'update', 'تایید یا رد مدارک KYC'],
    ['cheque:create', 'cheque', 'create', 'ثبت چک جدید'],
    ['cheque:status_update', 'cheque', 'update', 'تغییر وضعیت وصول یا برگشت چک'],
    ['cheque:reminder_send', 'cheque', 'remind', 'ارسال یادآور سررسید چک'],
    ['cheque:read', 'cheque', 'read', 'مشاهده چک‌ها و سررسیدها'],
    ['report:export', 'report', 'export', 'مشاهده و خروجی گزارش‌ها'],
    ['admin:access', 'admin', 'access', 'دسترسی به پنل و API داخلی ادمین'],
    ['audit:read', 'audit_log', 'read', 'مشاهده لاگ‌های حسابرسی'],
  ]
  const insertPerm = db.prepare(
    `INSERT OR IGNORE INTO permissions (code, resource, action, description_fa) VALUES (?, ?, ?, ?)`
  )
  permissions.forEach((p) => insertPerm.run(p[0], p[1], p[2], p[3]))

  const grants = {
    WHOLESALE_OWNER: [
      'dist:create',
      'dist:read',
      'dist:cancel',
      'dist:assign',
      'pod:read',
      'dispute:resolve',
      'user:manage',
      'shop:manage',
      'driver:manage',
      'cheque:create',
      'cheque:status_update',
      'cheque:reminder_send',
      'cheque:read',
      'report:export',
    ],
    DRIVER: ['dist:read', 'driver:route_update', 'pod:submit', 'pod:read', 'kyc:submit', 'report:export'],
    SHOPKEEPER: ['dist:read', 'pod:read', 'dispute:create', 'cheque:read', 'report:export'],
    INTERNAL_OPS: [
      'dist:read',
      'pod:read',
      'dispute:resolve',
      'user:manage',
      'kyc:verify',
      'cheque:read',
      'report:export',
      'admin:access',
      'audit:read',
    ],
  }

  const getRole = db.prepare('SELECT id FROM roles WHERE code = ?')
  const getPerm = db.prepare('SELECT id FROM permissions WHERE code = ?')
  const grantStmt = db.prepare(
    `INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`
  )

  Object.entries(grants).forEach(([roleCode, permCodes]) => {
    const roleRow = getRole.get(roleCode)
    if (!roleRow) return
    permCodes.forEach((permCode) => {
      const permRow = getPerm.get(permCode)
      if (permRow) grantStmt.run(roleRow.id, permRow.id)
    })
  })
}

function saveEvidenceFile(evidenceDir, filename, textOrDataUrl) {
  fs.mkdirSync(evidenceDir, { recursive: true })
  const safeName = path.basename(filename)
  const target = path.resolve(evidenceDir, safeName)
  if (!target.startsWith(path.resolve(evidenceDir) + path.sep)) {
    throw new Error('Invalid evidence path')
  }
  if (typeof textOrDataUrl === 'string' && textOrDataUrl.startsWith('data:')) {
    const match = textOrDataUrl.match(/^data:([^;]+);base64,(.+)$/)
    if (match) {
      fs.writeFileSync(target, Buffer.from(match[2], 'base64'))
      return safeName
    }
    const commaIdx = textOrDataUrl.indexOf(',')
    if (commaIdx !== -1) {
      fs.writeFileSync(target, decodeURIComponent(textOrDataUrl.slice(commaIdx + 1)), 'utf8')
      return safeName
    }
  }
  fs.writeFileSync(target, String(textOrDataUrl || ''), 'utf8')
  return safeName
}

function seedInitialDemoData(db, evidenceDir) {
  const existing = db.prepare('SELECT id FROM users LIMIT 1').get()
  if (existing) return

  const now = nowUtcIso()
  const { tehranDate } = tehranDateParts()
  const demoPass = process.env.BARINO_DEMO_PASSWORD || 'Barino@1404'
  const demoPassHash = hashPassword(demoPass)

  const insertUser = db.prepare(
    `INSERT INTO users (id, mobile, full_name, password_hash, primary_role_code, mobile_verified, status, created_at_utc, updated_at_utc)
     VALUES (?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)`
  )
  insertUser.run('usr_demo_owner', '09121234567', 'سارا محمدی', demoPassHash, 'WHOLESALE_OWNER', now, now)
  insertUser.run('usr_demo_driver', '09351234567', 'رضا کریمی', demoPassHash, 'DRIVER', now, now)
  insertUser.run('usr_demo_shop', '09127654321', 'حسین احمدی', demoPassHash, 'SHOPKEEPER', now, now)

  const roleStmt = db.prepare('SELECT id FROM roles WHERE code = ?')
  const assignRole = db.prepare('INSERT INTO user_roles (user_id, role_id, assigned_at_utc) VALUES (?, ?, ?)')
  assignRole.run('usr_demo_owner', roleStmt.get('WHOLESALE_OWNER').id, now)
  assignRole.run('usr_demo_driver', roleStmt.get('DRIVER').id, now)
  assignRole.run('usr_demo_shop', roleStmt.get('SHOPKEEPER').id, now)

  db.prepare(
    `INSERT INTO wholesaler_profiles (id, owner_user_id, business_name, address, created_at_utc)
     VALUES (?, ?, ?, ?, ?)`
  ).run('wh_demo_mohammadi', 'usr_demo_owner', 'پخش محمدی', 'تهران، انبار مرکزی پخش محمدی', now)

  db.prepare(
    `INSERT INTO driver_profiles (id, user_id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, capacity_label, kyc_status, availability_status, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('drv_karimi', 'usr_demo_driver', 'wh_demo_mohammadi', 'رضا کریمی', '09351234567', 'وانت نیسان آبی', '۴۵ ب ۷۱۲ ایران ۱۱', '۲ تن', 'VERIFIED', 'AVAILABLE', now)

  db.prepare(
    `INSERT INTO driver_profiles (id, user_id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, capacity_label, kyc_status, availability_status, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run('drv_hosseini', null, 'wh_demo_mohammadi', 'مسعود حسینی', '09195556677', 'کامیونت ایسوزو ۶ تن', '۲۸ ع ۳۱۹ ایران ۴۴', '۶ تن', 'VERIFIED', 'AVAILABLE', now)

  const insertShop = db.prepare(
    `INSERT INTO shops (id, wholesaler_id, shopkeeper_user_id, shop_name, owner_name, mobile, address, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  insertShop.run('shop_ahmadi', 'wh_demo_mohammadi', 'usr_demo_shop', 'سوپرمارکت احمدی', 'حسین احمدی', '09127654321', 'تهران، خیابان ولیعصر، کوچه بهار، پلاک ۱۲', now)
  insertShop.run('shop_alborz', 'wh_demo_mohammadi', null, 'سوپرمارکت البرز', 'علی رضایی', '09129876543', 'تهران، بلوار کشاورز، نبش خیابان فلسطین، پلاک ۴۸', now)
  insertShop.run('shop_negin', 'wh_demo_mohammadi', null, 'فروشگاه نگین', 'مهدی ناصری', '09123334455', 'تهران، خیابان انقلاب، نرسیده به میدان فردوسی، پلاک ۹۱', now)

  const insertProd = db.prepare(
    `INSERT INTO products (id, wholesaler_id, name, unit, default_unit_price_irr, is_active) VALUES (?, ?, ?, ?, ?, 1)`
  )
  insertProd.run('prd_oil', 'wh_demo_mohammadi', 'کارتن روغن سرخ‌کردنی', 'کارتن', 1450000)
  insertProd.run('prd_rice', 'wh_demo_mohammadi', 'کیسه برنج هاشمی ۱۰ کیلویی', 'کیسه', 1200000)
  insertProd.run('prd_pasta', 'wh_demo_mohammadi', 'کارتن ماکارونی ۷۰۰ گرمی', 'کارتن', 680000)
  insertProd.run('prd_tea', 'wh_demo_mohammadi', 'بسته چای ممتاز ۵۰۰ گرمی', 'بسته', 420000)
  insertProd.run('prd_milk', 'wh_demo_mohammadi', 'شیر پاستوریزه کم‌چرب (شانه)', 'شانه', 310000)

  const insertDist = db.prepare(
    `INSERT INTO delivery_lists (
      id, code, wholesaler_id, shop_id, current_driver_id, route_order,
      dispatch_date_tehran, date_jalali, month_key, is_today, status, dispatch_mode,
      rate_locked, delivery_fee_irr, planned_total_irr, delivered_total_irr,
      discrepancy_reason, discrepancy_note, accepted_at_utc, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const insertItem = db.prepare(
    `INSERT INTO delivery_list_items (id, delivery_list_id, product_id, item_name_snapshot, unit_snapshot, unit_price_irr, planned_qty, delivered_qty)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const insertAssign = db.prepare(
    `INSERT INTO driver_assignments (id, delivery_list_id, driver_id, assigned_by_user_id, assignment_status, assigned_at_utc, ended_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
  const insertDistEvent = db.prepare(
    `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )

  // dist_101
  insertDist.run('dist_101', 'BRN-1405-101', 'wh_demo_mohammadi', 'shop_ahmadi', 'drv_karimi', 1, tehranDate, '۱۴۰۵/۰۹/۱۱', '۱۴۰۵/۰۹', 1, 'EN_ROUTE', 'MANUAL', 1850000, 20500000, null, '', '', now, now, now)
  insertItem.run('itm_101_1', 'dist_101', 'prd_oil', 'کارتن روغن سرخ‌کردنی', 'کارتن', 1450000, 10, null)
  insertItem.run('itm_101_2', 'dist_101', 'prd_rice', 'کیسه برنج هاشمی ۱۰ کیلویی', 'کیسه', 1200000, 5, null)
  insertAssign.run('asg_101', 'dist_101', 'drv_karimi', 'usr_demo_owner', 'ACTIVE', now, null)
  insertDistEvent.run('ev_101_1', 'dist_101', 'usr_demo_owner', 'CREATED', 'ثبت لیست توزیع توسط عمده‌فروش', '۱۴۰۵/۰۹/۱۱ · ۰۸:۱۰', now)
  insertDistEvent.run('ev_101_2', 'dist_101', 'usr_demo_owner', 'ASSIGNED', 'تخصیص به راننده (رضا کریمی)', '۱۴۰۵/۰۹/۱۱ · ۰۸:۲۵', now)
  insertDistEvent.run('ev_101_3', 'dist_101', 'usr_demo_driver', 'PICKED_UP', 'بارگیری از انبار مرکزی', '۱۴۰۵/۰۹/۱۱ · ۰۹:۰۰', now)
  insertDistEvent.run('ev_101_4', 'dist_101', 'usr_demo_driver', 'EN_ROUTE', 'در مسیر مغازه', '۱۴۰۵/۰۹/۱۱ · ۰۹:۱۵', now)

  // dist_102
  insertDist.run('dist_102', 'BRN-1405-102', 'wh_demo_mohammadi', 'shop_alborz', 'drv_karimi', 2, tehranDate, '۱۴۰۵/۰۹/۱۱', '۱۴۰۵/۰۹', 1, 'ASSIGNED', 'AUTO_EXTENSIBLE', 1400000, 10480000, null, '', '', null, now, now)
  insertItem.run('itm_102_1', 'dist_102', 'prd_pasta', 'کارتن ماکارونی ۷۰۰ گرمی', 'کارتن', 680000, 8, null)
  insertItem.run('itm_102_2', 'dist_102', 'prd_tea', 'بسته چای ممتاز ۵۰۰ گرمی', 'بسته', 420000, 12, null)
  insertAssign.run('asg_102', 'dist_102', 'drv_karimi', 'usr_demo_owner', 'ACTIVE', now, null)
  insertDistEvent.run('ev_102_1', 'dist_102', 'usr_demo_owner', 'CREATED', 'ثبت لیست توزیع توسط عمده‌فروش', '۱۴۰۵/۰۹/۱۱ · ۰۸:۳۰', now)
  insertDistEvent.run('ev_102_2', 'dist_102', 'usr_demo_owner', 'ASSIGNED', 'تخصیص به راننده (رضا کریمی)', '۱۴۰۵/۰۹/۱۱ · ۰۸:۴۵', now)

  // dist_103 (DELIVERED_WITH_DISCREPANCY)
  insertDist.run('dist_103', 'BRN-1405-103', 'wh_demo_mohammadi', 'shop_negin', 'drv_karimi', 3, tehranDate, '۱۴۰۵/۰۹/۱۰', '۱۴۰۵/۰۹', 0, 'DELIVERED_WITH_DISCREPANCY', 'MANUAL', 1650000, 11800000, 10350000, 'کسری در بارگیری', 'یک کارتن روغن در انبار جا مانده بود و در فاکتور کسر شد.', now, now, now)
  insertItem.run('itm_103_1', 'dist_103', 'prd_oil', 'کارتن روغن سرخ‌کردنی', 'کارتن', 1450000, 6, 5)
  insertItem.run('itm_103_2', 'dist_103', 'prd_milk', 'شیر پاستوریزه کم‌چرب (شانه)', 'شانه', 310000, 10, 10)
  insertAssign.run('asg_103', 'dist_103', 'drv_karimi', 'usr_demo_owner', 'COMPLETED', now, now)
  insertDistEvent.run('ev_103_1', 'dist_103', 'usr_demo_owner', 'CREATED', 'ثبت لیست توزیع توسط عمده‌فروش', '۱۴۰۵/۰۹/۱۰ · ۰۹:۰۰', now)
  insertDistEvent.run('ev_103_2', 'dist_103', 'usr_demo_driver', 'PICKED_UP', 'بارگیری و حرکت', '۱۴۰۵/۰۹/۱۰ · ۰۹:۴۰', now)
  insertDistEvent.run('ev_103_3', 'dist_103', 'usr_demo_driver', 'DELIVERED_WITH_DISCREPANCY', 'تحویل با ثبت اختلاف و امضای دستی مغازه‌دار', '۱۴۰۵/۰۹/۱۰ · ۱۱:۲۰', now)

  const sig103 = saveEvidenceFile(evidenceDir, 'sig_dist_103.svg', makeSampleSignatureSvg())
  const cargo103 = saveEvidenceFile(evidenceDir, 'cargo_dist_103.svg', makeSamplePhotoSvg('cargo', 'BRN-1405-103'))
  const rcpt103 = saveEvidenceFile(evidenceDir, 'receipt_dist_103.svg', makeSamplePhotoSvg('receipt', 'BRN-1405-103'))
  db.prepare(
    `INSERT INTO delivery_proofs (id, delivery_list_id, driver_id, client_proof_id, otp_challenge_id, otp_verified, signer_name, signature_storage_key, cargo_photo_key, receipt_photo_key, device_id, evidence_seal_sha256, delivered_at_jalali, delivered_at_utc, is_locked)
     VALUES (?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run('pod_103', 'dist_103', 'drv_karimi', 'seed_pod_103', 'مهدی ناصری', sig103, cargo103, rcpt103, 'seed-device', sha256Hex('BRN-1405-103|5|10'), '۱۴۰۵/۰۹/۱۰ · ۱۱:۲۰', now)

  // dist_104 (PENDING)
  insertDist.run('dist_104', 'BRN-1405-104', 'wh_demo_mohammadi', 'shop_ahmadi', null, 4, tehranDate, '۱۴۰۵/۰۹/۱۱', '۱۴۰۵/۰۹', 1, 'PENDING', 'MANUAL', 950000, 4650000, null, '', '', null, now, now)
  insertItem.run('itm_104_1', 'dist_104', 'prd_milk', 'شیر پاستوریزه کم‌چرب (شانه)', 'شانه', 310000, 15, null)
  insertDistEvent.run('ev_104_1', 'dist_104', 'usr_demo_owner', 'CREATED', 'ثبت لیست توزیع توسط عمده‌فروش (در انتظار تخصیص راننده)', '۱۴۰۵/۰۹/۱۱ · ۱۰:۰۰', now)

  // dist_105 (DELIVERED)
  insertDist.run('dist_105', 'BRN-1405-105', 'wh_demo_mohammadi', 'shop_ahmadi', 'drv_hosseini', 5, tehranDate, '۱۴۰۵/۰۹/۰۹', '۱۴۰۵/۰۹', 0, 'DELIVERED', 'MANUAL', 1100000, 11520000, 11520000, '', '', now, now, now)
  insertItem.run('itm_105_1', 'dist_105', 'prd_pasta', 'کارتن ماکارونی ۷۰۰ گرمی', 'کارتن', 680000, 12, 12)
  insertItem.run('itm_105_2', 'dist_105', 'prd_tea', 'بسته چای ممتاز ۵۰۰ گرمی', 'بسته', 420000, 8, 8)
  insertAssign.run('asg_105', 'dist_105', 'drv_hosseini', 'usr_demo_owner', 'COMPLETED', now, now)
  insertDistEvent.run('ev_105_1', 'dist_105', 'usr_demo_owner', 'CREATED', 'ثبت لیست توزیع توسط عمده‌فروش', '۱۴۰۵/۰۹/۰۹ · ۰۸:۳۰', now)
  insertDistEvent.run('ev_105_2', 'dist_105', 'usr_demo_owner', 'ASSIGNED', 'تخصیص به راننده (مسعود حسینی)', '۱۴۰۵/۰۹/۰۹ · ۰۹:۰۰', now)
  insertDistEvent.run('ev_105_3', 'dist_105', 'usr_demo_driver', 'DELIVERED', 'تحویل کامل با امضای دستی مغازه‌دار', '۱۴۰۵/۰۹/۰۹ · ۱۲:۱۵', now)

  const sig105 = saveEvidenceFile(evidenceDir, 'sig_dist_105.svg', makeSampleSignatureSvg())
  const cargo105 = saveEvidenceFile(evidenceDir, 'cargo_dist_105.svg', makeSamplePhotoSvg('cargo', 'BRN-1405-105'))
  const rcpt105 = saveEvidenceFile(evidenceDir, 'receipt_dist_105.svg', makeSamplePhotoSvg('receipt', 'BRN-1405-105'))
  db.prepare(
    `INSERT INTO delivery_proofs (id, delivery_list_id, driver_id, client_proof_id, otp_challenge_id, otp_verified, signer_name, signature_storage_key, cargo_photo_key, receipt_photo_key, device_id, evidence_seal_sha256, delivered_at_jalali, delivered_at_utc, is_locked)
     VALUES (?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run('pod_105', 'dist_105', 'drv_hosseini', 'seed_pod_105', 'حسین احمدی', sig105, cargo105, rcpt105, 'seed-device', sha256Hex('BRN-1405-105|12|8'), '۱۴۰۵/۰۹/۰۹ · ۱۲:۱۵', now)

  // Cheques
  const insertChq = db.prepare(
    `INSERT INTO cheques (id, wholesaler_id, shop_id, delivery_list_id, serial_number, bank_name, amount_irr, issue_date_jalali, due_date_utc, due_date_jalali, days_until_due, status, bounced_reason, shopkeeper_confirmed, created_at_utc)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  const insertChqEv = db.prepare(
    `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, occurred_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?)`
  )
  const insertChqRem = db.prepare(
    `INSERT INTO cheque_reminders (id, cheque_id, sent_by_user_id, channel, message_preview, delivery_state, sent_at_utc)
     VALUES (?, ?, ?, 'SMS', ?, 'SENT', ?)`
  )

  insertChq.run('chq_98123456', 'wh_demo_mohammadi', 'shop_ahmadi', '98123456', 'بانک ملت', 150000000, '۱۴۰۵/۰۸/۰۷', now, '۱۴۰۵/۰۹/۱۴', 3, 'IN_COLLECTION', '', 1, now)
  insertChqEv.run('cev_1', 'chq_98123456', 'usr_demo_owner', null, 'REGISTERED', 'ثبت چک دریافتی (۱۵۰٬۰۰۰٬۰۰۰ ریال)', '۱۴۰۵/۰۸/۰۷ · ۱۴:۱۰', now)
  insertChqEv.run('cev_2', 'chq_98123456', 'usr_demo_owner', 'REGISTERED', 'IN_COLLECTION', 'ارائه به بانک (در جریان وصول)', '۱۴۰۵/۰۹/۱۱ · ۰۹:۰۰', now)

  insertChq.run('chq_44556677', 'wh_demo_mohammadi', 'shop_negin', '44556677', 'بانک صادرات', 85000000, '۱۴۰۵/۰۷/۳۰', now, '۱۴۰۵/۰۹/۰۲', -9, 'CLEARED', '', 1, now)
  insertChqRem.run('crem_1', 'chq_44556677', 'usr_demo_owner', '۱۴۰۵/۰۸/۲۹ · یادآوری سررسید به فروشگاه نگین', now)
  insertChqEv.run('cev_3', 'chq_44556677', 'usr_demo_owner', null, 'REGISTERED', 'ثبت چک دریافتی', '۱۴۰۵/۰۷/۳۰ · ۱۱:۲۰', now)
  insertChqEv.run('cev_4', 'chq_44556677', 'usr_demo_owner', 'IN_COLLECTION', 'CLEARED', 'پاس‌شدن چک در بانک (CLEARED)', '۱۴۰۵/۰۹/۰۲ · ۱۶:۰۰', now)

  insertChq.run('chq_77889900', 'wh_demo_mohammadi', 'shop_alborz', '77889900', 'بانک ملی', 62000000, '۱۴۰۵/۰۷/۱۸', now, '۱۴۰۵/۰۸/۲۸', -14, 'BOUNCED', 'کسری موجودی حساب در تاریخ سررسید', 0, now)
  insertChqRem.run('crem_2', 'chq_77889900', 'usr_demo_owner', '۱۴۰۵/۰۸/۲۵ · یادآوری سررسید به سوپرمارکت البرز', now)
  insertChqEv.run('cev_5', 'chq_77889900', 'usr_demo_owner', null, 'REGISTERED', 'ثبت چک دریافتی', '۱۴۰۵/۰۷/۱۸ · ۱۳:۰۰', now)
  insertChqEv.run('cev_6', 'chq_77889900', 'usr_demo_owner', 'IN_COLLECTION', 'BOUNCED', 'برگشت‌خوردن چک (BOUNCED): کسری موجودی', '۱۴۰۵/۰۸/۲۸ · ۱۵:۴۰', now)

  insertChq.run('chq_55667788', 'wh_demo_mohammadi', 'shop_ahmadi', '55667788', 'بانک تجارت', 95000000, '۱۴۰۵/۰۹/۱۰', now, '۱۴۰۵/۰۹/۲۵', 14, 'REGISTERED', '', 0, now)
  insertChqEv.run('cev_7', 'chq_55667788', 'usr_demo_owner', null, 'REGISTERED', 'ثبت چک جدید توسط عمده‌فروش', '۱۴۰۵/۰۹/۱۰ · ۱۶:۲۰', now)
}

export function initDatabase({ dbPath, evidenceDir }) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  fs.mkdirSync(evidenceDir, { recursive: true })

  const db = new DatabaseSync(dbPath)
  db.exec(SCHEMA_SQL)
  const dlColumns = db.prepare(`PRAGMA table_info(delivery_lists)`).all()
  if (!dlColumns.some((c) => c.name === 'accepted_at_utc')) {
    db.exec(`ALTER TABLE delivery_lists ADD COLUMN accepted_at_utc TEXT NULL`)
  }
  db.exec(
    `UPDATE delivery_lists
     SET accepted_at_utc = COALESCE(accepted_at_utc, updated_at_utc)
     WHERE accepted_at_utc IS NULL
       AND status IN ('PICKED_UP', 'EN_ROUTE', 'DELIVERED', 'DELIVERED_WITH_DISCREPANCY')`
  )
  seedRolesAndPermissions(db)
  seedInitialDemoData(db, evidenceDir)

  return {
    db,
    evidenceDir: path.resolve(evidenceDir),
    saveEvidenceAsset(filename, contentOrDataUrl) {
      return saveEvidenceFile(evidenceDir, filename, contentOrDataUrl)
    },
  }
}
