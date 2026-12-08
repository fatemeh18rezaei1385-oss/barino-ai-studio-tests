import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { requireAuth, requirePermission, requireRoles, writeAuditLog } from '../rbac.js'
import { generateId, isValidIranMobile, normalizeMobile, nowUtcIso, toIntIRR } from '../security.js'
import {
  getDistributionIfAllowed,
  getVisibleCheques,
  getVisibleDistributions,
  getVisibleDrivers,
  getVisibleProducts,
  getVisibleShops,
} from '../serializers.js'
import { suggestLeastLoadedDriver } from './distributions.js'

const MIME_BY_EXT = {
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

export function createDirectoryRouter({ db, evidenceDir }) {
  const router = express.Router()
  router.use(requireAuth)

  router.get('/workspace', (req, res) => {
    return res.json({
      user: req.auth.user,
      roles: req.auth.roles,
      permissions: req.auth.permissions,
      menuConfig: req.auth.menuConfig,
      shops: getVisibleShops(db, req.auth),
      products: getVisibleProducts(db, req.auth),
      drivers: getVisibleDrivers(db, req.auth),
      distributions: getVisibleDistributions(db, req.auth),
      cheques: getVisibleCheques(db, req.auth),
    })
  })

  router.get(
    '/dispatch/suggest',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'dist:assign'),
    (req, res) => {
      const whId = req.auth.wholesalerProfile ? req.auth.wholesalerProfile.id : '__none__'
      const suggestion = suggestLeastLoadedDriver(db, whId)
      return res.json({ suggestion })
    }
  )

  router.get('/shops', (req, res) => {
    return res.json({ shops: getVisibleShops(db, req.auth) })
  })

  router.post(
    '/shops',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'shop:manage'),
    (req, res) => {
      const wh = req.auth.wholesalerProfile
      if (!wh) return res.status(400).json({ error: 'NO_WHOLESALER_PROFILE', message: 'پروفایل عمده‌فروشی یافت نشد.' })
      const body = req.body || {}
      const shopName = String(body.name || '').trim()
      const ownerName = String(body.ownerName || shopName).trim()
      const mobile = normalizeMobile(body.mobile || '') || '09120000000'
      const address = String(body.address || '').trim() || 'نشانی ثبت‌شده در بارینو'
      if (shopName.length < 2) {
        return res.status(400).json({ error: 'INVALID_SHOP_NAME', message: 'نام فروشگاه معتبر نیست.' })
      }
      const id = generateId('shop')
      const now = nowUtcIso()
      db.prepare(
        `INSERT INTO shops (id, wholesaler_id, shopkeeper_user_id, shop_name, owner_name, mobile, address, created_at_utc)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`
      ).run(id, wh.id, shopName, ownerName, mobile, address, now)

      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'SHOP_CREATED',
        entityType: 'shops',
        entityId: id,
        ipAddress: req.ip,
      })

      return res.status(201).json({
        shop: { id, name: shopName, ownerName, mobile, address, receivingHours: '' },
      })
    }
  )

  router.get('/drivers', requireRoles(db, 'WHOLESALE_OWNER', 'DRIVER', 'INTERNAL_OPS'), (req, res) => {
    return res.json({ drivers: getVisibleDrivers(db, req.auth) })
  })

  router.post(
    '/drivers',
    requireRoles(db, 'WHOLESALE_OWNER'),
    requirePermission(db, 'driver:manage'),
    (req, res) => {
      const wh = req.auth.wholesalerProfile
      if (!wh) return res.status(400).json({ error: 'NO_WHOLESALER_PROFILE', message: 'پروفایل عمده‌فروشی یافت نشد.' })
      const body = req.body || {}
      const name = String(body.name || '').trim()
      const mobile = normalizeMobile(body.mobile || '')
      const vehicle = String(body.vehicle || 'خودروی باری').trim()
      const plate = String(body.plate || 'ثبت‌نشده').trim()
      const capacityLabel = String(body.capacityLabel || 'استاندارد').trim()

      if (name.length < 3 || !isValidIranMobile(mobile)) {
        return res.status(400).json({ error: 'INVALID_DRIVER', message: 'نام و شماره موبایل معتبر راننده الزامی است.' })
      }

      const id = generateId('drv')
      const now = nowUtcIso()
      db.prepare(
        `INSERT INTO driver_profiles (id, user_id, wholesaler_id, display_name, mobile, vehicle_type, plate_number, capacity_label, kyc_status, availability_status, created_at_utc)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'PENDING', 'AVAILABLE', ?)`
      ).run(id, wh.id, name, mobile, vehicle, plate, capacityLabel, now)

      writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorRoleCode: req.auth.user.accountType,
        actionCode: 'DRIVER_CREATED',
        entityType: 'driver_profiles',
        entityId: id,
        ipAddress: req.ip,
      })

      return res.status(201).json({
        driver: {
          id,
          userId: null,
          name,
          mobile,
          vehicle,
          plate,
          capacityLabel,
          kycStatus: 'PENDING',
          status: 'ACTIVE',
        },
      })
    }
  )

  router.get('/products', requireRoles(db, 'WHOLESALE_OWNER'), (req, res) => {
    return res.json({ products: getVisibleProducts(db, req.auth) })
  })

  router.post('/products', requireRoles(db, 'WHOLESALE_OWNER'), (req, res) => {
    const wh = req.auth.wholesalerProfile
    if (!wh) return res.status(400).json({ error: 'NO_WHOLESALER_PROFILE', message: 'پروفایل عمده‌فروشی یافت نشد.' })
    const body = req.body || {}
    const name = String(body.name || '').trim()
    const unit = String(body.unit || 'عدد').trim() || 'عدد'
    const unitPrice = toIntIRR(body.unitPrice)
    if (!name) return res.status(400).json({ error: 'INVALID_PRODUCT', message: 'نام کالا الزامی است.' })
    const id = generateId('prd')
    db.prepare(
      `INSERT INTO products (id, wholesaler_id, name, unit, default_unit_price_irr, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(id, wh.id, name, unit, unitPrice)
    return res.status(201).json({ product: { id, name, unit, unitPrice } })
  })

  router.get('/evidence/:proofId/:asset', requirePermission(db, 'pod:read'), (req, res) => {
    const { proofId, asset } = req.params
    if (!['signature', 'cargo', 'receipt'].includes(asset)) {
      return res.status(404).json({ error: 'NOT_FOUND', message: 'فایل یافت نشد.' })
    }

    const proof = db.prepare(`SELECT * FROM delivery_proofs WHERE id = ?`).get(proofId)
    if (!proof) return res.status(404).json({ error: 'NOT_FOUND', message: 'مدرک تحویل یافت نشد.' })

    const found = getDistributionIfAllowed(db, req.auth, proof.delivery_list_id)
    if (!found.found || !found.allowed) {
      return res.status(403).json({ error: 'FORBIDDEN', message: 'شما مجوز مشاهده این مدرک را ندارید.' })
    }

    const key =
      asset === 'signature'
        ? proof.signature_storage_key
        : asset === 'cargo'
          ? proof.cargo_photo_key
          : proof.receipt_photo_key

    if (!key) return res.status(404).json({ error: 'ASSET_MISSING', message: 'تصویر ثبت نشده است.' })

    const safeFile = path.basename(key)
    const baseDir = path.resolve(evidenceDir)
    const fullPath = path.resolve(baseDir, safeFile)
    if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'فایل شواهد یافت نشد.' })
    }

    const ext = path.extname(safeFile).toLowerCase()
    res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream')
    res.setHeader('Cache-Control', 'private, max-age=300')
    return res.sendFile(fullPath)
  })

  return router
}
