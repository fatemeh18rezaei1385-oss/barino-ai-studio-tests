/* ==========================================================================
   Barino — typed reference source for the dependency-free demo runtime
   --------------------------------------------------------------------------
   The HTML pages load `app.js`, which is the runnable 1:1 JavaScript port of
   this file. This file exists so the demo also ships as readable TypeScript
   without requiring `npm install` or a build step.

   If you change behaviour, update both files. A future build pipeline can
   compile this file with `tsc` and drop the hand-maintained `app.js`.

   SECURITY: this is a UI demo. Accounts live in localStorage, the OTP is
   fixed, and nothing is sent to a server. Never reuse this as a real
   authentication implementation.
   ========================================================================== */

/* ------------------------------------------------------------------- types */

type AccountType = 'SHIPPER' | 'CARRIER'
type AccountStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED'
type CarrierKycStatus = 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | null
type AlertVariant = 'error' | 'success' | 'warning' | 'info'
type StrengthLevel = 'weak' | 'medium' | 'strong'
type StorageKind = 'localStorage' | 'sessionStorage'

interface DemoAccount {
  id: string
  fullName: string
  mobile: string
  email: string
  accountType: AccountType
  status: AccountStatus
  carrierKycStatus: CarrierKycStatus
  password: string
  failedAttempts: number
  lockedUntil: number | null
  createdAt: number
}

interface SessionUser {
  id: string
  fullName: string
  mobile: string
  email: string | null
  accountType: AccountType
  status: AccountStatus
  carrierKycStatus: CarrierKycStatus
}

interface DemoSession {
  user: SessionUser
  signedInAt: number
  remember: boolean
}

interface PasswordAssessment {
  score: number
  level: StrengthLevel
  label: string
}

/* ------------------------------------------------------------------ config */

const ACCOUNTS_KEY = 'barino.demo.accounts.v1'
const SESSION_KEY = 'barino.demo.session.v1'
const DEMO_OTP = '123456'
const RESEND_SECONDS = 60
const MAX_OTP_ATTEMPTS = 5
const MAX_LOGIN_ATTEMPTS = 5
const LOCK_MINUTES = 15
const REQUEST_DELAY_MS = 550

/* ------------------------------------------------------------------- utils */

function $<T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document
): T | null {
  return root.querySelector<T>(selector)
}

function $$<T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document
): T[] {
  return Array.from(root.querySelectorAll<T>(selector))
}

function must<T extends Element>(selector: string, root: ParentNode = document): T {
  const element = $<T>(selector, root)
  if (!element) {
    throw new Error('Markup is missing a required element: ' + selector)
  }
  return element
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

function toEnDigits(value: string): string {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String(FA_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(AR_DIGITS.indexOf(digit)))
}

function toFaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => FA_DIGITS.charAt(Number(digit)))
}

function onlyDigits(value: string): string {
  return toEnDigits(value).replace(/\D/g, '')
}

function normalizeMobile(value: string): string {
  let digits = onlyDigits(value)

  if (digits.indexOf('0098') === 0) {
    digits = digits.slice(4)
  } else if (digits.indexOf('98') === 0 && digits.length === 12) {
    digits = digits.slice(2)
  }

  if (digits.length === 10 && digits.charAt(0) === '9') {
    digits = '0' + digits
  }

  return digits
}

function isValidMobile(value: string): boolean {
  const mobile = normalizeMobile(value)
  return /^09\d{9}$/.test(mobile) && !/(\d)\1{10}/.test(mobile)
}

function maskMobile(value: string): string {
  const mobile = normalizeMobile(value)
  if (mobile.length !== 11) {
    return toFaDigits(value)
  }
  return toFaDigits(mobile.slice(0, 4)) + '***' + toFaDigits(mobile.slice(7))
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return toFaDigits(('0' + minutes).slice(-2) + ':' + ('0' + seconds).slice(-2))
}

function hasLetter(value: string): boolean {
  return /[A-Za-z\u0600-\u06FF]/.test(value)
}

function hasDigit(value: string): boolean {
  return /\d/.test(value)
}

