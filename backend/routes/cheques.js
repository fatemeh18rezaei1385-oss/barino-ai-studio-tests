import express from 'express'
import { requireAuth, requirePermission, requireRoles, writeAuditLog } from '../rbac.js'
import { generateId, nowUtcIso, tehranDateParts, toEnDigits, toFaDigits, toIntIRR } from '../security.js'
import { getChequeIfAllowed, getVisibleCheques } from '../serializers.js'

function formatIRRText(amount) {
  return `${toFaDigits(String(Math.round(Number(amount) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'))} ریال`
}

export function createChequesRouter({ db }) {
  const router = express.Router()
  router.use(requireAuth)

  // Strictly forbid DRIVER from all cheque routes (403 Forbidden)
  router.use(requireRoles(db, 'WHOLESALE_OWNER', 'SHOPKEEPER', 'INTERNAL_OPS'))

  router.get('/', requirePermission(db, 'cheque:read'), (req, res) => {
    return res.json({ cheques: getVisibleCheques(db, req.auth) })
  })

  router.get('/:id', requirePermission(db, 'cheque:read'), (req, res) => {
    const found = getChequeIfAllowed(db, req.auth, req.params.id)
    if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'چک یافت نشد.' })
    if (!found.allowed) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز مشاهده این چک را ندارید.' })
    }
    return res.json({ cheque: found.item })
  })

  router.post(
    '/',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'cheque:create'),
    (req, res) => {
      const wh = req.auth.wholesalerProfile
      if (!wh) return res.status(400).json({ error: 'NO_WHOLESALER_PROFILE', message: 'پروفایل عمده‌فروشی یافت نشد.' })

      const body = req.body || {}
      const shopId = String(body.shopId || '').trim()
      const bank = String(body.bank || '').trim() || 'بانک ملت'
      const amount = toIntIRR(body.amount)
      const serial = toEnDigits(body.serial || '').replace(/[^\dA-Za-z-]/g, '').trim()
      const dueDateJalali = String(body.dueDate || '').trim() || '۱۴۰۵/۰۹/۱۸'

      if (!serial || amount <= 0) {
        return res.status(400).json({
          error: 'INVALID_CHEQUE_INPUT',
          message: 'سریال چک و مبلغ معتبر به ریال را وارد کنید.',
        })
      }

      let shop = null
      if (shopId.startsWith('user_shop_')) {
        const targetUserId = shopId.slice('user_shop_'.length)
        const shopUser = db
          .prepare(`SELECT id, full_name, mobile FROM users WHERE id = ? AND primary_role_code = 'SHOPKEEPER' AND status = 'ACTIVE'`)
          .get(targetUserId)
        if (shopUser) {
          shop = db
            .prepare(`SELECT * FROM shops WHERE wholesaler_id = ? AND (shopkeeper_user_id = ? OR mobile = ?) LIMIT 1`)
            .get(wh.id, shopUser.id, shopUser.mobile)
          if (!shop) {
            const newShopId = generateId('shop')
            const ts = nowUtcIso()
            db.prepare(
              `INSERT INTO shops (id, wholesaler_id, shopkeeper_user_id, shop_name, owner_name, mobile, address, created_at_utc)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(newShopId, wh.id, shopUser.id, shopUser.full_name, shopUser.full_name, shopUser.mobile, 'ثبت‌شده در سامانه بارینو', ts)
            shop = db.prepare(`SELECT * FROM shops WHERE id = ?`).get(newShopId)
          }
        }
      } else {
        shop = shopId
          ? db.prepare(`SELECT * FROM shops WHERE id = ? AND wholesaler_id = ?`).get(shopId, wh.id)
          : db.prepare(`SELECT * FROM shops WHERE wholesaler_id = ? ORDER BY rowid ASC LIMIT 1`).get(wh.id)
      }
      if (!shop) {
        return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'مغازه انتخاب‌شده در دفتر شما یافت نشد.' })
      }

      const now = nowUtcIso()
      const { jalaliDate, jalaliLabel } = tehranDateParts()
      const dueUtc = new Date(Date.now() + 4 * 86400 * 1000).toISOString()
      const chqId = generateId('chq')

      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `INSERT INTO cheques (id, wholesaler_id, shop_id, delivery_list_id, serial_number, bank_name, amount_irr, issue_date_jalali, due_date_utc, due_date_jalali, days_until_due, status, bounced_reason, shopkeeper_confirmed, created_at_utc)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 4, 'REGISTERED', '', 0, ?)`
        ).run(chqId, wh.id, shop.id, serial, bank, amount, jalaliDate, dueUtc, dueDateJalali, now)

        db.prepare(
          `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, occurred_at_utc)
           VALUES (?, ?, ?, NULL, 'REGISTERED', ?, ?, 'MANUAL', ?)`
        ).run(generateId('cev'), chqId, req.auth.user.id, `ثبت چک جدید (${formatIRRText(amount)})`, jalaliLabel, now)

        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'CHEQUE_CREATED',
          entityType: 'cheques',
          entityId: chqId,
          metadata: { serial, amount, shopId: shop.id },
          ipAddress: req.ip,
        })

        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'CHEQUE_CREATE_FAILED', message: 'خطا در ثبت چک جدید.' })
      }

      return res.status(201).json({ cheque: getChequeIfAllowed(db, req.auth, chqId).item })
    }
  )

  router.patch('/:id', (req, res) => {
    const found = getChequeIfAllowed(db, req.auth, req.params.id)
    if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'چک یافت نشد.' })
    if (!found.allowed) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز تغییر این چک را ندارید.' })
    }

    const role = req.auth.user.accountType
    const body = req.body || {}
    const now = nowUtcIso()
    const { jalaliLabel } = tehranDateParts()

    if (role === 'SHOPKEEPER') {
      if (body.action !== 'CONFIRM_HANDOVER') {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: 'مغازه‌دار تنها مجاز به تأیید تحویل چک خود است.',
        })
      }
      if (found.rawRow.shopkeeper_confirmed) {
        return res.json({ cheque: found.item })
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`UPDATE cheques SET shopkeeper_confirmed = 1 WHERE id = ?`).run(req.params.id)
        db.prepare(
          `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, occurred_at_utc)
           VALUES (?, ?, ?, ?, ?, 'تأیید تحویل چک توسط مغازه‌دار', ?, 'MANUAL', ?)`
        ).run(generateId('cev'), req.params.id, req.auth.user.id, found.rawRow.status, found.rawRow.status, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: role,
          actionCode: 'CHEQUE_HANDOVER_CONFIRMED',
          entityType: 'cheques',
          entityId: req.params.id,
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'UPDATE_FAILED', message: 'خطا در تأیید تحویل چک.' })
      }
      return res.json({ cheque: getChequeIfAllowed(db, req.auth, req.params.id).item })
    }

    if (role !== 'WHOLESALE_OWNER') {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'تغییر وضعیت چک تنها توسط عمده‌فروش مجاز است.' })
    }

    if (!req.auth.permissions.includes('cheque:status_update')) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'فاقد مجوز تغییر وضعیت چک.' })
    }

    const nextStatus = String(body.status || '').trim().toUpperCase()
    if (!['IN_COLLECTION', 'CLEARED', 'BOUNCED', 'REPRESENTED', 'RETURNED', 'CANCELLED'].includes(nextStatus)) {
      return res.status(400).json({ error: 'INVALID_STATUS', message: 'وضعیت چک معتبر نیست.' })
    }
    if (found.rawRow.status === 'CLEARED') {
      return res.status(409).json({ error: 'ALREADY_CLEARED', message: 'چک پاس‌شده قابل تغییر نیست.' })
    }

    const bouncedReason = nextStatus === 'BOUNCED' ? String(body.bouncedReason || '').trim() : ''
    if (nextStatus === 'BOUNCED' && !bouncedReason) {
      return res.status(400).json({ error: 'BOUNCE_REASON_REQUIRED', message: 'علت برگشت چک الزامی است.' })
    }

    const labels = {
      IN_COLLECTION: 'ارسال به بانک (در جریان وصول)',
      CLEARED: 'ثبت پاس‌شدن چک (CLEARED)',
      BOUNCED: `ثبت برگشت‌خوردن چک (BOUNCED): ${bouncedReason}`,
      REPRESENTED: 'ارائه مجدد چک به بانک',
      RETURNED: 'عودت چک',
      CANCELLED: 'لغو ثبت چک',
    }

    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`UPDATE cheques SET status = ?, bounced_reason = ? WHERE id = ?`).run(
        nextStatus,
        bouncedReason,
        req.params.id
      )
      db.prepare(
        `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, reason, occurred_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?)`
      ).run(
        generateId('cev'),
        req.params.id,
        req.auth.user.id,
        found.rawRow.status,
        nextStatus,
        labels[nextStatus] || nextStatus,
        jalaliLabel,
        bouncedReason || null,
        now
      )
      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: role,
        actionCode: `CHEQUE_${nextStatus}`,
        entityType: 'cheques',
        entityId: req.params.id,
        metadata: { from: found.rawRow.status, to: nextStatus, bouncedReason },
        ipAddress: req.ip,
      })
      db.exec('COMMIT')
    } catch {
      db.exec('ROLLBACK')
      return res.status(500).json({ error: 'CHEQUE_UPDATE_FAILED', message: 'خطا در به‌روزرسانی وضعیت چک.' })
    }

    return res.json({ cheque: getChequeIfAllowed(db, req.auth, req.params.id).item })
  })

  router.delete(
    '/:id',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'cheque:status_update'),
    (req, res) => {
      const found = getChequeIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'چک یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'مجوز لغو این چک را ندارید.' })
      if (found.rawRow.status === 'CLEARED') {
        return res.status(409).json({ error: 'ALREADY_CLEARED', message: 'چک پاس‌شده قابل لغو نیست.' })
      }

      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`UPDATE cheques SET status = 'CANCELLED' WHERE id = ?`).run(req.params.id)
        db.prepare(
          `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, occurred_at_utc)
           VALUES (?, ?, ?, ?, 'CANCELLED', 'لغو ثبت چک توسط عمده‌فروش', ?, 'MANUAL', ?)`
        ).run(generateId('cev'), req.params.id, req.auth.user.id, found.rawRow.status, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'CHEQUE_CANCELLED',
          entityType: 'cheques',
          entityId: req.params.id,
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'CHEQUE_DELETE_FAILED', message: 'خطا در لغو چک.' })
      }
      return res.json({ ok: true, cheque: getChequeIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  router.post(
    '/:id/reminders',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'cheque:reminder_send'),
    (req, res) => {
      const found = getChequeIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'چک یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'مجوز ارسال یادآور برای این چک را ندارید.' })

      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      const preview = `${jalaliLabel} · یادآوری پرداخت سررسید ${found.rawRow.due_date_jalali} به ${found.rawRow.shop_name}`

      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `INSERT INTO cheque_reminders (id, cheque_id, sent_by_user_id, channel, message_preview, delivery_state, sent_at_utc)
           VALUES (?, ?, ?, 'SMS', ?, 'SENT', ?)`
        ).run(generateId('crem'), req.params.id, req.auth.user.id, preview, now)

        db.prepare(
          `INSERT INTO cheque_events (id, cheque_id, actor_user_id, from_status, to_status, label_fa, at_jalali, source, occurred_at_utc)
           VALUES (?, ?, ?, ?, ?, 'ارسال یادآوری پرداخت چک به مغازه‌دار', ?, 'MANUAL', ?)`
        ).run(generateId('cev'), req.params.id, req.auth.user.id, found.rawRow.status, found.rawRow.status, jalaliLabel, now)

        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'CHEQUE_REMINDER_SENT',
          entityType: 'cheques',
          entityId: req.params.id,
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'REMINDER_FAILED', message: 'خطا در ارسال یادآور.' })
      }

      return res.status(201).json({ cheque: getChequeIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  return router
}
