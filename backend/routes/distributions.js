import express from 'express'
import { requireAuth, requirePermission, requireRoles, writeAuditLog } from '../rbac.js'
import {
  generateId,
  normalizeMobile,
  normalizeSearch,
  nowUtcIso,
  sha256Hex,
  tehranDateParts,
  toEnDigits,
  toFaDigits,
  toIntIRR,
} from '../security.js'
import {
  getDistributionIfAllowed,
  getVisibleDistributions,
  syncDriversFromUsers,
} from '../serializers.js'

export function suggestLeastLoadedDriver(db, wholesalerId) {
  syncDriversFromUsers(db)
  const activeDrivers = db
    .prepare(
      `SELECT dp.id, dp.display_name, dp.mobile, dp.vehicle_type, dp.plate_number, dp.capacity_label
       FROM driver_profiles dp
       LEFT JOIN users u ON u.id = dp.user_id
       WHERE (dp.wholesaler_id = ? OR dp.wholesaler_id IS NULL)
         AND dp.availability_status != 'SUSPENDED'
         AND (u.id IS NULL OR u.status = 'ACTIVE')
       ORDER BY dp.rowid ASC`
    )
    .all(wholesalerId)

  if (!activeDrivers.length) return null

  const countStmt = db.prepare(
    `SELECT COUNT(*) AS cnt FROM delivery_lists
     WHERE current_driver_id = ? AND status NOT IN ('DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'FAILED', 'CANCELLED')`
  )

  const scored = activeDrivers.map((d) => ({
    driver: {
      id: d.id,
      name: d.display_name,
      mobile: d.mobile,
      vehicle: d.vehicle_type,
      plate: d.plate_number,
      capacityLabel: d.capacity_label,
      status: 'ACTIVE',
    },
    openCount: countStmt.get(d.id).cnt,
  }))

  scored.sort((a, b) => a.openCount - b.openCount)
  const best = scored[0]
  return {
    driver: best.driver,
    openCount: best.openCount,
    reason: `پیشنهاد خودکار بر اساس کمترین بار کاری فعال (${toFaDigits(best.openCount)} ایستگاه باز) و خودروی آماده (${best.driver.vehicle})`,
  }
}

function nextDistributionCode(db) {
  const rows = db.prepare(`SELECT code FROM delivery_lists WHERE code LIKE 'BRN-1405-%'`).all()
  let maxNum = 105
  rows.forEach((r) => {
    const match = /^BRN-1405-(\d+)$/.exec(r.code)
    if (match) {
      const n = Number.parseInt(match[1], 10)
      if (n > maxNum) maxNum = n
    }
  })
  return `BRN-1405-${maxNum + 1}`
}