function passwordStrength(password: string): PasswordAssessment {
  if (!password) {
    return { score: 0, level: 'weak', label: 'ضعیف' }
  }

  let score = 0
  if (password.length >= 8) score += 1
  if (password.length >= 12) score += 1
  if (hasLetter(password) && hasDigit(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1

  if (/(.)\1{3,}/.test(password) || /^(password|12345678|qwerty123|admin123)$/i.test(password)) {
    score = Math.min(score, 1)
  }

  if (score <= 1) return { score, level: 'weak', label: 'ضعیف' }
  if (score <= 3) return { score, level: 'medium', label: 'متوسط' }
  return { score, level: 'strong', label: 'قوی' }
}

/* --------------------------------------------------------------- validation */

const NAME_PATTERN = /^[\p{L}\u200c\s'’-]+$/u

function validateName(value: string): string | null {
  const name = value.trim().replace(/\s+/g, ' ')
  if (!name) return 'نام و نام خانوادگی را وارد کنید.'
  if (name.length < 3) return 'نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد.'
  if (name.length > 80) return 'نام و نام خانوادگی نمی‌تواند بیش از ۸۰ کاراکتر باشد.'
  if (!NAME_PATTERN.test(name)) return 'نام و نام خانوادگی نباید شامل رقم یا نماد باشد.'
  return null
}

function validateMobileField(value: string): string | null {
  if (!value.trim()) return 'شماره موبایل را وارد کنید.'
  if (!isValidMobile(value)) return 'شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۱۲۳۴۵۶۷'
  return null
}

function validateEmail(value: string): string | null {
  const email = value.trim()
  if (!email) return null
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return 'ایمیل معتبر نیست.'
  }
  return null
}

function validatePassword(value: string): string | null {
  if (!value) return 'رمز عبور را وارد کنید.'
  if (value.length < 8) return 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
  if (value.length > 72) return 'رمز عبور نمی‌تواند بیش از ۷۲ کاراکتر باشد.'
  if (!hasLetter(value) || !hasDigit(value)) return 'رمز عبور باید شامل حرف و رقم باشد.'
  if (
    /^(password|password1|passw0rd|12345678|123456789|1234567890|qwerty123|iloveyou|admin123|welcome123|barino123)$/i.test(
      value
    )
  ) {
    return 'این رمز عبور رایج و ناامن است. رمز دیگری انتخاب کنید.'
  }
  return null
}

function validatePasswordConfirmation(password: string, confirmation: string): string | null {
  if (!confirmation) return 'تکرار رمز عبور را وارد کنید.'
  if (password !== confirmation) return 'تکرار رمز عبور مطابقت ندارد.'
  return null
}

function validateOtp(value: string): string | null {
  const code = toEnDigits(value).trim()
  if (!code) return 'کد تأیید را وارد کنید.'
  if (!/^\d{6}$/.test(code)) return 'کد تأیید باید ۶ رقم باشد.'
  return null
}

/* ------------------------------------------------------------------ storage */

function isStorageAvailable(kind: StorageKind): boolean {
  try {
    const storage: Storage = kind === 'localStorage' ? window.localStorage : window.sessionStorage
    const probe = '__barino_probe__'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

function seedAccounts(): DemoAccount[] {
  const now = Date.now()
  return [
    {
      id: 'usr_demo_shipper',
      fullName: 'سارا محمدی',
      mobile: '09121234567',
      email: 'sara@barino.ir',
      accountType: 'SHIPPER',
      status: 'ACTIVE',
      carrierKycStatus: null,
      password: 'Barino@1404',
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: now,
    },
    {
      id: 'usr_demo_carrier',
      fullName: 'رضا کریمی',
      mobile: '09351234567',
      email: '',
      accountType: 'CARRIER',
      status: 'ACTIVE',
      carrierKycStatus: 'APPROVED',
      password: 'Barino@1404',
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: now,
    },
  ]
}

function readAccounts(): DemoAccount[] {
  if (!isStorageAvailable('localStorage')) {
    return seedAccounts()
  }
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) {
      const seeded = seedAccounts()
      window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded))
      return seeded
    }
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as DemoAccount[]) : seedAccounts()
  } catch {
    return seedAccounts()
  }
}

