import express from 'express'
import { seedDefaultProductsForWholesaler } from '../db.js'
import {
  loadUserContext,
  requireAuth,
  SESSION_COOKIE_NAME,
  writeAuditLog,
} from '../rbac.js'
import {
  buildSessionCookie,
  clearSessionCookieHeader,
  generateId,
  generateSessionToken,
  hashPassword,
  isValidIranMobile,
  normalizeMobile,
  normalizeSearch,
  nowUtcIso,
  sha256Hex,
  toEnDigits,
  toFaDigits,
  verifyPassword,
} from '../security.js'
import { syncDriversFromUsers } from '../serializers.js'

function linkShopkeeperShops(db, user, mobile) {
  const normMob = normalizeMobile(mobile || user.mobile)
  db.prepare(`UPDATE shops SET shopkeeper_user_id = ? WHERE mobile = ? AND shopkeeper_user_id IS NULL`).run(
    user.id,
    normMob
  )
  const targetName = normalizeSearch(user.full_name)
  if (!targetName) return
  const unlinked = db
    .prepare(
      `SELECT id, shop_name FROM shops
       WHERE shopkeeper_user_id IS NULL AND (mobile = '09120000000' OR mobile = '')`
    )
    .all()
  const upd = db.prepare(`UPDATE shops SET shopkeeper_user_id = ?, mobile = ? WHERE id = ?`)
  for (const s of unlinked) {
    if (normalizeSearch(s.shop_name) === targetName) {
      upd.run(user.id, normMob, s.id)
    }
  }
}

const MAX_LOGIN_ATTEMPTS = 5
const LOCK_MINUTES = 15
const MAX_OTP_ATTEMPTS = 5
const OTP_TTL_MINUTES = 5

function resolveOtpPlaintext() {
  if (process.env.BARINO_DEMO_OTP_MODE === 'random') {
    return String(Math.floor(100000 + Math.random() * 900000))
  }
  return '123456'
}

