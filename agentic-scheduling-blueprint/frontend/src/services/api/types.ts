export type AccountType = 'SHIPPER' | 'CARRIER'
export type AccountStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED'
export type CarrierKycStatus = 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED'

export interface AuthUser {
  id: string
  fullName: string
  mobile: string
  email: string | null
  accountType: AccountType
  status: AccountStatus
  carrierKycStatus: CarrierKycStatus | null
}

export interface RegisterInput {
  accountType: AccountType
  fullName: string
  mobile: string
  email: string
  password: string
  acceptedTermsVersion: string
}

export interface LoginInput {
  mobile: string
  password: string
  rememberMe: boolean
}

export interface OtpChallenge {
  challengeId: string
  maskedMobile: string
  expiresIn: number
  resendAfter: number
  demoCode?: string
}

export interface AuthApi {
  readonly mode: 'mock' | 'http'
  register(input: RegisterInput): Promise<OtpChallenge>
  requestOtp(mobile: string): Promise<OtpChallenge>
  verifyOtp(challengeId: string, code: string): Promise<AuthUser>
  login(input: LoginInput): Promise<AuthUser>
  logout(): Promise<void>
  me(): Promise<AuthUser | null>
}
