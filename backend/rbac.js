import { generateId, nowUtcIso, parseCookies, sha256Hex } from './security.js'

export const SESSION_COOKIE_NAME = 'barino_sid'

export const ROLE_LABELS = {
  WHOLESALE_OWNER: 'صاحب عمده‌فروشی',
  DRIVER: 'راننده',
  SHOPKEEPER: 'مغازه‌دار',
  INTERNAL_OPS: 'اپراتور داخلی',
}

export const ROLE_MENU_CONFIG = {
  WHOLESALE_OWNER: {
    sidebarItems: ['overview', 'distributions', 'route', 'delivery', 'shops', 'cheques', 'reports'],
    tabs: [
      { id: 'owner-distributions', label: 'لیست توزیع روزانه' },
      { id: 'owner-drivers', label: 'رانندگان و تخصیص' },
      { id: 'shared-shops', label: 'مغازه‌ها' },
      { id: 'owner-cheques', label: 'چک‌ها و سررسید' },
      { id: 'shared-reports', label: 'گزارش روزانه و ماهانه' },
    ],
  },
  DRIVER: {
    sidebarItems: ['overview', 'distributions', 'route', 'delivery', 'shops', 'reports'],
    tabs: [
      { id: 'driver-route', label: 'مسیر و سفارش‌های امروز' },
      { id: 'driver-delivery', label: 'ثبت تحویل و امضا' },
      { id: 'shared-shops', label: 'مغازه‌ها' },
      { id: 'shared-reports', label: 'گزارش عملکرد من' },
    ],
  },
  SHOPKEEPER: {
    sidebarItems: ['overview', 'distributions', 'route', 'delivery', 'shops', 'cheques', 'reports'],
    tabs: [
      { id: 'shopkeeper-deliveries', label: 'بارهای در راه و تحویلی' },
      { id: 'shopkeeper-cheques', label: 'چک‌های من' },
      { id: 'shared-shops', label: 'پروفایل فروشگاه' },
      { id: 'shared-reports', label: 'گزارش خرید و اختلاف‌ها' },
    ],
  },
  INTERNAL_OPS: {
    sidebarItems: ['overview', 'distributions', 'shops', 'cheques', 'reports'],
    tabs: [
      { id: 'owner-distributions', label: 'نظارت توزیع‌ها' },
      { id: 'shared-shops', label: 'مغازه‌ها' },
      { id: 'shared-reports', label: 'گزارش جامع' },
    ],
  },
}

export function writeAuditLog(db, { actorUserId = null, actorRoleCode = null, actionCode, entityType, entityId, metadata = null, ipAddress = null }) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role_code, action_code, entity_type, entity_id, metadata_json, ip_address, occurred_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateId('aud'),
      actorUserId,
      actorRoleCode,
      actionCode,
      entityType,
      entityId,
      metadata ? JSON.stringify(metadata) : null,
      ipAddress ? String(ipAddress).slice(0, 64) : null,
      nowUtcIso()
    )
  } catch {
    /* keep main operation resilient if audit metadata serialization fails */
  }
}