export function createAuthRouter({ db }) {
  const router = express.Router()

  router.post('/register', (req, res) => {
    const body = req.body || {}
    const roleCode = String(body.accountType || '').trim()
    if (!['WHOLESALE_OWNER', 'DRIVER', 'SHOPKEEPER'].includes(roleCode)) {
      return res.status(403).json({
        error: 'INVALID_ROLE',
        message: 'نقش انتخاب‌شده مجاز نیست.',
      })
    }

    const fullName = String(body.fullName || '').trim().replace(/\s+/g, ' ')
    const mobile = normalizeMobile(body.mobile || '')
    const password = String(body.password || '')

    if (fullName.length < 3 || fullName.length > 80) {
      return res.status(400).json({ error: 'INVALID_NAME', message: 'نام باید بین ۳ تا ۸۰ کاراکتر باشد.' })
    }
    if (!isValidIranMobile(mobile)) {
      return res.status(400).json({ error: 'INVALID_MOBILE', message: 'شماره موبایل معتبر نیست.' })
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'WEAK_PASSWORD', message: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' })
    }

    const existing = db.prepare(`SELECT id, status FROM users WHERE mobile = ?`).get(mobile)
    if (existing) {
      if (existing.status === 'PENDING_VERIFICATION') {
        return res.status(409).json({
          error: 'PENDING_VERIFICATION',
          pendingVerification: true,
          mobile,
          message: 'این شماره قبلاً ثبت‌نام کرده و در انتظار تأیید کد است.',
        })
      }
      return res.status(409).json({
        error: 'MOBILE_EXISTS',
        message: 'این شماره موبایل قبلاً ثبت‌نام کرده است.',
      })
    }

    const userId = generateId('usr')
    const now = nowUtcIso()
    const otpPlain = resolveOtpPlaintext()
    const otpExpires = new Date(Date.now() + OTP_TTL_MINUTES * 60000).toISOString()

    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        `INSERT INTO users (id, mobile, full_name, password_hash, primary_role_code, mobile_verified, status, created_at_utc, updated_at_utc)
         VALUES (?, ?, ?, ?, ?, 0, 'PENDING_VERIFICATION', ?, ?)`
      ).run(userId, mobile, fullName, hashPassword(password), roleCode, now, now)

      db.prepare(
        `INSERT INTO otp_challenges (id, user_id, delivery_list_id, target_mobile, purpose, code_hash, attempts, max_attempts, expires_at_utc)
         VALUES (?, ?, NULL, ?, 'SIGNUP', ?, 0, ?, ?)`
      ).run(generateId('otp'), userId, mobile, sha256Hex(otpPlain), MAX_OTP_ATTEMPTS, otpExpires)

      writeAuditLog(db, {
        actorUserId: userId,
        actorRoleCode: roleCode,
        actionCode: 'AUTH_REGISTER_PENDING',
        entityType: 'users',
        entityId: userId,
        ipAddress: req.ip,
      })

      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      return res.status(500).json({ error: 'REGISTER_FAILED', message: 'خطا در ایجاد حساب کاربری.' })
    }

    return res.status(201).json({
      mobile,
      accountType: roleCode,
      status: 'PENDING_VERIFICATION',
      message: 'کد تأیید ارسال شد.',
    })
  })

  router.post('/resend-otp', (req, res) => {
    const mobile = normalizeMobile((req.body || {}).mobile || '')
    if (!isValidIranMobile(mobile)) {
      return res.status(400).json({ error: 'INVALID_MOBILE', message: 'شماره موبایل معتبر نیست.' })
    }
    const user = db.prepare(`SELECT id, status FROM users WHERE mobile = ?`).get(mobile)
    if (!user || user.status !== 'PENDING_VERIFICATION') {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'حساب در انتظار تأیید با این شماره یافت نشد.' })
    }

    const otpPlain = resolveOtpPlaintext()
    const otpExpires = new Date(Date.now() + OTP_TTL_MINUTES * 60000).toISOString()
    db.prepare(
      `INSERT INTO otp_challenges (id, user_id, delivery_list_id, target_mobile, purpose, code_hash, attempts, max_attempts, expires_at_utc)
       VALUES (?, ?, NULL, ?, 'SIGNUP', ?, 0, ?, ?)`
    ).run(generateId('otp'), user.id, mobile, sha256Hex(otpPlain), MAX_OTP_ATTEMPTS, otpExpires)

    return res.json({ message: 'کد جدید ارسال شد.' })
  })

  router.post('/verify-otp', (req, res) => {
    const body = req.body || {}
    const mobile = normalizeMobile(body.mobile || '')
    const code = toEnDigits(body.code || '').replace(/\D/g, '')
    const remember = Boolean(body.remember)

    if (!isValidIranMobile(mobile) || code.length !== 6) {
      return res.status(400).json({ error: 'INVALID_INPUT', message: 'شماره موبایل یا کد ۶ رقمی معتبر نیست.' })
    }

    const user = db
      .prepare(`SELECT id, full_name, mobile, primary_role_code, status FROM users WHERE mobile = ?`)
      .get(mobile)

    if (!user || user.status !== 'PENDING_VERIFICATION') {
      return res.status(404).json({ error: 'NO_PENDING_ACCOUNT', message: 'حساب در انتظار تأیید پیدا نشد.' })
    }

    const challenge = db
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE target_mobile = ? AND purpose = 'SIGNUP' AND verified_at_utc IS NULL
         ORDER BY rowid DESC LIMIT 1`
      )
      .get(mobile)

    if (!challenge) {
      return res.status(400).json({ error: 'OTP_NOT_FOUND', message: 'کد تأیید یافت نشد؛ لطفاً کد جدید دریافت کنید.' })
    }

    if (challenge.attempts >= challenge.max_attempts) {
      return res.status(429).json({
        error: 'OTP_EXHAUSTED',
        attemptsLeft: 0,
        message: 'تعداد تلاش‌ها تمام شد. برای دریافت کد جدید، «ارسال مجدد» را بزنید.',
      })
    }

    const now = nowUtcIso()
    if (challenge.expires_at_utc < now) {
      return res.status(400).json({ error: 'OTP_EXPIRED', message: 'اعتبار کد تأیید تمام شده است.' })
    }

    if (sha256Hex(code) !== challenge.code_hash) {
      const nextAttempts = challenge.attempts + 1
      db.prepare(`UPDATE otp_challenges SET attempts = ? WHERE id = ?`).run(nextAttempts, challenge.id)
      const left = Math.max(0, challenge.max_attempts - nextAttempts)
      return res.status(400).json({
        error: 'INVALID_OTP',
        attemptsLeft: left,
        message:
          left <= 0
            ? 'تعداد تلاش‌ها تمام شد. برای دریافت کد جدید، «ارسال مجدد» را بزنید.'
            : `کد تأیید درست نیست. ${toFaDigits(left)} تلاش دیگر باقی مانده است.`,
      })
    }

    const token = generateSessionToken()
    const tokenHash = sha256Hex(token)
    const maxAgeSec = remember ? 30 * 24 * 3600 : 12 * 3600
    const expiresAt = new Date(Date.now() + maxAgeSec * 1000).toISOString()

    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`UPDATE otp_challenges SET verified_at_utc = ? WHERE id = ?`).run(now, challenge.id)
      db.prepare(`UPDATE users SET status = 'ACTIVE', mobile_verified = 1, updated_at_utc = ? WHERE id = ?`).run(
        now,
        user.id
      )

      const roleRow = db.prepare(`SELECT id FROM roles WHERE code = ?`).get(user.primary_role_code)
      if (roleRow) {
        db.prepare(`INSERT OR IGNORE INTO user_roles (user_id, role_id, assigned_at_utc) VALUES (?, ?, ?)`).run(
          user.id,
          roleRow.id,
          now
        )
      }

      if (user.primary_role_code === 'WHOLESALE_OWNER') {
        const whId = generateId('wh')
        db.prepare(
          `INSERT INTO wholesaler_profiles (id, owner_user_id, business_name, address, created_at_utc)
           VALUES (?, ?, ?, ?, ?)`
        ).run(whId, user.id, user.full_name, 'نشانی ثبت‌شده در بارینو', now)
        seedDefaultProductsForWholesaler(db, whId)
      } else if (user.primary_role_code === 'DRIVER') {
        const existingDrv = db.prepare(`SELECT id FROM driver_profiles WHERE mobile = ? LIMIT 1`).get(mobile)
        if (existingDrv) {
          db.prepare(`UPDATE driver_profiles SET user_id = ?, display_name = ? WHERE id = ?`).run(
            user.id,
            user.full_name,
            existingDrv.id
          )
        } else {
          db.prepare(
            `INSERT INTO driver_profiles (id, user_id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, capacity_label, kyc_status, availability_status, created_at_utc)
             VALUES (?, ?, NULL, ?, ?, 'خودروی ثبت‌نامی', 'در انتظار ثبت', 'استاندارد', 'PENDING', 'AVAILABLE', ?)`
          ).run(generateId('drv'), user.id, user.full_name, mobile, now)
        }
      } else if (user.primary_role_code === 'SHOPKEEPER') {
        linkShopkeeperShops(db, user, mobile)
      }

      db.prepare(
        `INSERT INTO user_sessions (id, user_id, refresh_token_hash, remember_me, user_agent, ip_address, expires_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId('ses'),
        user.id,
        tokenHash,
        remember ? 1 : 0,
        String(req.headers['user-agent'] || '').slice(0, 200),
        req.ip || null,
        expiresAt
      )

      writeAuditLog(db, {
        actorUserId: user.id,
        actorRoleCode: user.primary_role_code,
        actionCode: 'USER_REGISTERED_AND_VERIFIED',
        entityType: 'users',
        entityId: user.id,
        ipAddress: req.ip,
      })

      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      return res.status(500).json({ error: 'VERIFY_FAILED', message: 'خطا در فعال‌سازی حساب کاربری.' })
    }

    const ctx = loadUserContext(db, user.id)
    res.setHeader('Set-Cookie', buildSessionCookie(SESSION_COOKIE_NAME, token, req, maxAgeSec))
    return res.json({
      ...ctx,
      token,
      signedInAt: now,
      remember,
    })
  })

  router.post('/login', (req, res) => {
    const body = req.body || {}
    const mobile = normalizeMobile(body.mobile || '')
    const password = String(body.password || '')
    const remember = Boolean(body.remember)

    if (!isValidIranMobile(mobile) || !password) {
      return res.status(400).json({ error: 'INVALID_CREDENTIALS', message: 'شماره موبایل یا رمز عبور را وارد کنید.' })
    }

    const user = db.prepare(`SELECT * FROM users WHERE mobile = ?`).get(mobile)
    if (!user) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'شماره موبایل یا رمز عبور درست نیست.' })
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()

    if (user.locked_until_utc && user.locked_until_utc > nowIso) {
      const minutes = Math.max(1, Math.ceil((Date.parse(user.locked_until_utc) - nowMs) / 60000))
      return res.status(423).json({
        error: 'ACCOUNT_LOCKED',
        minutesLeft: minutes,
        message: `به دلیل تلاش‌های ناموفق، ورود تا حدود ${toFaDigits(minutes)} دقیقه دیگر ممکن نیست.`,
      })
    }

    if (user.status === 'PENDING_VERIFICATION') {
      return res.status(403).json({
        error: 'PENDING_VERIFICATION',
        pendingVerification: true,
        mobile,
        message: 'شماره موبایل تأیید نشده است. برای فعال‌سازی حساب، کد تأیید پیامک‌شده را وارد کنید.',
      })
    }

    if (user.status === 'SUSPENDED') {
      return res.status(403).json({
        error: 'ACCOUNT_SUSPENDED',
        message: 'این حساب توسط پشتیبانی معلق شده است.',
      })
    }

    if (!verifyPassword(password, user.password_hash)) {
      const nextFails = (user.failed_login_attempts || 0) + 1
      if (nextFails >= MAX_LOGIN_ATTEMPTS) {
        const lockedUntil = new Date(nowMs + LOCK_MINUTES * 60000).toISOString()
        db.prepare(
          `UPDATE users SET failed_login_attempts = 0, locked_until_utc = ?, updated_at_utc = ? WHERE id = ?`
        ).run(lockedUntil, nowIso, user.id)
        writeAuditLog(db, {
          actorUserId: user.id,
          actorRoleCode: user.primary_role_code,
          actionCode: 'AUTH_LOGIN_LOCKED',
          entityType: 'users',
          entityId: user.id,
          ipAddress: req.ip,
        })
        return res.status(423).json({
          error: 'ACCOUNT_LOCKED',
          minutesLeft: LOCK_MINUTES,
          message: `چند تلاش ناموفق پشت سر هم انجام شد. لطفاً ${toFaDigits(LOCK_MINUTES)} دقیقه بعد دوباره تلاش کنید.`,
        })
      }

      db.prepare(`UPDATE users SET failed_login_attempts = ?, updated_at_utc = ? WHERE id = ?`).run(
        nextFails,
        nowIso,
        user.id
      )
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'شماره موبایل یا رمز عبور درست نیست.',
      })
    }

    const token = generateSessionToken()
    const tokenHash = sha256Hex(token)
    const maxAgeSec = remember ? 30 * 24 * 3600 : 12 * 3600
    const expiresAt = new Date(nowMs + maxAgeSec * 1000).toISOString()

    db.prepare(`UPDATE users SET failed_login_attempts = 0, locked_until_utc = NULL, updated_at_utc = ? WHERE id = ?`).run(
      nowIso,
      user.id
    )
    if (user.primary_role_code === 'DRIVER') {
      syncDriversFromUsers(db)
    } else if (user.primary_role_code === 'SHOPKEEPER') {
      linkShopkeeperShops(db, user, mobile)
    }
    db.prepare(
      `INSERT INTO user_sessions (id, user_id, refresh_token_hash, remember_me, user_agent, ip_address, expires_at_utc)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      generateId('ses'),
      user.id,
      tokenHash,
      remember ? 1 : 0,
      String(req.headers['user-agent'] || '').slice(0, 200),
      req.ip || null,
      expiresAt
    )

    writeAuditLog(db, {
      actorUserId: user.id,
      actorRoleCode: user.primary_role_code,
      actionCode: 'AUTH_LOGIN_SUCCESS',
      entityType: 'users',
      entityId: user.id,
      ipAddress: req.ip,
    })

    const ctx = loadUserContext(db, user.id)
    res.setHeader('Set-Cookie', buildSessionCookie(SESSION_COOKIE_NAME, token, req, maxAgeSec))
    return res.json({
      ...ctx,
      token,
      signedInAt: nowIso,
      remember,
    })
  })

  router.post('/logout', (req, res) => {
    if (req.auth && req.auth.sessionId) {
      db.prepare(`UPDATE user_sessions SET revoked_at_utc = ? WHERE id = ?`).run(nowUtcIso(), req.auth.sessionId)
      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'AUTH_LOGOUT',
        entityType: 'user_sessions',
        entityId: req.auth.sessionId,
        ipAddress: req.ip,
      })
    }
    res.setHeader('Set-Cookie', clearSessionCookieHeader(SESSION_COOKIE_NAME, req))
    return res.json({ ok: true })
  })

  router.get('/me', requireAuth, (req, res) => {
    return res.json({
      user: req.auth.user,
      roles: req.auth.roles,
      permissions: req.auth.permissions,
      menuConfig: req.auth.menuConfig,
    })
  })

  return router
}
