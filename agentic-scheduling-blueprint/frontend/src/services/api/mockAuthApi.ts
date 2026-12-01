import { normalizeMobile, maskMobile } from '@/domain/validation'
import { ApiError } from './errors'
import type {
  AuthApi,
  AuthUser,
  LoginInput,
  OtpChallenge,
  RegisterInput,
} from './types'

/**
 * Development-only authentication adapter.
 *
 * It exists so the login/registration journeys can be exercised without a
 * backend. It is NOT a security implementation: passwords live in
 * sessionStorage, and the OTP is fixed. Never enable `VITE_API_MODE=mock` in a
 * deployed environment.
 */

interface MockAccount extends AuthUser {
  password: string
  failedAttempts: number
  lockedUntil: number | null
}

interface MockChallenge {
  id: string
  mobile: string
  code: string
  expiresAt: number
  attemptsLeft: number
}

interface MockState {
  accounts: MockAccount[]
  sessionUserId: string | null
}

const STORAGE_KEY = 'barino.mock.auth.v1'
const MAX_ATTEMPTS = 5
const LOCK_MINUTES = 15
const OTP_TTL_SECONDS = 120
const RESEND_SECONDS = 60

export const DEMO_OTP_CODE = '123456'
export const DEMO_MOBILE = '09121234567'
export const DEMO_PASSWORD = 'Barino@1404'

function seedState(): MockState {
  return {
    accounts: [
      {
        id: 'usr_demo_shipper',
        fullName: 'سارا محمدی',
        mobile: DEMO_MOBILE,
        email: 'sara@barino.ir',
        accountType: 'SHIPPER',
        status: 'ACTIVE',
        carrierKycStatus: null,
        password: DEMO_PASSWORD,
        failedAttempts: 0,
        lockedUntil: null,
      },
      {
        id: 'usr_demo_carrier',
        fullName: 'رضا کریمی',
        mobile: '09351234567',
        email: null,
        accountType: 'CARRIER',
        status: 'ACTIVE',
        carrierKycStatus: 'APPROVED',
        password: DEMO_PASSWORD,
        failedAttempts: 0,
        lockedUntil: null,
      },
    ],
    sessionUserId: null,
  }
}

function readState(): MockState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return seedState()
    }
    const parsed = JSON.parse(raw) as MockState
    if (!Array.isArray(parsed.accounts)) {
      return seedState()
    }
    return parsed
  } catch {
    return seedState()
  }
}

function saveState(state: MockState): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage may be unavailable (private mode); the in-memory state still works.
  }
}

function toPublicUser(account: MockAccount): AuthUser {
  return {
    id: account.id,
    fullName: account.fullName,
    mobile: account.mobile,
    email: account.email,
    accountType: account.accountType,
    status: account.status,
    carrierKycStatus: account.carrierKycStatus,
  }
}

function retryAfterSeconds(until: number, now: number): number {
  return Math.max(1, Math.ceil((until - now) / 1000))
}

