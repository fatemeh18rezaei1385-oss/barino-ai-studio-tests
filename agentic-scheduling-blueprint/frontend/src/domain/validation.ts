import { onlyDigits, toEnDigits, toFaDigits } from './digits'

export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 72
export const OTP_LENGTH = 6
export const NAME_MIN_LENGTH = 3
export const NAME_MAX_LENGTH = 80

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const NAME_PATTERN = /^[\p{L}\u200c\s'’-]+$/u

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'passw0rd',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyuiop',
  'iloveyou',
  'admin123',
  'welcome123',
  'barino123',
])

/**
 * Normalizes Iranian mobile numbers to the canonical 09xxxxxxxxx form.
 * Accepts Persian/Arabic digits, spaces, dashes, parentheses, +98 and 0098.
 */
export function normalizeMobile(value: string): string {
  let digits = onlyDigits(value)

  if (digits.startsWith('0098')) {
    digits = digits.slice(4)
  } else if (digits.startsWith('98') && digits.length === 12) {
    digits = digits.slice(2)
  }

  if (digits.length === 10 && digits.startsWith('9')) {
    digits = `0${digits}`
  }

  return digits
}

export function isValidMobile(value: string): boolean {
  const mobile = normalizeMobile(value)
  return /^09\d{9}$/.test(mobile) && !/^(\d)\1{10}$/.test(mobile)
}

export function validateMobile(value: string): string | null {
  if (!value.trim()) {
    return 'شماره موبایل را وارد کنید.'
  }
  if (!isValidMobile(value)) {
    return 'شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۱۲۳۴۵۶۷'
  }
  return null
}

export function validateFullName(value: string): string | null {
  const name = value.trim().replace(/\s+/g, ' ')
  if (!name) {
    return 'نام و نام خانوادگی را وارد کنید.'
  }
  if (name.length < NAME_MIN_LENGTH) {
    return 'نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد.'
  }
  if (name.length > NAME_MAX_LENGTH) {
    return 'نام و نام خانوادگی نمی‌تواند بیش از ۸۰ کاراکتر باشد.'
  }
  if (!NAME_PATTERN.test(name)) {
    return 'نام و نام خانوادگی نباید شامل رقم یا نماد باشد.'
  }
  return null
}

export function validateEmail(value: string): string | null {
  const email = value.trim()
  if (!email) {
    return null
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return 'ایمیل معتبر نیست.'
  }
  return null
}

export function hasLetter(value: string): boolean {
  return /[A-Za-z\u0600-\u06FF]/.test(value)
}

export function hasDigit(value: string): boolean {
  return /\d/.test(value)
}

export function validatePassword(value: string): string | null {
  if (!value) {
    return 'رمز عبور را وارد کنید.'
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    return 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
  }
  if (value.length > MAX_PASSWORD_LENGTH) {
    return 'رمز عبور نمی‌تواند بیش از ۷۲ کاراکتر باشد.'
  }
  if (!hasLetter(value) || !hasDigit(value)) {
    return 'رمز عبور باید شامل حرف و رقم باشد.'
  }
  if (COMMON_PASSWORDS.has(value.toLowerCase())) {
    return 'این رمز عبور رایج و ناامن است. رمز دیگری انتخاب کنید.'
  }
  return null
}

export function validatePasswordConfirmation(password: string, confirmation: string): string | null {
  if (!confirmation) {
    return 'تکرار رمز عبور را وارد کنید.'
  }
  if (password !== confirmation) {
    return 'تکرار رمز عبور مطابقت ندارد.'
  }
  return null
}

export function validateOtp(value: string): string | null {
  const code = toEnDigits(value).trim()
  if (!code) {
    return 'کد تأیید را وارد کنید.'
  }
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) {
    return `کد تأیید باید ${toFaDigits(OTP_LENGTH)} رقم باشد.`
  }
  return null
}

export type PasswordStrengthLabel = 'weak' | 'medium' | 'strong'

export interface PasswordStrength {
  score: number
  label: PasswordStrengthLabel
  labelFa: string
}

export function passwordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: 'weak', labelFa: 'ضعیف' }
  }

  let score = 0
  if (password.length >= MIN_PASSWORD_LENGTH) score += 1
  if (password.length >= 12) score += 1
  if (hasLetter(password) && hasDigit(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1

  const lowered = password.toLowerCase()
  const isRepetitive = /(.)\1{3,}/.test(password) || COMMON_PASSWORDS.has(lowered)
  if (isRepetitive) score = Math.min(score, 1)

  const capped = Math.min(score, 4)
  if (capped <= 1) {
    return { score: capped, label: 'weak', labelFa: 'ضعیف' }
  }
  if (capped <= 3) {
    return { score: capped, label: 'medium', labelFa: 'متوسط' }
  }
  return { score: capped, label: 'strong', labelFa: 'قوی' }
}

/** Returns a masked mobile suitable for display, e.g. ۰۹۱۲***۴۵۶۷. */
export function maskMobile(value: string): string {
  const mobile = normalizeMobile(value)
  if (mobile.length !== 11) {
    return toFaDigits(value)
  }
  return `${toFaDigits(mobile.slice(0, 4))}***${toFaDigits(mobile.slice(7))}`
}

/** Formats a remaining-seconds value as mm:ss using Persian digits. */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return toFaDigits(`${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`)
}
