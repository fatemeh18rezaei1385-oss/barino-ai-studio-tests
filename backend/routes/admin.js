import express from 'express'
import { ROLE_LABELS, requireAuth, requireRoles, writeAuditLog } from '../rbac.js'

export function createAdminRouter({ db }) {
  const router = express.Router()

  // Strictly isolated to INTERNAL_OPS: DRIVER, SHOPKEEPER, and WHOLESALE_OWNER receive 403 Forbidden
  router.use(requireAuth, requireRoles(db, 'INTERNAL_OPS'))

  router.get('/overview', (_req, res) => {
    const usersCount = db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get().cnt
    const distsCount = db.prepare(`SELECT COUNT(*) AS cnt FROM delivery_lists`).get().cnt
    const chequesCount = db.prepare(`SELECT COUNT(*) AS cnt FROM cheques`).get().cnt
    const pendingKycCount = db
      .prepare(`SELECT COUNT(*) AS cnt FROM driver_profiles WHERE kyc_status IN ('PENDING','UNDER_REVIEW')`)
      .get().cnt

    return res.json({
      usersCount,
      distributionsCount: distsCount,
      chequesCount,
      pendingKycCount,
    })
  })

  router.get('/users', (_req, res) => {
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
  })

  router.get('/audit-logs', (req, res) => {
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50))
    const rows = db
      .prepare(
        `SELECT id, actor_user_id, actor_role_code, action_code, entity_type, entity_id, metadata_json, occurred_at_utc
         FROM audit_logs ORDER BY occurred_at_utc DESC, rowid DESC LIMIT ?`
      )
      .all(limit)
    return res.json({ auditLogs: rows })
  })

  router.patch('/drivers/:id/kyc', (req, res) => {
    const kycStatus = String((req.body || {}).kycStatus || '').trim()
    if (!['PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED'].includes(kycStatus)) {
      return res.status(400).json({ error: 'INVALID_KYC_STATUS', message: 'وضعیت KYC نامعتبر است.' })
    }
    const drv = db.prepare(`SELECT id FROM driver_profiles WHERE id = ?`).get(req.params.id)
    if (!drv) return res.status(404).json({ error: 'NOT_FOUND', message: 'راننده یافت نشد.' })

    db.prepare(`UPDATE driver_profiles SET kyc_status = ? WHERE id = ?`).run(kycStatus, req.params.id)
    writeAuditLog(db, {
      actorUserId: req.auth.user.id,
      actorRoleCode: req.auth.user.accountType,
      actionCode: 'ADMIN_DRIVER_KYC_UPDATED',
      entityType: 'driver_profiles',
      entityId: req.params.id,
      metadata: { kycStatus },
      ipAddress: req.ip,
    })
    return res.json({ ok: true, driverId: req.params.id, kycStatus })
  })

  return router
}
