import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { initDatabase } from './backend/db.js'
import { attachAuthIfPresent } from './backend/rbac.js'
import { createAdminRouter } from './backend/routes/admin.js'
import { createAuthRouter } from './backend/routes/auth.js'
import { createChequesRouter } from './backend/routes/cheques.js'
import { createDirectoryRouter } from './backend/routes/directory.js'
import { createDistributionsRouter } from './backend/routes/distributions.js'
import { createUsersRouter } from './backend/routes/users.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const port = Number(process.env.PORT || 3001)
const host = '0.0.0.0'
const staticDir = path.join(__dirname, 'agentic-scheduling-blueprint', 'standalone')

const dbPath = path.resolve(__dirname, process.env.BARINO_DB_PATH || path.join('data', 'barino.sqlite'))
const evidenceDir = path.resolve(__dirname, process.env.BARINO_EVIDENCE_DIR || path.join('data', 'evidence'))

function buildApiRouter(ctx) {
  const api = express.Router()
  api.use(express.json({ limit: '8mb' }))
  api.use(attachAuthIfPresent(ctx.db))

  api.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'barino-api' })
  })

  api.use('/auth', createAuthRouter({ db: ctx.db }))
  api.use('/users', createUsersRouter({ db: ctx.db }))
  api.use('/admin', createAdminRouter({ db: ctx.db }))
  const distributionsRouter = createDistributionsRouter({ db: ctx.db, saveEvidenceAsset: ctx.saveEvidenceAsset })
  api.use('/distributions', distributionsRouter)
  api.use('/shipments', distributionsRouter)
  api.use('/cheques', createChequesRouter({ db: ctx.db }))
  api.use('/', createDirectoryRouter({ db: ctx.db, evidenceDir: ctx.evidenceDir }))

  api.use((_req, res) => {
    res.status(404).json({ error: 'API_ROUTE_NOT_FOUND', message: 'مسیر درخواست‌شده یافت نشد.' })
  })

  api.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'INVALID_JSON', message: 'فرمت بدنه درخواست نامعتبر است.' })
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'خطای داخلی سرور رخ داد.' })
  })

  return api
}

let dbContext = initDatabase({ dbPath, evidenceDir })
let activeApiRouter = buildApiRouter(dbContext)

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  const origin = req.headers.origin
  if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With')
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204)
    }
  }
  return next()
})

if (process.env.BARINO_E2E_ISOLATION === '1') {
  app.post('/api/v1/__test/reset', (_req, res) => {
    try {
      dbContext.db.close()
    } catch {
      /* already closed */
    }
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true })
    }
    fs.rmSync(evidenceDir, { recursive: true, force: true })
    dbContext = initDatabase({ dbPath, evidenceDir })
    activeApiRouter = buildApiRouter(dbContext)
    res.json({ ok: true })
  })
}

app.use('/api/v1', (req, res, next) => activeApiRouter(req, res, next))

app.use(express.static(staticDir, { index: 'index.html' }))

app.get('/', (_req, res) => {
  res.sendFile(path.join(staticDir, 'index.html'))
})

app.listen(port, host, () => {
  console.log(`Barino server listening on http://${host}:${port}`)
})
