import { generateId, normalizeMobile, normalizeSearch, nowUtcIso } from './security.js'

const STATUS_LABELS_FA = {
  PENDING: 'در انتظار تخصیص',
  ASSIGNED: 'در انتظار پذیرش',
  PICKED_UP: 'بارگیری‌شده',
  EN_ROUTE: 'در مسیر',
  DELIVERED: 'تحویل‌شده',
  DELIVERED_WITH_DISCREPANCY: 'تحویل با اختلاف',
  FAILED: 'تحویل ناموفق',
  CANCELLED: 'لغوشده',
}

export function syncDriversFromUsers(db) {
  const driverUsers = db
    .prepare(
      `SELECT id, full_name, mobile, status, created_at_utc
       FROM users
       WHERE primary_role_code = 'DRIVER'`
    )
    .all()

  const findByUserOrMobile = db.prepare(
    `SELECT id, user_id, display_name, availability_status
     FROM driver_profiles
     WHERE user_id = ? OR mobile = ?
     LIMIT 1`
  )
  const insertProfile = db.prepare(
    `INSERT INTO driver_profiles (
      id, user_id, wholesaler_id, display_name, mobile, vehicle_type,
      plate_number, capacity_label, kyc_status, availability_status, created_at_utc
    ) VALUES (?, ?, NULL, ?, ?, 'خودروی ثبت‌نامی', 'در انتظار ثبت', 'استاندارد', 'PENDING', 'AVAILABLE', ?)`
  )
  const updateProfile = db.prepare(
    `UPDATE driver_profiles
     SET user_id = ?, display_name = ?, availability_status = ?
     WHERE id = ?`
  )

  for (const u of driverUsers) {
    const mobile = normalizeMobile(u.mobile)
    const existing = findByUserOrMobile.get(u.id, mobile)
    if (!existing) {
      if (u.status === 'ACTIVE') {
        insertProfile.run(generateId('drv'), u.id, u.full_name, mobile, u.created_at_utc || nowUtcIso())
      }
      continue
    }

    const nextAvailability =
      u.status === 'SUSPENDED'
        ? 'SUSPENDED'
        : existing.availability_status === 'SUSPENDED' && u.status === 'ACTIVE'
          ? 'AVAILABLE'
          : existing.availability_status

    if (
      existing.user_id !== u.id ||
      existing.display_name !== u.full_name ||
      existing.availability_status !== nextAvailability
    ) {
      updateProfile.run(u.id, u.full_name, nextAvailability, existing.id)
    }
  }
}

