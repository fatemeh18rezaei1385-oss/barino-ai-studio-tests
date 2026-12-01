import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const port = Number(process.env.PORT || 3000)
const host = '0.0.0.0'
const staticDir = path.join(__dirname, 'agentic-scheduling-blueprint', 'standalone')

app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  next()
})

app.use(express.static(staticDir, { index: 'index.html' }))

app.get('/', (_req, res) => {
  res.sendFile(path.join(staticDir, 'index.html'))
})

app.listen(port, host, () => {
  console.log(`Barino server listening on http://${host}:${port}`)
})