export function loadUserContext(db, userId) {
  const userRow = db
    .prepare(
      `SELECT id, mobile, full_name, primary_role_code, mobile_verified, status, created_at_utc
       FROM users WHERE id = ?`
    )
    .get(userId)
  if (!userRow) return null

  const roleRows = db
    .prepare(
      `SELECT r.code FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`
    )
    .all(userId)
  const roles = roleRows.length ? roleRows.map((r) => r.code) : [userRow.primary_role_code]

  const permRows = db
    .prepare(
      `SELECT DISTINCT p.code FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       JOIN roles r ON r.id = rp.role_id
       JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`
    )
    .all(userId)
  const permissions = permRows.map((p) => p.code)

  const wholesalerProfile =
    userRow.primary_role_code === 'WHOLESALE_OWNER'
      ? db.prepare(`SELECT id, business_name, address FROM wholesaler_profiles WHERE owner_user_id = ?`).get(userId)
      : null

  const driverProfile =
    userRow.primary_role_code === 'DRIVER'
      ? db
          .prepare(
            `SELECT id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, kyc_status
             FROM driver_profiles WHERE user_id = ? OR mobile = ? LIMIT 1`
          )
          .get(userId, userRow.mobile)
      : null

  const menuConfig = ROLE_MENU_CONFIG[userRow.primary_role_code] || ROLE_MENU_CONFIG.SHOPKEEPER

  return {
    user: {
      id: userRow.id,
      fullName: userRow.full_name,
      businessName: wholesalerProfile
        ? wholesalerProfile.business_name
        : userRow.primary_role_code === 'SHOPKEEPER'
          ? userRow.full_name
          : '',
      mobile: userRow.mobile,
      accountType: userRow.primary_role_code,
      roleLabel: ROLE_LABELS[userRow.primary_role_code] || userRow.primary_role_code,
      status: userRow.status,
      mobileVerified: Boolean(userRow.mobile_verified),
    },
    roles,
    permissions,
    menuConfig,
    wholesalerProfile: wholesalerProfile || null,
    driverProfile: driverProfile || null,
  }
}

export function extractAuthToken(req) {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), method: 'bearer' }
  }
  const cookies = parseCookies(req.headers.cookie)
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], method: 'cookie' }
  }
  return null
}

function isSameOriginOrCustomHeader(req) {
  if (req.headers['x-requested-with'] === 'Barino-Web') return true
  const origin = req.headers.origin
  const host = req.headers['x-forwarded-host'] || req.headers.host
  if (!origin || !host) return false
  try {
    const parsed = new URL(origin)
    return parsed.host === host
  } catch {
    return false
  }
}

export function attachAuthIfPresent(db) {
  return (req, _res, next) => {
    req.auth = null
    const extracted = extractAuthToken(req)
    if (!extracted || !extracted.token) return next()

    const tokenHash = sha256Hex(extracted.token)
    const now = nowUtcIso()
    const sessionRow = db
      .prepare(
        `SELECT id, user_id, expires_at_utc, revoked_at_utc
         FROM user_sessions
         WHERE refresh_token_hash = ? AND revoked_at_utc IS NULL AND expires_at_utc > ?`
      )
      .get(tokenHash, now)
    if (!sessionRow) return next()

    const ctx = loadUserContext(db, sessionRow.user_id)
    if (!ctx || ctx.user.status !== 'ACTIVE') return next()

    req.auth = {
      sessionId: sessionRow.id,
      method: extracted.method,
      ...ctx,
    }
    return next()
  }
}

export function requireAuth(req, res, next) {
  if (!req.auth) {
    return res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'برای دسترسی به این بخش باید وارد حساب کاربری شوید.',
    })
  }
  const mutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE'
  if (mutating && req.auth.method === 'cookie' && !isSameOriginOrCustomHeader(req)) {
    return res.status(403).json({
      error: 'CSRF_CHECK_FAILED',
      message: 'درخواست نامعتبر است.',
    })
  }
  return next()
}

export function requireRoles(db, ...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'نشست کاربری معتبر نیست.',
      })
    }
    const hasRole = req.auth.roles.some((r) => allowedRoles.includes(r))
    if (!hasRole) {
      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'RBAC_ACCESS_DENIED',
        entityType: 'route',
        entityId: req.originalUrl,
        metadata: { requiredRoles: allowedRoles, method: req.method },
        ipAddress: req.ip,
      })
      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'شما مجوز دسترسی به این بخش یا عملیات را ندارید.',
      })
    }
    return next()
  }
}

export function requirePermission(db, permCode) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'نشست کاربری معتبر نیست.',
      })
    }
    if (!req.auth.permissions.includes(permCode)) {
      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'RBAC_PERMISSION_DENIED',
        entityType: 'permission',
        entityId: permCode,
        metadata: { path: req.originalUrl, method: req.method },
        ipAddress: req.ip,
      })
      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'نقش کاربری شما فاقد مجوز لازم برای انجام این عملیات است.',
      })
    }
    return next()
  }
}