function saveAccounts(accounts: DemoAccount[]): void {
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    /* storage unavailable — the demo still works in memory for this page */
  }
}

function publicUser(account: DemoAccount): SessionUser {
  return {
    id: account.id,
    fullName: account.fullName,
    mobile: account.mobile,
    email: account.email || null,
    accountType: account.accountType,
    status: account.status,
    carrierKycStatus: account.carrierKycStatus || null,
  }
}

function saveSession(payload: DemoSession, remember: boolean): void {
  const raw = JSON.stringify(payload)
  try {
    if (remember) {
      window.localStorage.setItem(SESSION_KEY, raw)
      window.sessionStorage.removeItem(SESSION_KEY)
    } else {
      window.sessionStorage.setItem(SESSION_KEY, raw)
      window.localStorage.removeItem(SESSION_KEY)
    }
  } catch {
    /* ignore storage failures */
  }
}

function readSession(): DemoSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(SESSION_KEY) || window.localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DemoSession
    if (!parsed || !parsed.user || !parsed.user.id) return null
    return parsed
  } catch {
    return null
  }
}

function clearSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY)
    window.localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------- ui helpers */

const ALERT_ICONS: Record<AlertVariant, string> = {
  error:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none"/></svg>',
  success:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.2l2.6 2.6 5.2-5.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warning:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3.5L21 20H3L12 3.5z" stroke-linejoin="round"/><path d="M12 9v5" stroke-linecap="round"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/></svg>',
  info:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>',
}

function showAlert(
  element: HTMLElement | null,
  variant: AlertVariant,
  content: string
): void {
  if (!element) return
  element.className = 'alert alert--' + variant
  element.innerHTML = ALERT_ICONS[variant] + '<div class="alert-content">' + content + '</div>'
  element.hidden = false
}

function hideAlert(element: HTMLElement | null): void {
  if (!element) return
  element.hidden = true
  element.innerHTML = ''
}

function setFieldError(fieldId: string, message: string | null): void {
  const input = document.getElementById(fieldId) as HTMLInputElement | null
  const error = document.getElementById(fieldId + '-error')
  const shell = document.getElementById(fieldId + '-shell')

  if (error) {
    if (message) {
      error.textContent = message
      error.hidden = false
    } else {
      error.textContent = ''
      error.hidden = true
    }
  }

  if (input) {
    if (message) {
      input.setAttribute('aria-invalid', 'true')
    } else {
      input.removeAttribute('aria-invalid')
    }

    const checkbox = input.closest('.checkbox')
    if (checkbox) {
      checkbox.classList.toggle('is-invalid', Boolean(message))
    }
  }

  if (shell) {
    shell.classList.toggle('is-invalid', Boolean(message))
  }
}

function clearAllErrors(form: HTMLFormElement): void {
  $$('.field-error', form).forEach((element) => {
    element.textContent = ''
    element.hidden = true
  })
  $$('.input-shell.is-invalid', form).forEach((element) => {
    element.classList.remove('is-invalid')
  })
  $$('[aria-invalid="true"]', form).forEach((element) => {
    element.removeAttribute('aria-invalid')
  })
  $$('.checkbox.is-invalid', form).forEach((element) => {
    element.classList.remove('is-invalid')
  })
}

function setBusy(
  button: HTMLButtonElement | null,
  busy: boolean,
  busyLabel?: string
): void {
  if (!button) return
  const label = $<HTMLElement>('.btn-label', button)

  if (busy) {
    if (label && !button.dataset.idleLabel) {
      button.dataset.idleLabel = label.textContent || ''
    }
    button.disabled = true
    button.setAttribute('aria-busy', 'true')
    if (label && busyLabel) label.textContent = busyLabel
  } else {
    button.disabled = false
    button.removeAttribute('aria-busy')
    if (label && button.dataset.idleLabel) label.textContent = button.dataset.idleLabel
  }
}