export function hydrateDistribution(db, distRow) {
  if (!distRow) return null
  const items = db
    .prepare(
      `SELECT id, product_id, item_name_snapshot, unit_snapshot, unit_price_irr, planned_qty, delivered_qty, discrepancy_qty
       FROM delivery_list_items
       WHERE delivery_list_id = ?
       ORDER BY rowid ASC`
    )
    .all(distRow.id)
    .map((it) => ({
      id: it.id,
      productId: it.product_id,
      name: it.item_name_snapshot,
      unit: it.unit_snapshot,
      plannedQty: it.planned_qty,
      deliveredQty: it.delivered_qty,
      discrepancyQty: it.discrepancy_qty,
      unitPrice: it.unit_price_irr,
    }))

  const timeline = db
    .prepare(
      `SELECT label_fa, at_jalali, event_type, occurred_at_utc
       FROM distribution_events
       WHERE delivery_list_id = ?
       ORDER BY occurred_at_utc ASC, rowid ASC`
    )
    .all(distRow.id)
    .map((ev) => ({
      label: ev.label_fa,
      at: ev.at_jalali,
      eventType: ev.event_type,
      occurredAtUtc: ev.occurred_at_utc,
    }))

  const proofRow = db
    .prepare(
      `SELECT id, driver_id, otp_verified, signer_name, signature_storage_key, cargo_photo_key, receipt_photo_key, evidence_seal_sha256, delivered_at_jalali, delivered_at_utc
       FROM delivery_proofs WHERE delivery_list_id = ?`
    )
    .get(distRow.id)

  const proof = proofRow
    ? {
        id: proofRow.id,
        signerName: proofRow.signer_name,
        otpVerified: Boolean(proofRow.otp_verified),
        deliveredAt: proofRow.delivered_at_jalali,
        deliveredAtUtc: proofRow.delivered_at_utc,
        signatureDataUrl: `/api/v1/evidence/${encodeURIComponent(proofRow.id)}/signature`,
        cargoPhotoUrl: proofRow.cargo_photo_key
          ? `/api/v1/evidence/${encodeURIComponent(proofRow.id)}/cargo`
          : '',
        receiptPhotoUrl: proofRow.receipt_photo_key
          ? `/api/v1/evidence/${encodeURIComponent(proofRow.id)}/receipt`
          : '',
        sealHash: `sha256-${proofRow.evidence_seal_sha256.slice(0, 8)}…barino`,
        sealFullSha256: proofRow.evidence_seal_sha256,
      }
    : null

  const acceptedAtUtc = distRow.accepted_at_utc || null
  const awaitingAcceptance = distRow.status === 'ASSIGNED' && !acceptedAtUtc
  const statusLabelFa =
    distRow.status === 'ASSIGNED' && acceptedAtUtc
      ? 'پذیرفته‌شده توسط راننده'
      : STATUS_LABELS_FA[distRow.status] || distRow.status

  return {
    id: distRow.id,
    code: distRow.code,
    dateJalali: distRow.date_jalali,
    monthKey: distRow.month_key,
    isToday: Boolean(distRow.is_today),
    wholesalerId: distRow.wholesaler_id,
    wholesalerName: distRow.wholesaler_name || 'پخش عمده‌فروشی',
    wholesalerMobile: distRow.wholesaler_mobile || '',
    shopId: distRow.shop_id,
    shopName: distRow.shop_name || '',
    shopMobile: distRow.shop_mobile || '',
    shopAddress: distRow.shop_address || '',
    driverId: distRow.current_driver_id || '',
    driverUserId: distRow.driver_user_id || '',
    driverName: distRow.driver_name || 'تخصیص‌نشده',
    driverMobile: distRow.driver_mobile || '',
    routeOrder: distRow.route_order,
    status: distRow.status,
    statusLabelFa,
    awaitingAcceptance,
    acceptedAtUtc,
    isInTransit: distRow.status === 'PICKED_UP' || distRow.status === 'EN_ROUTE',
    dispatchMode: distRow.dispatch_mode,
    rateLocked: Boolean(distRow.rate_locked),
    deliveryFee: distRow.delivery_fee_irr,
    plannedTotalIrr: distRow.planned_total_irr,
    deliveredTotalIrr: distRow.delivered_total_irr,
    discrepancyReason: distRow.discrepancy_reason || '',
    discrepancyNote: distRow.discrepancy_note || '',
    items,
    timeline,
    proof,
  }
}

export function hydrateCheque(db, chqRow) {
  if (!chqRow) return null
  const reminders = db
    .prepare(`SELECT message_preview FROM cheque_reminders WHERE cheque_id = ? ORDER BY sent_at_utc DESC, rowid DESC`)
    .all(chqRow.id)
    .map((r) => r.message_preview)

  const events = db
    .prepare(`SELECT label_fa, at_jalali, to_status, occurred_at_utc FROM cheque_events WHERE cheque_id = ? ORDER BY occurred_at_utc ASC, rowid ASC`)
    .all(chqRow.id)
    .map((e) => ({
      label: e.label_fa,
      at: e.at_jalali,
      status: e.to_status,
    }))

  return {
    id: chqRow.id,
    serial: chqRow.serial_number,
    bank: chqRow.bank_name,
    amount: chqRow.amount_irr,
    issueDate: chqRow.issue_date_jalali,
    dueDate: chqRow.due_date_jalali,
    daysUntilDue: chqRow.days_until_due,
    wholesalerId: chqRow.wholesaler_id,
    wholesalerName: chqRow.wholesaler_name || 'پخش عمده‌فروشی',
    shopId: chqRow.shop_id,
    shopName: chqRow.shop_name || '',
    shopMobile: chqRow.shop_mobile || '',
    status: chqRow.status,
    bouncedReason: chqRow.bounced_reason || '',
    shopkeeperConfirmed: Boolean(chqRow.shopkeeper_confirmed),
    reminders,
    events,
  }
}