export function createDistributionsRouter({ db, saveEvidenceAsset }) {
  const router = express.Router()
  router.use(requireAuth)

  router.get('/', requirePermission(db, 'dist:read'), (req, res) => {
    const statusParam = String((req.query && req.query.status) || '').trim().toUpperCase()
    let list = getVisibleDistributions(db, req.auth)
    if (statusParam) {
      if (statusParam === 'AWAITING_ACCEPTANCE' || statusParam === 'PENDING_ACCEPTANCE') {
        list = list.filter((d) => d.awaitingAcceptance)
      } else if (statusParam === 'IN_TRANSIT') {
        list = list.filter((d) => d.status === 'EN_ROUTE' || d.status === 'PICKED_UP')
      } else {
        list = list.filter((d) => d.status === statusParam)
      }
    }
    return res.json({ distributions: list, shipments: list })
  })

  router.get('/pending-acceptance', requirePermission(db, 'dist:read'), (req, res) => {
    const pending = getVisibleDistributions(db, req.auth).filter((d) => d.awaitingAcceptance)
    return res.json({ distributions: pending, shipments: pending })
  })

  router.get('/:id', requirePermission(db, 'dist:read'), (req, res) => {
    const found = getDistributionIfAllowed(db, req.auth, req.params.id)
    if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش توزیع یافت نشد.' })
    if (!found.allowed) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز مشاهده این سفارش را ندارید.' })
    }
    return res.json({ distribution: found.item })
  })

  router.post(
    '/',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'dist:create'),
    (req, res) => {
      const wh = req.auth.wholesalerProfile
      if (!wh) {
        return res.status(400).json({ error: 'NO_WHOLESALER_PROFILE', message: 'پروفایل عمده‌فروشی یافت نشد.' })
      }

      const body = req.body || {}
      const rawItems = Array.isArray(body.items) ? body.items : []
      if (!rawItems.length || rawItems.length > 100) {
        return res.status(400).json({
          error: 'INVALID_ITEMS',
          message: 'حداقل یک کالا با تعداد معتبر باید ثبت شود.',
        })
      }

      const cleanItems = []
      for (const raw of rawItems) {
        const name = String(raw && raw.name ? raw.name : '').trim()
        const qty = Number.parseInt(toEnDigits(raw && raw.plannedQty != null ? raw.plannedQty : 0), 10) || 0
        if (!name || qty < 1) {
          return res.status(400).json({ error: 'INVALID_ITEM_ROW', message: 'نام کالا و تعداد معتبر الزامی است.' })
        }
        const prod = db
          .prepare(`SELECT id, name, unit, default_unit_price_irr FROM products WHERE wholesaler_id = ? AND is_active = 1`)
          .all(wh.id)
          .find((p) => normalizeSearch(p.name) === normalizeSearch(name))

        const unit = String((raw && raw.unit) || (prod ? prod.unit : 'عدد')).trim() || 'عدد'
        const unitPrice =
          raw && raw.unitPrice != null && toIntIRR(raw.unitPrice) > 0
            ? toIntIRR(raw.unitPrice)
            : prod
              ? prod.default_unit_price_irr
              : 500000

        cleanItems.push({
          productId: prod ? prod.id : null,
          name,
          unit,
          plannedQty: qty,
          unitPrice,
        })
      }

      const shopIdInput = String(body.shopId || body.shop_id || '').trim()
      const shopNameInput = String(body.shopName || body.shop_name || '').trim()
      if (!shopIdInput && !shopNameInput) {
        return res.status(400).json({ error: 'MISSING_SHOP', message: 'انتخاب یا ثبت مغازه الزامی است.' })
      }

      let shopRow = null
      let matchedShopUser = null
      if (shopIdInput && shopIdInput.startsWith('user_shop_')) {
        const targetUserId = shopIdInput.slice('user_shop_'.length)
        matchedShopUser = db
          .prepare(
            `SELECT id, full_name, mobile
             FROM users
             WHERE id = ? AND primary_role_code = 'SHOPKEEPER' AND status = 'ACTIVE'`
          )
          .get(targetUserId)
        if (!matchedShopUser) {
          return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'مغازه انتخاب‌شده یافت نشد.' })
        }
        shopRow = db
          .prepare(
            `SELECT * FROM shops
             WHERE wholesaler_id = ? AND (shopkeeper_user_id = ? OR mobile = ?)
             LIMIT 1`
          )
          .get(wh.id, matchedShopUser.id, normalizeMobile(matchedShopUser.mobile))
      } else if (shopIdInput) {
        shopRow = db.prepare(`SELECT * FROM shops WHERE id = ? AND wholesaler_id = ?`).get(shopIdInput, wh.id)
        if (!shopRow) {
          return res.status(404).json({ error: 'SHOP_NOT_FOUND', message: 'مغازه انتخاب‌شده یافت نشد.' })
        }
      } else {
        const allWhShops = db.prepare(`SELECT * FROM shops WHERE wholesaler_id = ?`).all(wh.id)
        const normInput = normalizeSearch(shopNameInput)
        shopRow =
          allWhShops.find((s) => normalizeSearch(s.shop_name) === normInput) ||
          (normInput.length >= 4 ? allWhShops.find((s) => normalizeSearch(s.shop_name).includes(normInput)) : null) ||
          null
      }

      if (!shopRow && !matchedShopUser) {
        const typedMobile = normalizeMobile(body.newShopMobile || '')
        const normInput = normalizeSearch(shopNameInput)
        const activeShopUsers = db
          .prepare(
            `SELECT id, full_name, mobile
             FROM users
             WHERE primary_role_code = 'SHOPKEEPER' AND status = 'ACTIVE'`
          )
          .all()
        matchedShopUser =
          (typedMobile
            ? activeShopUsers.find((u) => normalizeMobile(u.mobile) === typedMobile)
            : null) ||
          activeShopUsers.find((u) => normalizeSearch(u.full_name) === normInput) ||
          null
      }

      const driverIdInput = String(body.driverId || body.driver_id || '').trim()
      let driverRow = null
      if (driverIdInput) {
        syncDriversFromUsers(db)
        driverRow = db
          .prepare(
            `SELECT dp.*
             FROM driver_profiles dp
             LEFT JOIN users u ON u.id = dp.user_id
             WHERE (dp.id = ? OR dp.user_id = ?)
               AND (dp.wholesaler_id = ? OR dp.wholesaler_id IS NULL)
               AND dp.availability_status != 'SUSPENDED'
               AND (u.id IS NULL OR u.status = 'ACTIVE')
             LIMIT 1`
          )
          .get(driverIdInput, driverIdInput, wh.id)
        if (!driverRow) {
          return res.status(404).json({ error: 'DRIVER_NOT_FOUND', message: 'راننده انتخاب‌شده معتبر نیست.' })
        }
      }

      const dispatchMode = body.dispatchMode === 'AUTO_EXTENSIBLE' ? 'AUTO_EXTENSIBLE' : 'MANUAL'
      const deliveryFee = body.deliveryFee != null ? toIntIRR(body.deliveryFee) : 1200000
      const plannedTotalIrr = cleanItems.reduce((sum, it) => sum + it.unitPrice * it.plannedQty, 0)
      const now = nowUtcIso()
      const { tehranDate, jalaliDate, monthKey, jalaliLabel } = tehranDateParts()
      const distId = generateId('dist')

      let distCode = ''
      let shopCreated = null

      db.exec('BEGIN IMMEDIATE')
      try {
        if (!shopRow) {
          const newShopId = generateId('shop')
          const resolvedName = shopNameInput || (matchedShopUser ? matchedShopUser.full_name : '')
          const mobile =
            normalizeMobile(body.newShopMobile || '') ||
            (matchedShopUser ? normalizeMobile(matchedShopUser.mobile) : '') ||
            '09120000000'
          const address = String(body.newShopAddress || '').trim() || 'نشانی ثبت‌شده توسط عمده‌فروش'
          db.prepare(
            `INSERT INTO shops (id, wholesaler_id, shopkeeper_user_id, shop_name, owner_name, mobile, address, created_at_utc)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newShopId,
            wh.id,
            matchedShopUser ? matchedShopUser.id : null,
            resolvedName,
            matchedShopUser ? matchedShopUser.full_name : resolvedName,
            mobile,
            address,
            now
          )
          shopRow = db.prepare(`SELECT * FROM shops WHERE id = ?`).get(newShopId)
          shopCreated = {
            id: shopRow.id,
            userId: shopRow.shopkeeper_user_id || null,
            name: shopRow.shop_name,
            ownerName: shopRow.owner_name,
            mobile: shopRow.mobile,
            address: shopRow.address,
          }
        }

        distCode = nextDistributionCode(db)
        const maxRoute = db.prepare(`SELECT COALESCE(MAX(route_order), 0) AS m FROM delivery_lists`).get().m
        const routeOrder = maxRoute + 1
        const status = driverRow ? 'ASSIGNED' : 'PENDING'

        db.prepare(
          `INSERT INTO delivery_lists (
            id, code, wholesaler_id, shop_id, current_driver_id, route_order,
            dispatch_date_tehran, date_jalali, month_key, is_today, status, dispatch_mode,
            rate_locked, delivery_fee_irr, planned_total_irr, delivered_total_irr,
            discrepancy_reason, discrepancy_note, accepted_at_utc, created_at_utc, updated_at_utc
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, ?, ?, NULL, '', '', NULL, ?, ?)`
        ).run(
          distId,
          distCode,
          wh.id,
          shopRow.id,
          driverRow ? driverRow.id : null,
          routeOrder,
          tehranDate,
          jalaliDate,
          monthKey,
          status,
          dispatchMode,
          deliveryFee,
          plannedTotalIrr,
          now,
          now
        )

        const insertItem = db.prepare(
          `INSERT INTO delivery_list_items (id, delivery_list_id, product_id, item_name_snapshot, unit_snapshot, unit_price_irr, planned_qty, delivered_qty)
           VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        cleanItems.forEach((it) => {
          insertItem.run(generateId('itm'), distId, it.productId, it.name, it.unit, it.unitPrice, it.plannedQty)
        })

        if (driverRow) {
          db.prepare(
            `INSERT INTO driver_assignments (id, delivery_list_id, driver_id, assigned_by_user_id, assignment_status, assigned_at_utc, ended_at_utc)
             VALUES (?, ?, ?, ?, 'ACTIVE', ?, NULL)`
          ).run(generateId('asg'), distId, driverRow.id, req.auth.user.id, now)
        }

        const eventLabel =
          'ثبت و قفل نرخ لیست توزیع' +
          (driverRow ? ` · تخصیص به ${driverRow.display_name}` : ' · در انتظار تخصیص راننده')
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
           VALUES (?, ?, ?, 'CREATED', ?, ?, ?)`
        ).run(generateId('ev'), distId, req.auth.user.id, eventLabel, jalaliLabel, now)

        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'DISTRIBUTION_CREATED',
          entityType: 'delivery_lists',
          entityId: distId,
          metadata: { code: distCode, shopId: shopRow.id, driverId: driverRow ? driverRow.id : null },
          ipAddress: req.ip,
        })

        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'CREATE_DIST_FAILED', message: 'خطا در ایجاد لیست توزیع.' })
      }

      const hydrated = getDistributionIfAllowed(db, req.auth, distId).item
      return res.status(201).json({ distribution: hydrated, shopCreated })
    }
  )

  router.patch('/:id', (req, res) => {
    const found = getDistributionIfAllowed(db, req.auth, req.params.id)
    if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش توزیع یافت نشد.' })
    if (!found.allowed) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز تغییر این سفارش را ندارید.' })
    }

    const role = req.auth.user.accountType
    if (role !== 'WHOLESALE_OWNER' && role !== 'DRIVER') {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'نقش کاربری شما مجوز ویرایش سفارش را ندارد.' })
    }

    const body = req.body || {}
    const currentStatus = found.rawRow.status
    const now = nowUtcIso()
    const { jalaliLabel } = tehranDateParts()

    if (role === 'WHOLESALE_OWNER') {
      if (body.status === 'CANCELLED' || body.action === 'CANCEL') {
        if (!['PENDING', 'ASSIGNED'].includes(currentStatus)) {
          return res.status(409).json({
            error: 'CANNOT_CANCEL',
            message: 'تنها سفارش‌های در انتظار یا تخصیص‌یافته قابل لغو هستند.',
          })
        }
        db.exec('BEGIN IMMEDIATE')
        try {
          db.prepare(`UPDATE delivery_lists SET status = 'CANCELLED', updated_at_utc = ? WHERE id = ?`).run(
            now,
            req.params.id
          )
          db.prepare(
            `UPDATE driver_assignments SET assignment_status = 'CANCELLED', ended_at_utc = ?
             WHERE delivery_list_id = ? AND assignment_status = 'ACTIVE'`
          ).run(now, req.params.id)
          db.prepare(
            `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
             VALUES (?, ?, ?, 'CANCELLED', 'لغو لیست توزیع توسط عمده‌فروش', ?, ?)`
          ).run(generateId('ev'), req.params.id, req.auth.user.id, jalaliLabel, now)
          writeAuditLog(db, {
            actorUserId: req.auth.user.id,
            actorRoleCode: role,
            actionCode: 'DISTRIBUTION_CANCELLED',
            entityType: 'delivery_lists',
            entityId: req.params.id,
            ipAddress: req.ip,
          })
          db.exec('COMMIT')
        } catch {
          db.exec('ROLLBACK')
          return res.status(500).json({ error: 'CANCEL_FAILED', message: 'خطا در لغو سفارش.' })
        }
        return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
      }

      if (!['PENDING', 'ASSIGNED'].includes(currentStatus)) {
        return res.status(409).json({ error: 'LOCKED_STATUS', message: 'امکان ویرایش سفارش پس از بارگیری وجود ندارد.' })
      }
      const nextFee = body.deliveryFee != null ? toIntIRR(body.deliveryFee) : found.rawRow.delivery_fee_irr
      db.prepare(`UPDATE delivery_lists SET delivery_fee_irr = ?, updated_at_utc = ? WHERE id = ?`).run(
        nextFee,
        now,
        req.params.id
      )
      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }

    // DRIVER route status updates
    if (['DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'CANCELLED', 'FAILED'].includes(currentStatus)) {
      return res.status(409).json({ error: 'TERMINAL_STATUS', message: 'وضعیت این سفارش نهایی شده است.' })
    }

    const rawAction = String(body.action || body.status || '').toUpperCase()
    const action = rawAction === 'IN_TRANSIT' ? 'EN_ROUTE' : rawAction === 'ACCEPTED' ? 'ACCEPT' : rawAction
    if (!['ACCEPT', 'PICKED_UP', 'EN_ROUTE', 'DELAY', 'FAILED'].includes(action)) {
      return res.status(400).json({ error: 'INVALID_ACTION', message: 'عملیات مسیر معتبر نیست.' })
    }

    if (action === 'ACCEPT') {
      const startTransit = Boolean(body.startTransit || body.inTransit)
      const nextStatus = startTransit ? 'EN_ROUTE' : currentStatus === 'PENDING' ? 'ASSIGNED' : currentStatus
      const label = startTransit
        ? 'بار توسط راننده پذیرفته شد و در مسیر مغازه قرار گرفت'
        : 'بار توسط راننده پذیرفته شد'
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `UPDATE delivery_lists
           SET status = ?, accepted_at_utc = COALESCE(accepted_at_utc, ?), updated_at_utc = ?
           WHERE id = ?`
        ).run(nextStatus, now, now, req.params.id)
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, startTransit ? 'EN_ROUTE' : 'ACCEPTED', label, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: role,
          actionCode: 'DRIVER_SHIPMENT_ACCEPTED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          metadata: { nextStatus, startTransit },
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'ACCEPT_FAILED', message: 'خطا در ثبت پذیرش بار.' })
      }
      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }

    if (action === 'FAILED') {
      const reason = String(body.failedReason || '').trim()
      if (!reason) {
        return res.status(400).json({ error: 'MISSING_REASON', message: 'علت عدم تحویل الزامی است.' })
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `UPDATE delivery_lists SET status = 'FAILED', discrepancy_reason = ?, updated_at_utc = ? WHERE id = ?`
        ).run(reason, now, req.params.id)
        db.prepare(
          `UPDATE driver_assignments SET assignment_status = 'RELEASED', ended_at_utc = ?
           WHERE delivery_list_id = ? AND assignment_status = 'ACTIVE'`
        ).run(now, req.params.id)
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, reason_or_note, occurred_at_utc)
           VALUES (?, ?, ?, 'FAILED', ?, ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, `عدم تحویل ثبت شد: ${reason}`, jalaliLabel, reason, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: role,
          actionCode: 'DRIVER_DELIVERY_FAILED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          metadata: { reason },
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'UPDATE_FAILED', message: 'خطا در ثبت عدم تحویل.' })
      }
      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }

    if (action === 'DELAY') {
      const note = String(body.note || '').trim()
      const label = note ? `اعلام تأخیر ترافیک توسط راننده: ${note}` : 'اعلام تأخیر ترافیک توسط راننده'
      db.prepare(
        `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
         VALUES (?, ?, ?, 'DELAY', ?, ?, ?)`
      ).run(generateId('ev'), req.params.id, req.auth.user.id, label, jalaliLabel, now)
      db.prepare(`UPDATE delivery_lists SET updated_at_utc = ? WHERE id = ?`).run(now, req.params.id)
      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }

    const label = action === 'PICKED_UP' ? 'بارگیری از انبار ثبت شد' : 'راننده در مسیر مغازه است'
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        `UPDATE delivery_lists
         SET status = ?, accepted_at_utc = COALESCE(accepted_at_utc, ?), updated_at_utc = ?
         WHERE id = ?`
      ).run(action, now, now, req.params.id)
      db.prepare(
        `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(generateId('ev'), req.params.id, req.auth.user.id, action, label, jalaliLabel, now)
      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: role,
        actionCode: action === 'PICKED_UP' ? 'DRIVER_PICKED_UP' : 'DRIVER_EN_ROUTE',
        entityType: 'delivery_lists',
        entityId: req.params.id,
        metadata: { status: action },
        ipAddress: req.ip,
      })
      db.exec('COMMIT')
    } catch {
      db.exec('ROLLBACK')
      return res.status(500).json({ error: 'UPDATE_FAILED', message: 'خطا در ثبت وضعیت مسیر.' })
    }
    return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
  })

  router.post(
    '/:id/accept',
    requireRoles(db, 'DRIVER'),
    requirePermission(db, 'driver:route_update'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) {
        return res.status(403).json({ error: 'FORBIDDEN', message: 'این سفارش به شما تخصیص نیافته است.' })
      }
      const currentStatus = found.rawRow.status
      if (['DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'FAILED', 'CANCELLED'].includes(currentStatus)) {
        return res.status(409).json({ error: 'TERMINAL_STATUS', message: 'وضعیت این سفارش نهایی شده است.' })
      }
      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      const body = req.body || {}
      const startTransit = Boolean(body.startTransit || body.inTransit)
      const nextStatus = startTransit ? 'EN_ROUTE' : currentStatus === 'PENDING' ? 'ASSIGNED' : currentStatus
      const label = startTransit
        ? 'بار توسط راننده پذیرفته شد و در مسیر مغازه قرار گرفت'
        : 'بار توسط راننده پذیرفته شد'

      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `UPDATE delivery_lists
           SET status = ?, accepted_at_utc = COALESCE(accepted_at_utc, ?), updated_at_utc = ?
           WHERE id = ?`
        ).run(nextStatus, now, now, req.params.id)
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, startTransit ? 'EN_ROUTE' : 'ACCEPTED', label, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'DRIVER_SHIPMENT_ACCEPTED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          metadata: { nextStatus, startTransit },
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'ACCEPT_FAILED', message: 'خطا در ثبت پذیرش بار.' })
      }
      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  router.delete(
    '/:id',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'dist:cancel'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'مجاز به لغو این سفارش نیستید.' })
      if (!['PENDING', 'ASSIGNED'].includes(found.rawRow.status)) {
        return res.status(409).json({
          error: 'CANNOT_DELETE',
          message: 'تنها سفارش‌های در انتظار یا تخصیص‌یافته قابل لغو هستند.',
        })
      }

      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`UPDATE delivery_lists SET status = 'CANCELLED', updated_at_utc = ? WHERE id = ?`).run(
          now,
          req.params.id
        )
        db.prepare(
          `UPDATE driver_assignments SET assignment_status = 'CANCELLED', ended_at_utc = ?
           WHERE delivery_list_id = ? AND assignment_status = 'ACTIVE'`
        ).run(now, req.params.id)
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
           VALUES (?, ?, ?, 'CANCELLED', 'لغو لیست توزیع توسط عمده‌فروش', ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'DISTRIBUTION_DELETED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'DELETE_FAILED', message: 'خطا در لغو سفارش.' })
      }
      return res.json({ ok: true, distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  router.post(
    '/:id/assign',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'dist:assign'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'مجوز تخصیص این سفارش را ندارید.' })
      if (['DELIVERED', 'DELIVERED_WITH_DISCREPANCY', 'FAILED', 'CANCELLED'].includes(found.rawRow.status)) {
        return res.status(409).json({ error: 'TERMINAL_STATUS', message: 'امکان تغییر راننده در این وضعیت وجود ندارد.' })
      }

      const whId = req.auth.wholesalerProfile.id
      const body = req.body || {}
      let driver = null
      let dispatchMode = 'MANUAL'
      let suggestionReason = ''

      if (body.mode === 'AUTO_EXTENSIBLE') {
        const suggestion = suggestLeastLoadedDriver(db, whId)
        if (!suggestion) {
          return res.status(404).json({ error: 'NO_ACTIVE_DRIVERS', message: 'راننده فعالی در ناوگان یافت نشد.' })
        }
        driver = db.prepare(`SELECT * FROM driver_profiles WHERE id = ?`).get(suggestion.driver.id)
        dispatchMode = 'AUTO_EXTENSIBLE'
        suggestionReason = suggestion.reason
      } else {
        const drvId = String(body.driverId || body.driver_id || '').trim()
        syncDriversFromUsers(db)
        driver = db
          .prepare(
            `SELECT dp.*
             FROM driver_profiles dp
             LEFT JOIN users u ON u.id = dp.user_id
             WHERE (dp.id = ? OR dp.user_id = ?)
               AND (dp.wholesaler_id = ? OR dp.wholesaler_id IS NULL)
               AND dp.availability_status != 'SUSPENDED'
               AND (u.id IS NULL OR u.status = 'ACTIVE')
             LIMIT 1`
          )
          .get(drvId, drvId, whId)
        if (!driver) {
          return res.status(404).json({ error: 'DRIVER_NOT_FOUND', message: 'راننده انتخاب‌شده معتبر نیست.' })
        }
      }

      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      const evLabel =
        dispatchMode === 'AUTO_EXTENSIBLE'
          ? `تخصیص خودکار به ${driver.display_name} (${suggestionReason})`
          : `تخصیص دستی به راننده ${driver.display_name}`

      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `UPDATE driver_assignments SET assignment_status = 'REASSIGNED', ended_at_utc = ?
           WHERE delivery_list_id = ? AND assignment_status = 'ACTIVE'`
        ).run(now, req.params.id)
        db.prepare(
          `INSERT INTO driver_assignments (id, delivery_list_id, driver_id, assigned_by_user_id, assignment_status, assigned_at_utc, ended_at_utc)
           VALUES (?, ?, ?, ?, 'ACTIVE', ?, NULL)`
        ).run(generateId('asg'), req.params.id, driver.id, req.auth.user.id, now)
        db.prepare(
          `UPDATE delivery_lists SET current_driver_id = ?, status = 'ASSIGNED', accepted_at_utc = NULL, dispatch_mode = ?, updated_at_utc = ?
           WHERE id = ?`
        ).run(driver.id, dispatchMode, now, req.params.id)
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, occurred_at_utc)
           VALUES (?, ?, ?, 'ASSIGNED', ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, evLabel, jalaliLabel, now)
        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'DISTRIBUTION_ASSIGNED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          metadata: { driverId: driver.id, dispatchMode },
          ipAddress: req.ip,
        })
        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'ASSIGN_FAILED', message: 'خطا در تخصیص راننده.' })
      }

      return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  router.post(
    '/:id/verify-otp',
    requireRoles(db, 'DRIVER'),
    requirePermission(db, 'pod:submit'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'این سفارش به شما تخصیص نیافته است.' })

      const code = toEnDigits((req.body || {}).code || '').replace(/\D/g, '')
      const expected = process.env.BARINO_DEMO_OTP_MODE === 'random' ? null : '123456'
      let ok = Boolean(expected && code === expected)
      if (!ok) {
        const challenge = db
          .prepare(
            `SELECT id, code_hash, expires_at_utc FROM otp_challenges
             WHERE delivery_list_id = ? AND purpose = 'DELIVERY_CONFIRM' AND verified_at_utc IS NULL
             ORDER BY rowid DESC LIMIT 1`
          )
          .get(req.params.id)
        if (challenge && challenge.expires_at_utc >= nowUtcIso() && sha256Hex(code) === challenge.code_hash) {
          ok = true
        }
      }

      if (!ok) {
        return res.status(400).json({
          error: 'INVALID_OTP',
          message: 'کد تأیید درست نیست. کد نمایشی ۱۲۳۴۵۶ را وارد کنید.',
        })
      }
      return res.json({ verified: true })
    }
  )

  router.post(
    '/:id/proof',
    requireRoles(db, 'DRIVER'),
    requirePermission(db, 'pod:submit'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'این سفارش به شما تخصیص نیافته است.' })

      const body = req.body || {}
      const clientProofId = String(body.clientProofId || '').trim() || generateId('cpod')

      const existingProof = db
        .prepare(`SELECT client_proof_id FROM delivery_proofs WHERE delivery_list_id = ?`)
        .get(req.params.id)
      if (existingProof) {
        if (existingProof.client_proof_id === clientProofId) {
          return res.json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
        }
        return res.status(409).json({
          error: 'ALREADY_SEALED',
          message: 'مدرک تحویل این سفارش قبلاً مهر و قفل شده است.',
        })
      }

      if (['CANCELLED', 'FAILED'].includes(found.rawRow.status)) {
        return res.status(409).json({ error: 'INVALID_STATUS', message: 'سفارش لغوشده یا ناموفق قابل تحویل نیست.' })
      }

      const otpCode = toEnDigits(body.otpCode || '').replace(/\D/g, '')
      const expected = process.env.BARINO_DEMO_OTP_MODE === 'random' ? null : '123456'
      let otpOk = Boolean(expected && otpCode === expected)
      let otpChallengeId = null
      if (!otpOk) {
        const ch = db
          .prepare(
            `SELECT id, code_hash, expires_at_utc FROM otp_challenges
             WHERE delivery_list_id = ? AND purpose = 'DELIVERY_CONFIRM' AND verified_at_utc IS NULL
             ORDER BY rowid DESC LIMIT 1`
          )
          .get(req.params.id)
        if (ch && ch.expires_at_utc >= nowUtcIso() && sha256Hex(otpCode) === ch.code_hash) {
          otpOk = true
          otpChallengeId = ch.id
        }
      }
      if (!otpOk) {
        return res.status(400).json({ error: 'OTP_REQUIRED', message: 'کد OTP مغازه‌دار نامعتبر است.' })
      }

      const signerName = String(body.signerName || '').trim()
      const signatureDataUrl = String(body.signatureDataUrl || '').trim()
      if (!signerName) {
        return res.status(400).json({ error: 'SIGNER_REQUIRED', message: 'نام تحویل‌گیرنده الزامی است.' })
      }
      if (!signatureDataUrl.startsWith('data:image/')) {
        return res.status(400).json({ error: 'SIGNATURE_REQUIRED', message: 'امضای دستی مغازه‌دار الزامی است.' })
      }

      const itemRows = db
        .prepare(`SELECT id, planned_qty, unit_price_irr FROM delivery_list_items WHERE delivery_list_id = ? ORDER BY rowid ASC`)
        .all(req.params.id)

      const qtys = Array.isArray(body.qtys) ? body.qtys : []
      if (qtys.length !== itemRows.length) {
        return res.status(400).json({ error: 'INVALID_QTYS', message: 'مقادیر تحویلی اقلام با لیست سفارش منطبق نیست.' })
      }

      let diffFound = false
      let deliveredTotalIrr = 0
      const parsedQtys = itemRows.map((it, idx) => {
        const val = Math.max(0, Number.parseInt(toEnDigits(qtys[idx]), 10) || 0)
        if (val !== it.planned_qty) diffFound = true
        deliveredTotalIrr += val * it.unit_price_irr
        return { id: it.id, deliveredQty: val }
      })

      const discrepancyReason = diffFound ? String(body.discrepancyReason || '').trim() : ''
      const discrepancyNote = diffFound ? String(body.discrepancyNote || '').trim() : ''
      if (diffFound && !discrepancyReason) {
        return res.status(400).json({
          error: 'DISCREPANCY_REASON_REQUIRED',
          message: 'مقدار تحویلی با مقدار درخواستی متفاوت است؛ علت اختلاف الزامی است.',
        })
      }

      const driverId =
        found.rawRow.current_driver_id || (req.auth.driverProfile ? req.auth.driverProfile.id : null)
      if (!driverId) {
        return res.status(400).json({ error: 'NO_DRIVER_PROFILE', message: 'پروفایل راننده برای این سفارش یافت نشد.' })
      }

      const proofId = generateId('pod')
      const sigExt = signatureDataUrl.startsWith('data:image/svg') ? 'svg' : 'png'
      const sigKey = saveEvidenceAsset(`${proofId}_sig.${sigExt}`, signatureDataUrl)
      const cargoKey =
        typeof body.cargoPhotoDataUrl === 'string' && body.cargoPhotoDataUrl.startsWith('data:image/')
          ? saveEvidenceAsset(
              `${proofId}_cargo.${body.cargoPhotoDataUrl.startsWith('data:image/svg') ? 'svg' : 'png'}`,
              body.cargoPhotoDataUrl
            )
          : null
      const receiptKey =
        typeof body.receiptPhotoDataUrl === 'string' && body.receiptPhotoDataUrl.startsWith('data:image/')
          ? saveEvidenceAsset(
              `${proofId}_receipt.${body.receiptPhotoDataUrl.startsWith('data:image/svg') ? 'svg' : 'png'}`,
              body.receiptPhotoDataUrl
            )
          : null

      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()
      const nextStatus = diffFound ? 'DELIVERED_WITH_DISCREPANCY' : 'DELIVERED'
      const sealHash = sha256Hex(
        `${found.rawRow.code}|${now}|${signerName}|${parsedQtys.map((q) => q.deliveredQty).join(',')}`
      )

      db.exec('BEGIN IMMEDIATE')
      try {
        if (otpChallengeId) {
          db.prepare(`UPDATE otp_challenges SET verified_at_utc = ? WHERE id = ?`).run(now, otpChallengeId)
        }

        const updateItem = db.prepare(`UPDATE delivery_list_items SET delivered_qty = ? WHERE id = ?`)
        parsedQtys.forEach((p) => updateItem.run(p.deliveredQty, p.id))

        db.prepare(
          `INSERT INTO delivery_proofs (
            id, delivery_list_id, driver_id, client_proof_id, otp_challenge_id, otp_verified,
            signer_name, signature_storage_key, cargo_photo_key, receipt_photo_key,
            device_id, evidence_seal_sha256, delivered_at_jalali, delivered_at_utc, is_locked
          ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        ).run(
          proofId,
          req.params.id,
          driverId,
          clientProofId,
          otpChallengeId,
          signerName,
          sigKey,
          cargoKey,
          receiptKey,
          String(req.headers['user-agent'] || 'web').slice(0, 60),
          sealHash,
          jalaliLabel,
          now
        )

        db.prepare(
          `UPDATE delivery_lists
           SET status = ?, accepted_at_utc = COALESCE(accepted_at_utc, ?), delivered_total_irr = ?, discrepancy_reason = ?, discrepancy_note = ?, updated_at_utc = ?
           WHERE id = ?`
        ).run(nextStatus, now, deliveredTotalIrr, discrepancyReason, discrepancyNote, now, req.params.id)

        db.prepare(
          `UPDATE driver_assignments SET assignment_status = 'COMPLETED', ended_at_utc = ?
           WHERE delivery_list_id = ? AND assignment_status = 'ACTIVE'`
        ).run(now, req.params.id)

        db.prepare(
          `INSERT OR IGNORE INTO invoices (id, invoice_number, delivery_list_id, wholesaler_id, shop_id, total_amount_irr, paid_amount_irr, status, issued_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, 0, 'ISSUED', ?)`
        ).run(
          generateId('inv'),
          `INV-${found.rawRow.code}`,
          req.params.id,
          found.rawRow.wholesaler_id,
          found.rawRow.shop_id,
          deliveredTotalIrr,
          now
        )

        const evLabel = `${diffFound ? 'تحویل نهایی با ثبت اختلاف اقلام' : 'تحویل کامل'} و امضای دستی (${signerName})`
        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, reason_or_note, occurred_at_utc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, nextStatus, evLabel, jalaliLabel, discrepancyReason || null, now)

        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'POD_SEALED',
          entityType: 'delivery_proofs',
          entityId: proofId,
          metadata: { distributionId: req.params.id, status: nextStatus, sealHash },
          ipAddress: req.ip,
        })

        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'POD_SAVE_FAILED', message: 'خطا در ثبت مدرک تحویل.' })
      }

      return res.status(201).json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  router.post(
    '/:id/issues',
    requireRoles(db, 'SHOPKEEPER', 'WHOLESALE_OWNER'),
    (req, res) => {
      const found = getDistributionIfAllowed(db, req.auth, req.params.id)
      if (!found.found) return res.status(404).json({ error: 'NOT_FOUND', message: 'سفارش یافت نشد.' })
      if (!found.allowed) return res.status(403).json({ error: 'FORBIDDEN', message: 'مجوز ثبت یادداشت برای این سفارش را ندارید.' })

      const noteText = String((req.body || {}).note || '').trim()
      const entryLabel = noteText ? `یادداشت مغازه‌دار: ${noteText}` : 'یادداشت بررسی مغازه‌دار ثبت شد'
      const now = nowUtcIso()
      const { jalaliLabel } = tehranDateParts()

      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(
          `INSERT INTO shopkeeper_issue_reports (id, delivery_list_id, reported_by_user_id, issue_note, resolution_status, created_at_utc)
           VALUES (?, ?, ?, ?, 'OPEN', ?)`
        ).run(generateId('iss'), req.params.id, req.auth.user.id, noteText || 'بررسی وضعیت تحویل', now)

        db.prepare(
          `INSERT INTO distribution_events (id, delivery_list_id, actor_user_id, event_type, label_fa, at_jalali, reason_or_note, occurred_at_utc)
           VALUES (?, ?, ?, 'SHOPKEEPER_NOTE', ?, ?, ?, ?)`
        ).run(generateId('ev'), req.params.id, req.auth.user.id, entryLabel, jalaliLabel, noteText || null, now)

        writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorRoleCode: req.auth.user.accountType,
          actionCode: 'SHOPKEEPER_ISSUE_REPORTED',
          entityType: 'delivery_lists',
          entityId: req.params.id,
          metadata: { noteText },
          ipAddress: req.ip,
        })

        db.exec('COMMIT')
      } catch {
        db.exec('ROLLBACK')
        return res.status(500).json({ error: 'ISSUE_FAILED', message: 'خطا در ثبت یادداشت مغازه‌دار.' })
      }

      return res.status(201).json({ distribution: getDistributionIfAllowed(db, req.auth, req.params.id).item })
    }
  )

  return router
}