function setupPasswordToggles(): void {
  $$('.toggle-password').forEach((button) => {
    button.addEventListener('click', () => {
      const targetId = button.getAttribute('data-target')
      const input = targetId
        ? (document.getElementById(targetId) as HTMLInputElement | null)
        : null
      if (!input) return

      const show = input.type === 'password'
      input.type = show ? 'text' : 'password'
      button.setAttribute('aria-pressed', show ? 'true' : 'false')
      button.setAttribute('aria-label', show ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور')

      const eye = $('.icon-eye', button)
      const eyeOff = $('.icon-eye-off', button)
      if (eye) eye.hidden = show
      if (eyeOff) eyeOff.hidden = !show
    })
  })
}

function setupPlaceholderLinks(): void {
  $$<HTMLAnchorElement>('a[href="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault()
      const alertElement =
        document.getElementById('login-alert') ||
        document.getElementById('register-alert') ||
        document.getElementById('otp-alert')
      showAlert(
        alertElement,
        'info',
        '<strong>نسخه نمایشی</strong><p>این لینک در نسخه نهایی به صفحه قوانین یا سیاست حریم خصوصی متصل می‌شود.</p>'
      )
    })
  })
}

/* -------------------------------------------------------------- login page */

function initLogin(): void {
  const form = $<HTMLFormElement>('#login-form')
  if (!form) return

  const mobileInput = must<HTMLInputElement>('#login-mobile')
  const passwordInput = must<HTMLInputElement>('#login-password')
  const rememberInput = must<HTMLInputElement>('#remember-me')
  const submitButton = must<HTMLButtonElement>('#login-submit')
  const alertElement = $<HTMLElement>('#login-alert')
  let submitting = false

  mobileInput.addEventListener('input', () => {
    setFieldError('login-mobile', null)
  })

  passwordInput.addEventListener('input', () => {
    setFieldError('login-password', null)
  })

  const forgotButton = $<HTMLButtonElement>('#forgot-password')
  if (forgotButton) {
    forgotButton.addEventListener('click', () => {
      showAlert(
        alertElement,
        'info',
        '<strong>بازیابی رمز عبور</strong><p>در این نسخه نمایشی پیامک بازیابی ارسال نمی‌شود. برای ادامه از حساب نمونه استفاده کنید.</p>'
      )
    })
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (submitting) return

    hideAlert(alertElement)
    clearAllErrors(form)

    const mobileError = validateMobileField(mobileInput.value)
    const passwordError = passwordInput.value ? null : 'رمز عبور را وارد کنید.'

    setFieldError('login-mobile', mobileError)
    setFieldError('login-password', passwordError)

    if (mobileError) {
      mobileInput.focus()
      return
    }
    if (passwordError) {
      passwordInput.focus()
      return
    }

    submitting = true
    setBusy(submitButton, true, 'در حال ورود…')

    wait(REQUEST_DELAY_MS)
      .then(() => {
        const mobile = normalizeMobile(mobileInput.value)
        const accounts = readAccounts()
        const account = accounts.find((item) => item.mobile === mobile) ?? null
        const now = Date.now()

        if (account && account.lockedUntil && account.lockedUntil > now) {
          const minutes = Math.ceil((account.lockedUntil - now) / 60000)
          showAlert(
            alertElement,
            'error',
            '<strong>حساب موقتاً قفل است</strong><p>برای امنیت حساب، ورود تا ' +
              toFaDigits(minutes) +
              ' دقیقه دیگر ممکن نیست.</p>'
          )
          return
        }

        if (!account || account.password !== passwordInput.value) {
          if (account) {
            account.failedAttempts = (account.failedAttempts || 0) + 1
            if (account.failedAttempts >= MAX_LOGIN_ATTEMPTS) {
              account.failedAttempts = 0
              account.lockedUntil = now + LOCK_MINUTES * 60 * 1000
              saveAccounts(accounts)
              showAlert(
                alertElement,
                'error',
                '<strong>حساب موقتاً قفل شد</strong><p>پنج تلاش ناموفق ثبت شد. ' +
                  toFaDigits(LOCK_MINUTES) +
                  ' دقیقه دیگر دوباره تلاش کنید.</p>'
              )
            } else {
              saveAccounts(accounts)
              showAlert(
                alertElement,
                'error',
                '<strong>ورود ناموفق</strong><p>شماره موبایل یا رمز عبور نادرست است.</p>'
              )
            }
          } else {
            showAlert(
              alertElement,
              'error',
              '<strong>ورود ناموفق</strong><p>شماره موبایل یا رمز عبور نادرست است.</p>'
            )
          }

          passwordInput.value = ''
          passwordInput.focus()
          return
        }

        if (account.status === 'PENDING_VERIFICATION') {
          showAlert(
            alertElement,
            'warning',
            '<strong>شماره موبایل تأیید نشده است</strong><p>برای فعال‌سازی حساب، کد تأیید را دریافت کنید. ' +
              '<a href="register.html?verify=' +
              encodeURIComponent(account.mobile) +
              '">دریافت کد تأیید</a></p>'
          )
          return
        }

        if (account.status === 'SUSPENDED') {
          showAlert(
            alertElement,
            'error',
            '<strong>حساب معلق است</strong><p>این حساب توسط پشتیبانی معلق شده است. با پشتیبانی بارینو تماس بگیرید.</p>'
          )
          return
        }

        account.failedAttempts = 0
        account.lockedUntil = null
        saveAccounts(accounts)

        saveSession(
          {
            user: publicUser(account),
            signedInAt: now,
            remember: Boolean(rememberInput.checked),
          },
          Boolean(rememberInput.checked)
        )

        window.location.href = 'dashboard.html'
      })
      .catch(() => {
        showAlert(
          alertElement,
          'error',
          '<strong>ارتباط برقرار نشد</strong><p>مشکلی پیش آمد. لطفاً دوباره تلاش کنید.</p>'
        )
      })
      .finally(() => {
        submitting = false
        setBusy(submitButton, false)
      })
  })
}

