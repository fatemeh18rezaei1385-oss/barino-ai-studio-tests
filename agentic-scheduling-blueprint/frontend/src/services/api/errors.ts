export interface ApiErrorOptions {
  code: string
  message: string
  status?: number
  fields?: Record<string, string>
  retryAfter?: number
}

/**
 * Normalized API failure. `code` is stable and safe to branch on; `message`
 * is user-facing Persian text returned by the API (or a local fallback).
 */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly fields: Record<string, string>
  readonly retryAfter?: number

  constructor({ code, message, status = 0, fields = {}, retryAfter }: ApiErrorOptions) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.fields = fields
    this.retryAfter = retryAfter
  }
}