function createId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}${random}`
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export interface MockAuthOptions {
  delayMs?: number
}

export function createMockAuthApi(options: MockAuthOptions = {}): AuthApi {
  const envDelay = Number(import.meta.env.VITE_MOCK_DELAY_MS ?? '350')
  const delayMs = options.delayMs ?? (Number.isFinite(envDelay) ? envDelay : 350)

  const challenges = new Map<string, MockChallenge>()

  const issueChallenge = (mobile: string): OtpChallenge => {
    const challenge: MockChallenge = {
      id: createId('otp'),
      mobile,
      code: DEMO_OTP_CODE,
      expiresAt: Date.now() + OTP_TTL_SECONDS * 1000,
      attemptsLeft: MAX_ATTEMPTS,
    }
    challenges.set(challenge.id, challenge)
    return {
      challengeId: challenge.id,
      maskedMobile: maskMobile(mobile),
      expiresIn: OTP_TTL_SECONDS,
      resendAfter: RESEND_SECONDS,
      demoCode: DEMO_OTP_CODE,
    }
  }

  const findAccount = (state: MockState, mobile: string): MockAccount | undefined =>
    state.accounts.find((account) => account.mobile === mobile)

  return {
    mode: 'mock',

    async register(input: RegisterInput): Promise<OtpChallenge> {
      await sleep(delayMs)
      const mobile = normalizeMobile(input.mobile)
      const state = readState()

      if (findAccount(state, mobile)) {
        throw new ApiError({
          code: 'MOBILE_ALREADY_REGISTERED',
          message: 'این شماره موبایل قبلاً ثبت شده است.',
          status: 409,
          fields: { mobile: 'این شماره قبلاً ثبت شده است.' },
        })
      }

      const account: MockAccount = {
        id: createId('usr'),
        fullName: input.fullName.trim().replace(/\s+/g, ' '),
        mobile,
        email: input.email.trim() || null,
        accountType: input.accountType,
        status: 'PENDING_VERIFICATION',
        carrierKycStatus: input.accountType === 'CARRIER' ? 'NOT_SUBMITTED' : null,
        password: input.password,
        failedAttempts: 0,
        lockedUntil: null,
      }

      state.accounts = [...state.accounts, account]
      saveState(state)
      return issueChallenge(mobile)
    },

    async requestOtp(mobileInput: string): Promise<OtpChallenge> {
      await sleep(delayMs)
      return issueChallenge(normalizeMobile(mobileInput))
    },

    async verifyOtp(challengeId: string, code: string): Promise<AuthUser> {
      await sleep(delayMs)
      const challenge = challenges.get(challengeId)

      if (!challenge || Date.now() > challenge.expiresAt) {
        challenges.delete(challengeId)
        throw new ApiError({
          code: 'OTP_EXPIRED',
          message: 'کد تأیید منقضی شده است. کد جدید دریافت کنید.',
          status: 410,
        })
      }

      if (challenge.attemptsLeft <= 0) {
        throw new ApiError({
          code: 'OTP_ATTEMPTS_EXCEEDED',
          message: 'تعداد تلاش‌ها بیش از حد مجاز است. کد جدید دریافت کنید.',
          status: 410,
        })
      }

      if (challenge.code !== code) {
        challenge.attemptsLeft -= 1
        if (challenge.attemptsLeft <= 0) {
          throw new ApiError({
            code: 'OTP_ATTEMPTS_EXCEEDED',
            message: 'تعداد تلاش‌ها بیش از حد مجاز است. کد جدید دریافت کنید.',
            status: 410,
          })
        }
        throw new ApiError({
          code: 'OTP_INVALID',
          message: 'کد واردشده صحیح نیست. دوباره بررسی کنید.',
          status: 422,
          fields: { code: 'کد واردشده صحیح نیست.' },
        })
      }

      const state = readState()
      const account = findAccount(state, challenge.mobile)
      if (!account) {
        throw new ApiError({
          code: 'INVALID_CREDENTIALS',
          message: 'حساب کاربری یافت نشد.',
          status: 401,
        })
      }

      challenges.delete(challengeId)
      account.status = 'ACTIVE'
      state.sessionUserId = account.id
      saveState(state)
      return toPublicUser(account)
    },

    async login(input: LoginInput): Promise<AuthUser> {
      await sleep(delayMs)
      const mobile = normalizeMobile(input.mobile)
      const state = readState()
      const account = findAccount(state, mobile)

      if (!account) {
        throw new ApiError({
          code: 'INVALID_CREDENTIALS',
          message: 'شماره موبایل یا رمز عبور نادرست است.',
          status: 401,
        })
      }

      const now = Date.now()
      if (account.lockedUntil && account.lockedUntil > now) {
        throw new ApiError({
          code: 'ACCOUNT_LOCKED',
          message: 'حساب شما موقتاً قفل شده است.',
          status: 423,
          retryAfter: retryAfterSeconds(account.lockedUntil, now),
        })
      }

      if (account.password !== input.password) {
        account.failedAttempts += 1
        if (account.failedAttempts >= MAX_ATTEMPTS) {
          account.failedAttempts = 0
          account.lockedUntil = now + LOCK_MINUTES * 60 * 1000
          saveState(state)
          throw new ApiError({
            code: 'ACCOUNT_LOCKED',
            message: 'حساب شما موقتاً قفل شده است.',
            status: 423,
            retryAfter: LOCK_MINUTES * 60,
          })
        }
        saveState(state)
        throw new ApiError({
          code: 'INVALID_CREDENTIALS',
          message: 'شماره موبایل یا رمز عبور نادرست است.',
          status: 401,
        })
      }

      if (account.status === 'PENDING_VERIFICATION') {
        throw new ApiError({
          code: 'ACCOUNT_NOT_VERIFIED',
          message: 'حساب شما هنوز تأیید نشده است.',
          status: 403,
        })
      }

      if (account.status === 'SUSPENDED') {
        throw new ApiError({
          code: 'ACCOUNT_SUSPENDED',
          message: 'این حساب توسط پشتیبانی معلق شده است.',
          status: 403,
        })
      }

      account.failedAttempts = 0
      account.lockedUntil = null
      state.sessionUserId = account.id
      saveState(state)
      return toPublicUser(account)
    },

    async logout(): Promise<void> {
      await sleep(Math.min(delayMs, 120))
      const state = readState()
      state.sessionUserId = null
      saveState(state)
    },

    async me(): Promise<AuthUser | null> {
      await sleep(Math.min(delayMs, 120))
      const state = readState()
      if (!state.sessionUserId) {
        return null
      }
      const account = state.accounts.find((item) => item.id === state.sessionUserId)
      if (!account || account.status !== 'ACTIVE') {
        return null
      }
      return toPublicUser(account)
    },
  }
}

/** Test helper: clears persisted mock accounts and sessions. */
export function resetMockAuth(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