const BASE_DIST_SELECT = `
  SELECT dl.*,
         wp.business_name AS wholesaler_name,
         wu.mobile AS wholesaler_mobile,
         s.shop_name AS shop_name,
         s.mobile AS shop_mobile,
         s.address AS shop_address,
         s.shopkeeper_user_id AS shopkeeper_user_id,
         dp.user_id AS driver_user_id,
         dp.display_name AS driver_name,
         dp.mobile AS driver_mobile
  FROM delivery_lists dl
  JOIN wholesaler_profiles wp ON wp.id = dl.wholesaler_id
  JOIN users wu ON wu.id = wp.owner_user_id
  JOIN shops s ON s.id = dl.shop_id
  LEFT JOIN driver_profiles dp ON dp.id = dl.current_driver_id
`

function shopBelongsToShopkeeper(shopRow, auth) {
  if (!shopRow || !auth || !auth.user) return false
  const mobile = normalizeMobile(auth.user.mobile)
  if (shopRow.shopkeeper_user_id && shopRow.shopkeeper_user_id === auth.user.id) return true
  if (shopRow.mobile && normalizeMobile(shopRow.mobile) === mobile && mobile.length === 11) return true
  if (!shopRow.shopkeeper_user_id && (!shopRow.mobile || shopRow.mobile === '09120000000')) {
    return normalizeSearch(shopRow.shop_name) === normalizeSearch(auth.user.fullName)
  }
  return false
}

export function getVisibleDistributions(db, auth) {
  const role = auth.user.accountType
  let rows = []
  if (role === 'INTERNAL_OPS') {
    rows = db.prepare(`${BASE_DIST_SELECT} ORDER BY dl.created_at_utc DESC, dl.rowid DESC`).all()
  } else if (role === 'WHOLESALE_OWNER') {
    if (!auth.wholesalerProfile) return []
    rows = db
      .prepare(`${BASE_DIST_SELECT} WHERE dl.wholesaler_id = ? ORDER BY dl.created_at_utc DESC, dl.rowid DESC`)
      .all(auth.wholesalerProfile.id)
  } else if (role === 'DRIVER') {
    syncDriversFromUsers(db)
    const mobile = normalizeMobile(auth.user.mobile)
    const drvId = auth.driverProfile ? auth.driverProfile.id : '__none__'
    rows = db
      .prepare(
        `${BASE_DIST_SELECT}
         WHERE dl.current_driver_id = ? OR dp.user_id = ? OR dp.mobile = ?
         ORDER BY dl.route_order ASC, dl.created_at_utc DESC`
      )
      .all(drvId, auth.user.id, mobile)
  } else if (role === 'SHOPKEEPER') {
    const mobile = normalizeMobile(auth.user.mobile)
    rows = db
      .prepare(
        `${BASE_DIST_SELECT}
         WHERE s.shopkeeper_user_id = ?
            OR s.mobile = ?
            OR (s.shopkeeper_user_id IS NULL AND (s.mobile = '09120000000' OR s.mobile = ''))
         ORDER BY dl.created_at_utc DESC, dl.rowid DESC`
      )
      .all(auth.user.id, mobile)
      .filter((r) => shopBelongsToShopkeeper(r, auth))
  }
  return rows.map((r) => hydrateDistribution(db, r))
}

export function getDistributionIfAllowed(db, auth, distId) {
  const row = db.prepare(`${BASE_DIST_SELECT} WHERE dl.id = ?`).get(distId)
  if (!row) return { found: false, allowed: false, item: null }
  const role = auth.user.accountType
  let allowed = false
  if (role === 'INTERNAL_OPS') {
    allowed = true
  } else if (role === 'WHOLESALE_OWNER') {
    allowed = Boolean(auth.wholesalerProfile && row.wholesaler_id === auth.wholesalerProfile.id)
  } else if (role === 'DRIVER') {
    syncDriversFromUsers(db)
    const mobile = normalizeMobile(auth.user.mobile)
    allowed = Boolean(
      (auth.driverProfile && row.current_driver_id === auth.driverProfile.id) ||
        (row.driver_user_id && row.driver_user_id === auth.user.id) ||
        (row.driver_mobile && normalizeMobile(row.driver_mobile) === mobile)
    )
  } else if (role === 'SHOPKEEPER') {
    const shopRow = db.prepare('SELECT shopkeeper_user_id, shop_name, mobile FROM shops WHERE id = ?').get(row.shop_id)
    allowed = shopBelongsToShopkeeper(shopRow, auth)
  }
  if (!allowed) return { found: true, allowed: false, item: null }
  return { found: true, allowed: true, item: hydrateDistribution(db, row), rawRow: row }
}

