const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Converts Persian and Arabic-Indic digits to Latin digits. */
export function toEnDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
}

/** Converts Latin digits to Persian digits for display. */
export function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit)
}

/** Keeps only Latin digits after normalizing Persian and Arabic forms. */
export function onlyDigits(value: string): string {
  return toEnDigits(value).replace(/\D/g, '')
}