/* ----------------------------------------------------------- register page */

function initRegister(): void {
  const registerForm = $<HTMLFormElement>('#register-form')
  if (!registerForm) return

  const registerStep = must<HTMLElement>('#register-step')
  const otpStep = must<HTMLElement>('#otp-step')
  const registerAlert = $<HTMLElement>('#register-alert')
  const otpAlert = $<HTMLElement>('#otp-alert')
  const otpError = $<HTMLElement>('#otp-error')
  const nameInput = must<HTMLInputElement>('#register-name')
  const mobileInput = must<HTMLInputElement>('#register-mobile')
  const emailInput = must<HTMLInputElement>('#register-email')
  const passwordInput = must<HTMLInputElement>('#register-password')
  const confirmInput = must<HTMLInputElement>('#register-confirm')
  const termsInput = must<HTMLInputElement>('#register-terms')
  const submitButton = must<HTMLButtonElement>('#register-submit')
  const strengthBox = must<HTMLElement>('#password-strength')
  const strengthLabel = $<HTMLElement>('.strength-label', strengthBox)
  const otpInputs = $$<HTMLInputElement>('#otp-inputs input')
  const otpMobileLabel = must<HTMLElement>('#otp-mobile')
  const otpSubmit = must<HTMLButtonElement>('#otp-submit')
  const otpResend = must<HTMLButtonElement>('#otp-resend')
  const otpCountdown = $<HTMLElement>('#otp-countdown')
  const otpEdit = $<HTMLButtonElement>('#otp-edit-mobile')

  let pendingMobile: string | null = null
  let otpAttempts = 0
  let timer: number | null = null
  let remaining = 0
  let submitting = false
  let verifying = false

  function setStrength(password: string): void {
    const result = passwordStrength(password)
    strengthBox.setAttribute('data-level', result.level)
    if (strengthLabel) strengthLabel.textContent = result.label
  }

  function clearOtpError(): void {
    if (otpError) {
      otpError.textContent = ''
      otpError.hidden = true
    }
    otpInputs.forEach((input) => {
      input.classList.remove('is-invalid')
      input.removeAttribute('aria-invalid')
    })
  }

  function setOtpError(message: string): void {
    if (otpError) {
      otpError.textContent = message
      otpError.hidden = false
    }
    otpInputs.forEach((input) => {
      input.classList.add('is-invalid')
      input.setAttribute('aria-invalid', 'true')
    })
  }

  function otpCode(): string {
    return otpInputs.map((input) => input.value).join('')
  }

  function clearOtpInputs(): void {
    otpInputs.forEach((input) => {
      input.value = ''
      input.disabled = false
    })
    clearOtpError()
  }

  function stopCountdown(): void {
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  }

  function startCountdown(): void {
    stopCountdown()
    remaining = RESEND_SECONDS
    otpResend.disabled = true
    if (otpCountdown) {
      otpCountdown.hidden = false
      otpCountdown.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)
    }

    timer = window.setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        stopCountdown()
        otpResend.disabled = false
        if (otpCountdown) otpCountdown.textContent = 'کد را دریافت نکرده‌اید؟'
        return
      }
      if (otpCountdown) {
        otpCountdown.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)
      }
    }, 1000)
  }

  function focusOtp(index: number): void {
    const target = otpInputs[Math.max(0, Math.min(otpInputs.length - 1, index))]
    if (target) target.focus()
  }

  function showOtpStep(mobile: string): void {
    pendingMobile = mobile
    otpAttempts = 0
    otpMobileLabel.textContent = maskMobile(mobile)
    clearOtpInputs()
    hideAlert(otpAlert)
    otpSubmit.disabled = false
    registerStep.hidden = true
    otpStep.hidden = false
    startCountdown()
    window.setTimeout(() => {
      focusOtp(0)
    }, 60)
  }

  function showFormStep(): void {
    stopCountdown()
    pendingMobile = null
    otpAttempts = 0
    clearOtpInputs()
    otpStep.hidden = true
    registerStep.hidden = false
    hideAlert(registerAlert)
    window.setTimeout(() => {
      mobileInput.focus()
    }, 40)
  }

  /* OTP boxes */

  otpInputs.forEach((input, index) => {
    input.addEventListener('input', () => {
      const digit = onlyDigits(input.value).slice(-1)
      input.value = digit
      clearOtpError()
      if (digit) focusOtp(index + 1)
    })

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace') {
        if (!input.value && index > 0) {
          event.preventDefault()
          otpInputs[index - 1].value = ''
          focusOtp(index - 1)
          clearOtpError()
        }
        return
      }
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault()
        focusOtp(index - 1)
      }
      if (event.key === 'ArrowRight' && index < otpInputs.length - 1) {
        event.preventDefault()
        focusOtp(index + 1)
      }
    })

    input.addEventListener('paste', (event) => {
      const clipboard = event.clipboardData
      if (!clipboard) return
      const digits = onlyDigits(clipboard.getData('text')).slice(0, otpInputs.length)
      if (!digits) return
      event.preventDefault()
      otpInputs.forEach((box, boxIndex) => {
        box.value = digits.charAt(boxIndex) || ''
      })
      clearOtpError()
      focusOtp(Math.min(digits.length, otpInputs.length - 1))
    })
  })

  otpResend.addEventListener('click', () => {
    if (!pendingMobile) return
    otpAttempts = 0
    otpSubmit.disabled = false
    clearOtpInputs()
    startCountdown()
    showAlert(
      otpAlert,
      'success',
      '<strong>کد جدید ارسال شد</strong><p>در حالت نمایشی، کد تأیید <code>123456</code> است.</p>'
    )
    focusOtp(0)
  })

  if (otpEdit) {
    otpEdit.addEventListener('click', showFormStep)
  }

  /* Field-level clearing */

  ;[nameInput, mobileInput, emailInput, passwordInput, confirmInput].forEach((input) => {
    input.addEventListener('input', () => {
      setFieldError(input.id, null)
      if (input === passwordInput) setStrength(input.value)
    })
  })

  termsInput.addEventListener('change', () => {
    if (termsInput.checked) setFieldError('register-terms', null)
  })

  setStrength(passwordInput.value)

  /* Registration submit */

  registerForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (submitting) return

    hideAlert(registerAlert)
    clearAllErrors(registerForm)

    const nameError = validateName(nameInput.value)
    const mobileError = validateMobileField(mobileInput.value)
    const emailError = validateEmail(emailInput.value)
    const passwordError = validatePassword(passwordInput.value)
    const confirmError = validatePasswordConfirmation(passwordInput.value, confirmInput.value)
    const termsError = termsInput.checked ? null : 'برای ادامه، قوانین و شرایط را بپذیرید.'

    setFieldError('register-name', nameError)
    setFieldError('register-mobile', mobileError)
    setFieldError('register-email', emailError)
    setFieldError('register-password', passwordError)
    setFieldError('register-confirm', confirmError)
    setFieldError('register-terms', termsError)

    if (nameError || mobileError || emailError || passwordError || confirmError || termsError) {
      if (nameError) nameInput.focus()
      else if (mobileError) mobileInput.focus()
      else if (emailError) emailInput.focus()
      else if (passwordError) passwordInput.focus()
      else if (confirmError) confirmInput.focus()
      else termsInput.focus()
      return
    }

    const mobile = normalizeMobile(mobileInput.value)
    const accounts = readAccounts()
    const exists = accounts.some((account) => account.mobile === mobile)

    if (exists) {
      setFieldError('register-mobile', 'این شماره قبلاً ثبت شده است.')
      showAlert(
        registerAlert,
        'error',
        '<strong>این شماره قبلاً ثبت شده است</strong><p>وارد شوید یا رمز عبور را بازیابی کنید. <a href="login.html">صفحه ورود</a></p>'
      )
      mobileInput.focus()
      return
    }

    const accountTypeInput = $<HTMLInputElement>(
      'input[name="accountType"]:checked',
      registerForm
    )
    const accountType: AccountType = accountTypeInput
      ? (accountTypeInput.value as AccountType)
      : 'SHIPPER'

    const account: DemoAccount = {
      id: 'usr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      fullName: nameInput.value.trim().replace(/\s+/g, ' '),
      mobile,
      email: emailInput.value.trim(),
      accountType,
      status: 'PENDING_VERIFICATION',
      carrierKycStatus: accountType === 'CARRIER' ? 'NOT_SUBMITTED' : null,
      password: passwordInput.value,
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: Date.now(),
    }

    submitting = true
    setBusy(submitButton, true, 'در حال ساخت حساب…')

    wait(REQUEST_DELAY_MS)
      .then(() => {
        accounts.push(account)
        saveAccounts(accounts)
        showOtpStep(mobile)
        showAlert(
          otpAlert,
          'info',
          '<strong>حساب ساخته شد</strong><p>برای فعال‌سازی، کد ارسال‌شده را وارد کنید. در این نسخه نمایشی کد <code>123456</code> است.</p>'
        )
      })
      .catch(() => {
        showAlert(
          registerAlert,
          'error',
          '<strong>ثبت‌نام انجام نشد</strong><p>مشکلی پیش آمد. لطفاً دوباره تلاش کنید.</p>'
        )
      })
      .finally(() => {
        submitting = false
        setBusy(submitButton, false)
      })
  })

  /* OTP submit */

  const otpForm = $<HTMLFormElement>('#otp-form')
  if (otpForm) {
    otpForm.addEventListener('submit', (event) => {
      event.preventDefault()
      if (verifying || !pendingMobile) return

      hideAlert(otpAlert)
      clearOtpError()

      const code = otpCode()
      const formatError = validateOtp(code)
      if (formatError) {
        setOtpError(formatError)
        focusOtp(0)
        return
      }

      if (code !== DEMO_OTP) {
        otpAttempts += 1
        if (otpAttempts >= MAX_OTP_ATTEMPTS) {
          setOtpError('تعداد تلاش‌ها بیش از حد مجاز است. کد جدید دریافت کنید.')
          otpSubmit.disabled = true
          otpResend.disabled = false
          stopCountdown()
          if (otpCountdown) otpCountdown.textContent = 'برای ادامه، کد جدید بگیرید.'
        } else {
          setOtpError('کد واردشده صحیح نیست. دوباره بررسی کنید.')
        }
        focusOtp(0)
        return
      }

      verifying = true
      setBusy(otpSubmit, true, 'در حال تأیید…')

      wait(REQUEST_DELAY_MS)
        .then(() => {
          const accounts = readAccounts()
          const account = accounts.find((item) => item.mobile === pendingMobile) ?? null

          if (!account) {
            showAlert(
              otpAlert,
              'error',
              '<strong>حساب پیدا نشد</strong><p>شماره موبایل را ویرایش کنید و دوباره تلاش کنید.</p>'
            )
            return
          }

          account.status = 'ACTIVE'
          account.failedAttempts = 0
          account.lockedUntil = null
          saveAccounts(accounts)
          saveSession(
            { user: publicUser(account), signedInAt: Date.now(), remember: false },
            false
          )

          window.location.href = 'dashboard.html'
        })
        .catch(() => {
          showAlert(
            otpAlert,
            'error',
            '<strong>تأیید انجام نشد</strong><p>مشکلی پیش آمد. دوباره تلاش کنید.</p>'
          )
        })
        .finally(() => {
          verifying = false
          setBusy(otpSubmit, false)
        })
    })
  }

  /* Deep link from login: register.html?verify=09... */

  let verifyParam: string | null = null
  try {
    verifyParam = new URLSearchParams(window.location.search).get('verify')
  } catch {
    verifyParam = null
  }

  if (verifyParam) {
    const normalized = normalizeMobile(verifyParam)
    if (isValidMobile(normalized)) {
      mobileInput.value = toFaDigits(normalized)
      showOtpStep(normalized)
      showAlert(
        otpAlert,
        'info',
        '<strong>تأیید شماره موبایل</strong><p>کد ارسال‌شده به ' +
          maskMobile(normalized) +
          ' را وارد کنید. کد نمایشی: <code>123456</code></p>'
      )
    }
  }
}