const BASE_CHEQUE_SELECT = `
  SELECT c.*,
         wp.business_name AS wholesaler_name,
         s.shop_name AS shop_name,
         s.mobile AS shop_mobile,
         s.shopkeeper_user_id AS shopkeeper_user_id
  FROM cheques c
  JOIN wholesaler_profiles wp ON wp.id = c.wholesaler_id
  JOIN shops s ON s.id = c.shop_id
`

export function getVisibleCheques(db, auth) {
  const role = auth.user.accountType
  if (role === 'DRIVER') return []
  let rows = []
  if (role === 'INTERNAL_OPS') {
    rows = db.prepare(`${BASE_CHEQUE_SELECT} ORDER BY c.created_at_utc DESC, c.rowid DESC`).all()
  } else if (role === 'WHOLESALE_OWNER') {
    if (!auth.wholesalerProfile) return []
    rows = db
      .prepare(`${BASE_CHEQUE_SELECT} WHERE c.wholesaler_id = ? ORDER BY c.created_at_utc DESC, c.rowid DESC`)
      .all(auth.wholesalerProfile.id)
  } else if (role === 'SHOPKEEPER') {
    const mobile = normalizeMobile(auth.user.mobile)
    rows = db
      .prepare(
        `${BASE_CHEQUE_SELECT}
         WHERE s.shopkeeper_user_id = ?
            OR s.mobile = ?
            OR (s.shopkeeper_user_id IS NULL AND (s.mobile = '09120000000' OR s.mobile = ''))
         ORDER BY c.created_at_utc DESC, c.rowid DESC`
      )
      .all(auth.user.id, mobile)
      .filter((r) => shopBelongsToShopkeeper(r, auth))
  }
  return rows.map((r) => hydrateCheque(db, r))
}

export function getChequeIfAllowed(db, auth, chequeId) {
  const role = auth.user.accountType
  if (role === 'DRIVER') return { found: true, allowed: false, item: null }
  const row = db.prepare(`${BASE_CHEQUE_SELECT} WHERE c.id = ?`).get(chequeId)
  if (!row) return { found: false, allowed: false, item: null }
  let allowed = false
  if (role === 'INTERNAL_OPS') {
    allowed = true
  } else if (role === 'WHOLESALE_OWNER') {
    allowed = Boolean(auth.wholesalerProfile && row.wholesaler_id === auth.wholesalerProfile.id)
  } else if (role === 'SHOPKEEPER') {
    allowed = shopBelongsToShopkeeper(
      { shopkeeper_user_id: row.shopkeeper_user_id, shop_name: row.shop_name, mobile: row.shop_mobile },
      auth
    )
  }
  if (!allowed) return { found: true, allowed: false, item: null }
  return { found: true, allowed: true, item: hydrateCheque(db, row), rawRow: row }
}

