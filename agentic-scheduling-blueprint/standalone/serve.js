/*
 * Optional zero-dependency static server for the Barino standalone demo.
 *
 * You do not need this file: the HTML pages also work when opened directly.
 * Some browsers restrict localStorage on file:// URLs, so a local server is a
 * convenient fallback.
 *
 * Usage:
 *   node serve.js            # http://127.0.0.1:4173
 *   node serve.js 8080       # custom port
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const port = Number(process.argv[2] || 4173)

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.json': 'application/json; charset=utf-8',
}

const server = http.createServer((request, response) => {
  let pathname = '/'

  try {
    pathname = decodeURIComponent((request.url || '/').split('?')[0])
  } catch {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('bad request')
    return
  }

  if (pathname === '/') {
    pathname = '/index.html'
  }

  const target = path.resolve(root, '.' + pathname)
  const relative = path.relative(root, target)

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('forbidden')
    return
  }

  fs.readFile(target, (error, data) => {
    if (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('not found')
      return
    }

    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(target).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    response.end(data)
  })
})

server.listen(port, '127.0.0.1', () => {
  console.log('Barino demo: http://127.0.0.1:' + port + '/login.html')
  console.log('Press Ctrl+C to stop.')
})
