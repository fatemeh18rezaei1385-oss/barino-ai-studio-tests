import express from 'express'
import { ROLE_LABELS, requireAuth, requireRoles, writeAuditLog } from '../rbac.js'
import { generateId, hashPassword, isValidIranMobile, normalizeMobile, nowUtcIso } from '../security.js'

export function createUsersRouter({ db }) {
  const router = express.Router()

  router.use(requireAuth)

  // List users: strictly prohibited for DRIVER and SHOPKEEPER (403 Forbidden)
  router.get('/', requireRoles(db, 'WHOLESALE_OWNER', 'INTERNAL_OPS'), (req, res) => {
    const role = req.auth.user.accountType
    if (role === 'INTERNAL_OPS') {
      const rows = db
        .prepare(
          `SELECT id, mobile, full_name, primary_role_code, mobile_verified, status, created_at_utc
           FROM users ORDER BY created_at_utc DESC`
        )
        .all()
      return res.json({
        users: rows.map((u) => ({
          id: u.id,
          mobile: u.mobile,
          fullName: u.full_name,
          accountType: u.primary_role_code,
          roleLabel: ROLE_LABELS[u.primary_role_code] || u.primary_role_code,
          mobileVerified: Boolean(u.mobile_verified),
          status: u.status,
          createdAt: u.created_at_utc,
        })),
      })
    }

    const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : '__none__'
    const rows = db
      .prepare(
        `SELECT DISTINCT u.id, u.mobile, u.full_name, u.primary_role_code, u.mobile_verified, u.status, u.created_at_utc
         FROM users u
         LEFT JOIN driver_profiles dp ON dp.user_id = u.id
         LEFT JOIN shops s ON s.shopkeeper_user_id = u.id
         WHERE u.id = ? OR dp.wholesaler_id = ? OR s.wholesaler_id = ?
         ORDER BY u.created_at_utc DESC`
      )
      .all(req.auth.user.id, whId, whId)

    return res.json({
      users: rows.map((u) => ({
        id: u.id,
        mobile: u.mobile,
        fullName: u.full_name,
        accountType: u.primary_role_code,
        roleLabel: ROLE_LABELS[u.primary_role_code] || u.primary_role_code,
        mobileVerified: Boolean(u.mobile_verified),
        status: u.status,
        createdAt: u.created_at_utc,
      })),
    })
  })

  router.get('/:id', (req, res) => {
    const targetId = req.params.id
    const isSelf = req.auth.user.id === targetId
    const isAdmin = req.auth.roles.includes('INTERNAL_OPS')
    const isOwner = req.auth.roles.includes('WHOLESALE_OWNER')

    if (!isSelf && !isAdmin && !isOwner) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز مشاهده این کاربر را ندارید.' })
    }

    const u = db
      .prepare(
        `SELECT id, mobile, full_name, primary_role_code, mobile_verified, status, created_at_utc
         FROM users WHERE id = ?`
      )
      .get(targetId)
    if (!u) return res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' })

    if (!isSelf && !isAdmin && isOwner) {
      const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : '__none__'
      const linked = db
        .prepare(
          `SELECT 1 AS ok FROM driver_profiles WHERE user_id = ? AND wholesaler_id = ?
           UNION
           SELECT 1 AS ok FROM shops WHERE shopkeeper_user_id = ? AND wholesaler_id = ?`
        )
        .get(targetId, whId, targetId, whId)
      if (!linked) {
        return res.status(403).json({ error: 'FORBIDDEN', message: 'این کاربر در دفتر شما نیست.' })
      }
    }

    return res.json({
      user: {
        id: u.id,
        mobile: u.mobile,
        fullName: u.full_name,
        accountType: u.primary_role_code,
        roleLabel: ROLE_LABELS[u.primary_role_code] || u.primary_role_code,
        mobileVerified: Boolean(u.mobile_verified),
        status: u.status,
        createdAt: u.created_at_utc,
      },
    })
  })

  // Create managed driver or shopkeeper user
  router.post('/', requireRoles(db, 'WHOLESALE_OWNER', 'INTERNAL_OPS'), (req, res) => {
    const body = req.body || {}
    const roleCode = String(body.accountType || 'DRIVER').trim()
    const allowedToCreate = req.auth.roles.includes('INTERNAL_OPS')
      ? ['WHOLESALE_OWNER', 'DRIVER', 'SHOPKEEPER']
      : ['DRIVER', 'SHOPKEEPER']

    if (!allowedToCreate.includes(roleCode)) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'امکان ایجاد کاربر با این نقش برای شما مجاز نیست.' })
    }

    const fullName = String(body.fullName || '').trim()
    const mobile = normalizeMobile(body.mobile || '')
    const password = String(body.password || '')

    if (fullName.length < 3) {
      return res.status(400).json({ error: 'INVALID_NAME', message: 'نام معتبر حداقل ۳ کاراکتر الزامی است.' })
    }
    if (!isValidIranMobile(mobile)) {
      return res.status(400).json({ error: 'INVALID_MOBILE', message: 'شماره موبایل معتبر نیست.' })
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'INVALID_PASSWORD', message: 'رمز عبور حداقل ۸ کاراکتر الزامی است.' })
    }

    if (db.prepare(`SELECT id FROM users WHERE mobile = ?`).get(mobile)) {
      return res.status(409).json({ error: 'MOBILE_EXISTS', message: 'کاربری با این شماره موبایل قبلاً ثبت شده است.' })
    }

    const userId = generateId('usr')
    const now = nowUtcIso()

    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        `INSERT INTO users (id, mobile, full_name, password_hash, primary_role_code, mobile_verified, status, created_at_utc, updated_at_utc)
         VALUES (?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)`
      ).run(userId, mobile, fullName, hashPassword(password), roleCode, now, now)

      const roleRow = db.prepare(`SELECT id FROM roles WHERE code = ?`).get(roleCode)
      if (roleRow) {
        db.prepare(`INSERT INTO user_roles (user_id, role_id, assigned_at_utc) VALUES (?, ?, ?)`).run(
          userId,
          roleRow.id,
          now
        )
      }

      const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : null
      if (roleCode === 'DRIVER') {
        db.prepare(
          `INSERT INTO driver_profiles (id, user_id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, capacity_label, kyc_status, availability_status, created_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'AVAILABLE', ?)`
        ).run(
          generateId('drv'),
          userId,
          whId,
          fullName,
          mobile,
          String(body.vehicle || 'خودروی باری').trim(),
          String(body.plate || 'ثبت‌نشده').trim(),
          String(body.capacityLabel || 'استاندارد').trim(),
          now
        )
      } else if (roleCode === 'SHOPKEEPER' && whId) {
        db.prepare(
          `INSERT INTO shops (id, wholesaler_id, shopkeeper_user_id, shop_name, owner_name, mobile, address, created_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          generateId('shop'),
          whId,
          userId,
          String(body.shopName || fullName).trim(),
          fullName,
          mobile,
          String(body.address || 'نشانی ثبت‌شده در سامانه').trim(),
          now
        )
      }

      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'USER_CREATED',
        entityType: 'users',
        entityId: userId,
        metadata: { roleCode },
        ipAddress: req.ip,
      })

      db.exec('COMMIT')
    } catch {
      db.exec('ROLLBACK')
      return res.status(500).json({ error: 'USER_CREATE_FAILED', message: 'خطا در ثبت کاربر جدید.' })
    }

    return res.status(201).json({
      user: {
        id: userId,
        fullName,
        mobile,
        accountType: roleCode,
        roleLabel: ROLE_LABELS[roleCode] || roleCode,
        status: 'ACTIVE',
      },
    })
  })

  router.patch('/:id', (req, res) => {
    const targetId = req.params.id
    const isSelf = req.auth.user.id === targetId
    const isAdmin = req.auth.roles.includes('INTERNAL_OPS')
    const isOwner = req.auth.roles.includes('WHOLESALE_OWNER')

    if (!isSelf && !isAdmin && !isOwner) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز ویرایش این کاربر را ندارید.' })
    }

    if (!isSelf && !isAdmin && isOwner) {
      const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : '__none__'
      const linked = db
        .prepare(
          `SELECT 1 AS ok FROM driver_profiles WHERE user_id = ? AND wholesaler_id = ?
           UNION
           SELECT 1 AS ok FROM shops WHERE shopkeeper_user_id = ? AND wholesaler_id = ?`
        )
        .get(targetId, whId, targetId, whId)
      if (!linked) {
        return res.status(403).json({ error: 'FORBIDDEN', message: 'این کاربر متعلق به کسب‌وکار شما نیست.' })
      }
    }

    const existing = db.prepare(`SELECT id, full_name, status FROM users WHERE id = ?`).get(targetId)
    if (!existing) return res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' })

    const body = req.body || {}
    const nextName = body.fullName ? String(body.fullName).trim() : existing.full_name
    const nextStatus =
      isAdmin && body.status && ['ACTIVE', 'SUSPENDED'].includes(body.status) ? body.status : existing.status

    db.prepare(`UPDATE users SET full_name = ?, status = ?, updated_at_utc = ? WHERE id = ?`).run(
      nextName,
      nextStatus,
      nowUtcIso(),
      targetId
    )

    writeAuditLog(db, {
      actorUserId: req.auth.user.id,
      actorRoleCode: req.auth.user.accountType,
      actionCode: 'USER_UPDATED',
      entityType: 'users',
      entityId: targetId,
      ipAddress: req.ip,
    })

    return res.json({ ok: true, id: targetId, fullName: nextName, status: nextStatus })
  })

  router.delete('/:id', requireRoles(db, 'WHOLESALE_OWNER', 'INTERNAL_OPS'), (req, res) => {
    const targetId = req.params.id
    if (targetId === req.auth.user.id) {
      return res.status(400).json({ error: 'CANNOT_DELETE_SELF', message: 'امکان غیرفعال‌کردن حساب خودتان وجود ندارد.' })
    }

    const existing = db.prepare(`SELECT id, primary_role_code FROM users WHERE id = ?`).get(targetId)
    if (!existing) return res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' })

    if (!req.auth.roles.includes('INTERNAL_OPS')) {
      const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : '__none__'
      const linked = db
        .prepare(
          `SELECT 1 AS ok FROM driver_profiles WHERE user_id = ? AND wholesaler_id = ?
           UNION
           SELECT 1 AS ok FROM shops WHERE shopkeeper_user_id = ? AND wholesaler_id = ?`
        )
        .get(targetId, whId, targetId, whId)
      if (!linked) {
        return res.status(403).json({ error: 'FORBIDDEN', message: 'این کاربر متعلق به کسب‌وکار شما نیست.' })
      }
    }

    const now = nowUtcIso()
    db.prepare(`UPDATE users SET status = 'SUSPENDED', updated_at_utc = ? WHERE id = ?`).run(now, targetId)
    db.prepare(`UPDATE user_sessions SET revoked_at_utc = ? WHERE user_id = ? AND revoked_at_utc IS NULL`).run(
      now,
      targetId
    )

    writeAuditLog(db, {
      actorUserId: req.auth.user.id,
      actorRoleCode: req.auth.user.accountType,
      actionCode: 'USER_SUSPENDED',
      entityType: 'users',
      entityId: targetId,
      ipAddress: req.ip,
    })

    return res.json({ ok: true, id: targetId, status: 'SUSPENDED' })
  })

  return router
}