export function getVisibleShops(db, auth) {
  const role = auth.user.accountType
  let rows = []
  if (role === 'INTERNAL_OPS') {
    rows = db.prepare(`SELECT * FROM shops ORDER BY created_at_utc DESC, rowid ASC`).all()
  } else if (role === 'WHOLESALE_OWNER') {
    if (!auth.wholesalerProfile) return []
    const existingShops = db
      .prepare(`SELECT * FROM shops WHERE wholesaler_id = ? ORDER BY created_at_utc DESC, rowid ASC`)
      .all(auth.wholesalerProfile.id)
    const mappedExisting = existingShops.map((s) => ({
      id: s.id,
      userId: s.shopkeeper_user_id || null,
      name: s.shop_name,
      ownerName: s.owner_name,
      mobile: s.mobile,
      address: s.address,
      receivingHours: s.receiving_hours || '',
    }))

    const activeShopUsers = db
      .prepare(
        `SELECT id, full_name, mobile
         FROM users
         WHERE primary_role_code = 'SHOPKEEPER' AND status = 'ACTIVE'
         ORDER BY rowid ASC`
      )
      .all()

    for (const u of activeShopUsers) {
      const mob = normalizeMobile(u.mobile)
      const nameNorm = normalizeSearch(u.full_name)
      const alreadyPresent = mappedExisting.some(
        (s) =>
          s.userId === u.id ||
          (s.mobile && normalizeMobile(s.mobile) === mob) ||
          normalizeSearch(s.name) === nameNorm
      )
      if (!alreadyPresent) {
        mappedExisting.push({
          id: `user_shop_${u.id}`,
          userId: u.id,
          name: u.full_name,
          ownerName: u.full_name,
          mobile: mob,
          address: 'ثبت‌شده در سامانه بارینو',
          receivingHours: '',
        })
      }
    }
    return mappedExisting
  } else if (role === 'DRIVER') {
    syncDriversFromUsers(db)
    const mobile = normalizeMobile(auth.user.mobile)
    const drvId = auth.driverProfile ? auth.driverProfile.id : '__none__'
    rows = db
      .prepare(
        `SELECT DISTINCT s.* FROM shops s
         JOIN delivery_lists dl ON dl.shop_id = s.id
         LEFT JOIN driver_profiles dp ON dp.id = dl.current_driver_id
         WHERE dl.current_driver_id = ? OR dp.user_id = ? OR dp.mobile = ?`
      )
      .all(drvId, auth.user.id, mobile)
  } else if (role === 'SHOPKEEPER') {
    const mobile = normalizeMobile(auth.user.mobile)
    rows = db
      .prepare(
        `SELECT * FROM shops
         WHERE shopkeeper_user_id = ?
            OR mobile = ?
            OR (shopkeeper_user_id IS NULL AND (mobile = '09120000000' OR mobile = ''))`
      )
      .all(auth.user.id, mobile)
      .filter((r) => shopBelongsToShopkeeper(r, auth))
  }
  return rows.map((s) => ({
    id: s.id,
    userId: s.shopkeeper_user_id || null,
    name: s.shop_name,
    ownerName: s.owner_name,
    mobile: s.mobile,
    address: s.address,
    receivingHours: s.receiving_hours || '',
  }))
}

export function getVisibleDrivers(db, auth) {
  const role = auth.user.accountType
  if (role === 'SHOPKEEPER') return []
  syncDriversFromUsers(db)

  let rows = []
  if (role === 'INTERNAL_OPS') {
    rows = db
      .prepare(
        `SELECT dp.*
         FROM driver_profiles dp
         LEFT JOIN users u ON u.id = dp.user_id
         WHERE u.id IS NULL OR u.status = 'ACTIVE'
         ORDER BY dp.created_at_utc DESC, dp.rowid ASC`
      )
      .all()
  } else if (role === 'WHOLESALE_OWNER') {
    if (!auth.wholesalerProfile) return []
    rows = db
      .prepare(
        `SELECT dp.*
         FROM driver_profiles dp
         LEFT JOIN users u ON u.id = dp.user_id
         WHERE (dp.wholesaler_id = ? OR dp.wholesaler_id IS NULL)
           AND dp.availability_status != 'SUSPENDED'
           AND (u.id IS NULL OR u.status = 'ACTIVE')
         ORDER BY dp.rowid ASC`
      )
      .all(auth.wholesalerProfile.id)
  } else if (role === 'DRIVER') {
    const mobile = normalizeMobile(auth.user.mobile)
    rows = db
      .prepare(`SELECT * FROM driver_profiles WHERE user_id = ? OR mobile = ?`)
      .all(auth.user.id, mobile)
  }
  return rows.map((d) => ({
    id: d.id,
    userId: d.user_id,
    name: d.display_name,
    mobile: d.mobile,
    vehicle: d.vehicle_type,
    plate: d.plate_number,
    capacityLabel: d.capacity_label,
    kycStatus: d.kyc_status,
    status: d.availability_status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
  }))
}

export function getVisibleProducts(db, auth) {
  if (auth.user.accountType !== 'WHOLESALE_OWNER' || !auth.wholesalerProfile) return []
  return db
    .prepare(`SELECT id, name, unit, default_unit_price_irr FROM products WHERE wholesaler_id = ? AND is_active = 1 ORDER BY rowid ASC`)
    .all(auth.wholesalerProfile.id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit,
      unitPrice: p.default_unit_price_irr,
    }))
}