/* ----------------------------------------------------------- dashboard page */

function initDashboard(): void {
  if (!document.body.classList.contains('dash')) return

  const session = readSession()
  if (!session || !session.user) {
    window.location.replace('login.html')
    return
  }

  const user = session.user
  const name = user.fullName || 'کاربر بارینو'
  const isCarrier = user.accountType === 'CARRIER'

  const welcomeName = $<HTMLElement>('#welcome-name')
  if (welcomeName) welcomeName.textContent = name.split(' ')[0] || name

  const headerName = $<HTMLElement>('#header-name')
  if (headerName) headerName.textContent = name

  const headerMobile = $<HTMLElement>('#header-mobile')
  if (headerMobile) headerMobile.textContent = toFaDigits(user.mobile)

  const avatar = $<HTMLElement>('#avatar')
  if (avatar) avatar.textContent = name.trim().charAt(0) || 'ب'

  const rolePill = $<HTMLElement>('#role-pill')
  if (rolePill) rolePill.textContent = isCarrier ? 'حمل‌کننده' : 'فرستنده'

  const heroCopy = $<HTMLElement>('#hero-copy')
  if (heroCopy) {
    heroCopy.textContent = isCarrier
      ? 'شماره شما تأیید شده است. برای دریافت پیشنهادهای حمل، مرحله احراز هویت را تکمیل کنید.'
      : 'شماره شما تأیید شده است. اولین مرسوله را ثبت کنید و مسیر آن را زنده دنبال کنید.'
  }

  $$('[data-role]').forEach((element) => {
    element.hidden = element.getAttribute('data-role') !== user.accountType
  })

  const logout = $<HTMLButtonElement>('#logout')
  if (logout) {
    logout.addEventListener('click', () => {
      clearSession()
      window.location.replace('login.html')
    })
  }
}

/* -------------------------------------------------------------------- boot */

function init(): void {
  setupPasswordToggles()
  setupPlaceholderLinks()
  initLogin()
  initRegister()
  initDashboard()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init)
} else {
  init()
}
