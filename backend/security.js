import crypto from 'node:crypto'

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

export function toEnDigits(value) {
  return String(value == null ? '' : value)
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
}

export function toFaDigits(value) {
  return String(value == null ? '' : value).replace(/[0-9]/g, (d) => FA_DIGITS.charAt(Number(d)))
}

export function normalizeSearch(value) {
  return toEnDigits(value)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[٬,]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function normalizeMobile(value) {
  let digits = toEnDigits(value).replace(/\D/g, '')
  if (digits.startsWith('0098')) digits = digits.slice(4)
  else if (digits.startsWith('98') && digits.length === 12) digits = digits.slice(2)
  if (digits.length === 10 && digits.charAt(0) === '9') digits = '0' + digits
  return digits
}

export function isValidIranMobile(value) {
  const mobile = normalizeMobile(value)
  return /^09\d{9}$/.test(mobile) && !/^(\d)\1{10}$/.test(mobile)
}

export function toIntIRR(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : 0
  }
  const cleaned = toEnDigits(value).replace(/[^\d]/g, '')
  if (!cleaned) return 0
  const parsed = Number.parseInt(cleaned, 10)
  return Number.isSafeInteger(parsed) ? parsed : 0
}

export function nowUtcIso() {
  return new Date().toISOString()
}

export function tehranDateParts(date = new Date()) {
  const fmtIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const tehranIso = fmtIso.format(date)

  let jalaliDate = '۱۴۰۵/۰۹/۱۱'
  let jalaliTime = '۰۰:۰۰'
  let monthKey = '۱۴۰۵/۰۹'
  try {
    jalaliDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
    const parts = jalaliDate.split('/')
    if (parts.length >= 2) monthKey = `${parts[0]}/${parts[1]}`
    jalaliTime = new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date)
  } catch {
    /* fallback */
  }
  return {
    tehranDate: tehranIso,
    jalaliDate,
    monthKey,
    jalaliLabel: `${jalaliDate} · ${jalaliTime}`,
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const salt = parts[1]
  const expectedHex = parts[2]
  const expectedBuf = Buffer.from(expectedHex, 'hex')
  const actualBuf = crypto.scryptSync(String(password), salt, expectedBuf.length)
  if (actualBuf.length !== expectedBuf.length) return false
  return crypto.timingSafeEqual(actualBuf, expectedBuf)
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex')
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url')
}

export function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

export function parseCookies(cookieHeader) {
  const map = Object.create(null)
  if (!cookieHeader || typeof cookieHeader !== 'string') return map
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=')
    if (idx === -1) return
    const key = pair.slice(0, idx).trim()
    const val = pair.slice(idx + 1).trim()
    if (!key) return
    try {
      map[key] = decodeURIComponent(val)
    } catch {
      map[key] = val
    }
  })
  return map
}

export function isHttpsRequest(req) {
  if (req.secure) return true
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase()
  return proto === 'https'
}

export function buildSessionCookie(name, value, req, maxAgeSeconds) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly']
  if (typeof maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`)
  }
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned')
  } else {
    parts.push('SameSite=Lax')
  }
  return parts.join('; ')
}

export function clearSessionCookieHeader(name, req) {
  return buildSessionCookie(name, '', req, 0)
}
