/* ==========================================================================
   Barino — dependency-free demo runtime
   Runs directly from the file system; no build step, no CDN, no packages.

   This is a UI demo. Accounts live in localStorage, the OTP is fixed, and
   nothing is sent to a server. Never use this file as an authentication
   implementation.
   ========================================================================== */
(function () {
  'use strict'

  /* ------------------------------------------------------------------ config */

  var ACCOUNTS_KEY = 'barino.demo.accounts.v1'
  var SESSION_KEY = 'barino.demo.session.v1'
  var DEMO_OTP = '123456'
  var OTP_TTL_SECONDS = 120
  var RESEND_SECONDS = 60
  var MAX_OTP_ATTEMPTS = 5
  var MAX_LOGIN_ATTEMPTS = 5
  var LOCK_MINUTES = 15
  var REQUEST_DELAY_MS = 550

  /* ------------------------------------------------------------------- utils */

  function $(selector, root) {
    return (root || document).querySelector(selector)
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector))
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, ms)
    })
  }

  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'

  function toEnDigits(value) {
    return String(value)
      .replace(/[۰-۹]/g, function (digit) {
        return String(FA_DIGITS.indexOf(digit))
      })
      .replace(/[٠-٩]/g, function (digit) {
        return String(AR_DIGITS.indexOf(digit))
      })
  }

  function toFaDigits(value) {
    return String(value).replace(/[0-9]/g, function (digit) {
      return FA_DIGITS.charAt(Number(digit))
    })
  }

  function onlyDigits(value) {
    return toEnDigits(value).replace(/\D/g, '')
  }

  function normalizeMobile(value) {
    var digits = onlyDigits(value)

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

  function isValidMobile(value) {
    var mobile = normalizeMobile(value)
    return /^09\d{9}$/.test(mobile) && !/^(\d)\1{10}$/.test(mobile)
  }

  function maskMobile(value) {
    var mobile = normalizeMobile(value)
    if (mobile.length !== 11) {
      return toFaDigits(value)
    }
    return toFaDigits(mobile.slice(0, 4)) + '***' + toFaDigits(mobile.slice(7))
  }

  function formatCountdown(totalSeconds) {
    var safe = Math.max(0, Math.floor(totalSeconds))
    var minutes = Math.floor(safe / 60)
    var seconds = safe % 60
    return toFaDigits(('0' + minutes).slice(-2) + ':' + ('0' + seconds).slice(-2))
  }

  function hasLetter(value) {
    return /[A-Za-z\u0600-\u06FF]/.test(value)
  }

  function hasDigit(value) {
    return /\d/.test(value)
  }

  function passwordStrength(password) {
    if (!password) {
      return { score: 0, level: 'weak', label: 'ضعیف' }
    }

    var score = 0
    if (password.length >= 8) score += 1
    if (password.length >= 12) score += 1
    if (hasLetter(password) && hasDigit(password)) score += 1
    if (/[^A-Za-z0-9]/.test(password)) score += 1

    if (/(.)\1{3,}/.test(password) || /^(password|12345678|qwerty123|admin123)$/i.test(password)) {
      score = Math.min(score, 1)
    }

    if (score <= 1) return { score: score, level: 'weak', label: 'ضعیف' }
    if (score <= 3) return { score: score, level: 'medium', label: 'متوسط' }
    return { score: score, level: 'strong', label: 'قوی' }
  }

  /* --------------------------------------------------------------- validation */

  var NAME_PATTERN = /^[\p{L}\u200c\s'’-]+$/u

  function validateName(value) {
    var name = value.trim().replace(/\s+/g, ' ')
    if (!name) return 'نام و نام خانوادگی را وارد کنید.'
    if (name.length < 3) return 'نام و نام خانوادگی باید حداقل ۳ کاراکتر باشد.'
    if (name.length > 80) return 'نام و نام خانوادگی نمی‌تواند بیش از ۸۰ کاراکتر باشد.'
    if (!NAME_PATTERN.test(name)) return 'نام و نام خانوادگی نباید شامل رقم یا نماد باشد.'
    return null
  }

  function validateMobileField(value) {
    if (!value.trim()) return 'شماره موبایل را وارد کنید.'
    if (!isValidMobile(value)) return 'شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۱۲۳۴۵۶۷'
    return null
  }

  function validateEmail(value) {
    var email = value.trim()
    if (!email) return null
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return 'ایمیل معتبر نیست.'
    }
    return null
  }

  function validatePassword(value) {
    if (!value) return 'رمز عبور را وارد کنید.'
    if (value.length < 8) return 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
    if (value.length > 72) return 'رمز عبور نمی‌تواند بیش از ۷۲ کاراکتر باشد.'
    if (!hasLetter(value) || !hasDigit(value)) return 'رمز عبور باید شامل حرف و رقم باشد.'
    if (/^(password|password1|passw0rd|12345678|123456789|1234567890|qwerty123|iloveyou|admin123|welcome123|barino123)$/i.test(value)) {
      return 'این رمز عبور رایج و ناامن است. رمز دیگری انتخاب کنید.'
    }
    return null
  }

  function validatePasswordConfirmation(password, confirmation) {
    if (!confirmation) return 'تکرار رمز عبور را وارد کنید.'
    if (password !== confirmation) return 'تکرار رمز عبور مطابقت ندارد.'
    return null
  }

  function validateOtp(value) {
    var code = toEnDigits(value).trim()
    if (!code) return 'کد تأیید را وارد کنید.'
    if (!/^\d{6}$/.test(code)) return 'کد تأیید باید ۶ رقم باشد.'
    return null
  }

  /* ------------------------------------------------------------------ storage */

  function isStorageAvailable(kind) {
    try {
      var probe = '__barino_probe__'
      window[kind].setItem(probe, '1')
      window[kind].removeItem(probe)
      return true
    } catch (error) {
      return false
    }
  }

  function seedAccounts() {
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
        createdAt: Date.now()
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
        createdAt: Date.now()
      }
    ]
  }

  function readAccounts() {
    if (!isStorageAvailable('localStorage')) {
      return seedAccounts()
    }
    try {
      var raw = window.localStorage.getItem(ACCOUNTS_KEY)
      if (!raw) {
        var seeded = seedAccounts()
        window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded))
        return seeded
      }
      var parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : seedAccounts()
    } catch (error) {
      return seedAccounts()
    }
  }

  function saveAccounts(accounts) {
    try {
      window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
    } catch (error) {
      /* storage unavailable — the demo still works in memory */
    }
  }

  function publicUser(account) {
    return {
      id: account.id,
      fullName: account.fullName,
      mobile: account.mobile,
      email: account.email || null,
      accountType: account.accountType,
      status: account.status,
      carrierKycStatus: account.carrierKycStatus || null
    }
  }

  function saveSession(payload, remember) {
    var raw = JSON.stringify(payload)
    try {
      if (remember) {
        window.localStorage.setItem(SESSION_KEY, raw)
        window.sessionStorage.removeItem(SESSION_KEY)
      } else {
        window.sessionStorage.setItem(SESSION_KEY, raw)
        window.localStorage.removeItem(SESSION_KEY)
      }
    } catch (error) {
      /* ignore */
    }
  }

  function readSession() {
    try {
      var raw = window.sessionStorage.getItem(SESSION_KEY) || window.localStorage.getItem(SESSION_KEY)
      if (!raw) return null
      var parsed = JSON.parse(raw)
      if (!parsed || !parsed.user || !parsed.user.id) return null
      return parsed
    } catch (error) {
      return null
    }
  }

  function clearSession() {
    try {
      window.sessionStorage.removeItem(SESSION_KEY)
      window.localStorage.removeItem(SESSION_KEY)
    } catch (error) {
      /* ignore */
    }
  }

  /* ---------------------------------------------------------------- ui helpers */

  var ALERT_ICONS = {
    error:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none"/></svg>',
    success:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.2l2.6 2.6 5.2-5.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warning:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3.5L21 20H3L12 3.5z" stroke-linejoin="round"/><path d="M12 9v5" stroke-linecap="round"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>'
  }

  function showAlert(element, variant, content) {
    if (!element) return
    element.className = 'alert alert--' + variant
    element.innerHTML = (ALERT_ICONS[variant] || '') + '<div class="alert-content">' + content + '</div>'
    element.hidden = false
  }

  function hideAlert(element) {
    if (!element) return
    element.hidden = true
    element.innerHTML = ''
  }

  function setFieldError(fieldId, message) {
    var input = document.getElementById(fieldId)
    var error = document.getElementById(fieldId + '-error')
    var shell = document.getElementById(fieldId + '-shell')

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

      var checkbox = input.closest('.checkbox')
      if (checkbox) {
        checkbox.classList.toggle('is-invalid', Boolean(message))
      }
    }

    if (shell) {
      shell.classList.toggle('is-invalid', Boolean(message))
    }
  }

  function clearAllErrors(form) {
    if (!form) return
    $$('.field-error', form).forEach(function (element) {
      element.textContent = ''
      element.hidden = true
    })
    $$('.input-shell.is-invalid', form).forEach(function (element) {
      element.classList.remove('is-invalid')
    })
    $$('[aria-invalid="true"]', form).forEach(function (element) {
      element.removeAttribute('aria-invalid')
    })
    $$('.checkbox.is-invalid', form).forEach(function (element) {
      element.classList.remove('is-invalid')
    })
  }

  function setBusy(button, busy, busyLabel) {
    if (!button) return
    var label = $('.btn-label', button)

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

  function setupPasswordToggles() {
    $$('.toggle-password').forEach(function (button) {
      button.addEventListener('click', function () {
        var targetId = button.getAttribute('data-target')
        var input = targetId ? document.getElementById(targetId) : null
        if (!input) return

        var show = input.type === 'password'
        input.type = show ? 'text' : 'password'
        button.setAttribute('aria-pressed', show ? 'true' : 'false')
        button.setAttribute('aria-label', show ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور')

        var eye = $('.icon-eye', button)
        var eyeOff = $('.icon-eye-off', button)
        if (eye) eye.hidden = show
        if (eyeOff) eyeOff.hidden = !show
      })
    })
  }

  function setupPlaceholderLinks() {
    $$('a[href="#"]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault()
        var alertElement =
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

  function initLogin() {
    var form = $('#login-form')
    if (!form) return

    var mobileInput = $('#login-mobile')
    var passwordInput = $('#login-password')
    var rememberInput = $('#remember-me')
    var submitButton = $('#login-submit')
    var alertElement = $('#login-alert')
    var submitting = false

    mobileInput.addEventListener('input', function () {
      setFieldError('login-mobile', null)
    })

    passwordInput.addEventListener('input', function () {
      setFieldError('login-password', null)
    })

    var forgotButton = $('#forgot-password')
    if (forgotButton) {
      forgotButton.addEventListener('click', function () {
        showAlert(
          alertElement,
          'info',
          '<strong>بازیابی رمز عبور</strong><p>در این نسخه نمایشی پیامک بازیابی ارسال نمی‌شود. برای ادامه از حساب نمونه استفاده کنید.</p>'
        )
      })
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault()
      if (submitting) return

      hideAlert(alertElement)
      clearAllErrors(form)

      var mobileError = validateMobileField(mobileInput.value)
      var passwordError = passwordInput.value ? null : 'رمز عبور را وارد کنید.'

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
        .then(function () {
          var mobile = normalizeMobile(mobileInput.value)
          var accounts = readAccounts()
          var account = null
          for (var i = 0; i < accounts.length; i += 1) {
            if (accounts[i].mobile === mobile) {
              account = accounts[i]
              break
            }
          }

          var now = Date.now()

          if (account && account.lockedUntil && account.lockedUntil > now) {
            var minutes = Math.ceil((account.lockedUntil - now) / 60000)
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
            { user: publicUser(account), signedInAt: now, remember: Boolean(rememberInput.checked) },
            Boolean(rememberInput.checked)
          )

          window.location.href = 'dashboard.html'
        })
        .catch(function () {
          showAlert(
            alertElement,
            'error',
            '<strong>ارتباط برقرار نشد</strong><p>مشکلی پیش آمد. لطفاً دوباره تلاش کنید.</p>'
          )
        })
        .then(function () {
          submitting = false
          setBusy(submitButton, false)
        })
    })
  }

  /* ----------------------------------------------------------- register page */

  function initRegister() {
    var registerForm = $('#register-form')
    if (!registerForm) return

    var registerStep = $('#register-step')
    var otpStep = $('#otp-step')
    var registerAlert = $('#register-alert')
    var otpAlert = $('#otp-alert')
    var otpError = $('#otp-error')
    var nameInput = $('#register-name')
    var mobileInput = $('#register-mobile')
    var emailInput = $('#register-email')
    var passwordInput = $('#register-password')
    var confirmInput = $('#register-confirm')
    var termsInput = $('#register-terms')
    var submitButton = $('#register-submit')
    var strengthBox = $('#password-strength')
    var strengthLabel = strengthBox ? $('.strength-label', strengthBox) : null
    var otpInputs = $$('#otp-inputs input')
    var otpMobileLabel = $('#otp-mobile')
    var otpSubmit = $('#otp-submit')
    var otpResend = $('#otp-resend')
    var otpCountdown = $('#otp-countdown')
    var otpEdit = $('#otp-edit-mobile')

    var pendingMobile = null
    var otpAttempts = 0
    var timer = null
    var remaining = 0
    var submitting = false
    var verifying = false

    function setStrength(password) {
      if (!strengthBox) return
      var result = passwordStrength(password)
      strengthBox.setAttribute('data-level', result.level)
      if (strengthLabel) strengthLabel.textContent = result.label
    }

    function clearOtpError() {
      if (otpError) {
        otpError.textContent = ''
        otpError.hidden = true
      }
      otpInputs.forEach(function (input) {
        input.classList.remove('is-invalid')
        input.removeAttribute('aria-invalid')
      })
    }

    function setOtpError(message) {
      if (otpError) {
        otpError.textContent = message
        otpError.hidden = false
      }
      otpInputs.forEach(function (input) {
        input.classList.add('is-invalid')
        input.setAttribute('aria-invalid', 'true')
      })
    }

    function otpCode() {
      return otpInputs
        .map(function (input) {
          return input.value
        })
        .join('')
    }

    function clearOtpInputs() {
      otpInputs.forEach(function (input) {
        input.value = ''
        input.disabled = false
      })
      clearOtpError()
    }

    function stopCountdown() {
      if (timer !== null) {
        window.clearInterval(timer)
        timer = null
      }
    }

    function startCountdown() {
      stopCountdown()
      remaining = RESEND_SECONDS
      if (otpResend) otpResend.disabled = true
      if (otpCountdown) {
        otpCountdown.hidden = false
        otpCountdown.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)
      }

      timer = window.setInterval(function () {
        remaining -= 1
        if (remaining <= 0) {
          stopCountdown()
          if (otpResend) otpResend.disabled = false
          if (otpCountdown) otpCountdown.textContent = 'کد را دریافت نکرده‌اید؟'
          return
        }
        if (otpCountdown) {
          otpCountdown.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)
        }
      }, 1000)
    }

    function focusOtp(index) {
      var target = otpInputs[Math.max(0, Math.min(otpInputs.length - 1, index))]
      if (target) target.focus()
    }

    function showOtpStep(mobile) {
      pendingMobile = mobile
      otpAttempts = 0
      if (otpMobileLabel) otpMobileLabel.textContent = maskMobile(mobile)
      clearOtpInputs()
      hideAlert(otpAlert)
      if (otpSubmit) otpSubmit.disabled = false
      if (registerStep) registerStep.hidden = true
      if (otpStep) otpStep.hidden = false
      startCountdown()
      window.setTimeout(function () {
        focusOtp(0)
      }, 60)
    }

    function showFormStep() {
      stopCountdown()
      pendingMobile = null
      otpAttempts = 0
      clearOtpInputs()
      if (otpStep) otpStep.hidden = true
      if (registerStep) registerStep.hidden = false
      hideAlert(registerAlert)
      window.setTimeout(function () {
        mobileInput.focus()
      }, 40)
    }

    /* OTP boxes */

    otpInputs.forEach(function (input, index) {
      input.addEventListener('input', function () {
        var digit = onlyDigits(input.value).slice(-1)
        input.value = digit
        clearOtpError()
        if (digit) focusOtp(index + 1)
      })

      input.addEventListener('keydown', function (event) {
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

      input.addEventListener('paste', function (event) {
        var clipboard = event.clipboardData || window.clipboardData
        if (!clipboard) return
        var digits = onlyDigits(clipboard.getData('text')).slice(0, otpInputs.length)
        if (!digits) return
        event.preventDefault()
        otpInputs.forEach(function (box, boxIndex) {
          box.value = digits.charAt(boxIndex) || ''
        })
        clearOtpError()
        focusOtp(Math.min(digits.length, otpInputs.length - 1))
      })
    })

    if (otpResend) {
      otpResend.addEventListener('click', function () {
        if (!pendingMobile) return
        otpAttempts = 0
        if (otpSubmit) otpSubmit.disabled = false
        clearOtpInputs()
        startCountdown()
        showAlert(
          otpAlert,
          'success',
          '<strong>کد جدید ارسال شد</strong><p>در حالت نمایشی، کد تأیید <code>123456</code> است.</p>'
        )
        focusOtp(0)
      })
    }

    if (otpEdit) {
      otpEdit.addEventListener('click', showFormStep)
    }

    /* Field-level clearing */

    ;[nameInput, mobileInput, emailInput, passwordInput, confirmInput].forEach(function (input) {
      if (!input) return
      input.addEventListener('input', function () {
        setFieldError(input.id, null)
        if (input === passwordInput) setStrength(input.value)
      })
    })

    if (termsInput) {
      termsInput.addEventListener('change', function () {
        if (termsInput.checked) setFieldError('register-terms', null)
      })
    }

    if (passwordInput) setStrength(passwordInput.value)

    /* Registration submit */

    registerForm.addEventListener('submit', function (event) {
      event.preventDefault()
      if (submitting) return

      hideAlert(registerAlert)
      clearAllErrors(registerForm)

      var nameError = validateName(nameInput.value)
      var mobileError = validateMobileField(mobileInput.value)
      var emailError = validateEmail(emailInput.value)
      var passwordError = validatePassword(passwordInput.value)
      var confirmError = validatePasswordConfirmation(passwordInput.value, confirmInput.value)
      var termsError = termsInput.checked ? null : 'برای ادامه، قوانین و شرایط را بپذیرید.'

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

      var mobile = normalizeMobile(mobileInput.value)
      var accounts = readAccounts()
      var exists = accounts.some(function (account) {
        return account.mobile === mobile
      })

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

      var accountTypeInput = $('input[name="accountType"]:checked', registerForm)
      var accountType = accountTypeInput ? accountTypeInput.value : 'SHIPPER'
      var account = {
        id: 'usr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        fullName: nameInput.value.trim().replace(/\s+/g, ' '),
        mobile: mobile,
        email: emailInput.value.trim(),
        accountType: accountType,
        status: 'PENDING_VERIFICATION',
        carrierKycStatus: accountType === 'CARRIER' ? 'NOT_SUBMITTED' : null,
        password: passwordInput.value,
        failedAttempts: 0,
        lockedUntil: null,
        createdAt: Date.now()
      }

      submitting = true
      setBusy(submitButton, true, 'در حال ساخت حساب…')

      wait(REQUEST_DELAY_MS)
        .then(function () {
          accounts.push(account)
          saveAccounts(accounts)
          showOtpStep(mobile)
          showAlert(
            otpAlert,
            'info',
            '<strong>حساب ساخته شد</strong><p>برای فعال‌سازی، کد ارسال‌شده را وارد کنید. در این نسخه نمایشی کد <code>123456</code> است.</p>'
          )
        })
        .catch(function () {
          showAlert(
            registerAlert,
            'error',
            '<strong>ثبت‌نام انجام نشد</strong><p>مشکلی پیش آمد. لطفاً دوباره تلاش کنید.</p>'
          )
        })
        .then(function () {
          submitting = false
          setBusy(submitButton, false)
        })
    })

    /* OTP submit */

    var otpForm = $('#otp-form')
    if (otpForm) {
      otpForm.addEventListener('submit', function (event) {
        event.preventDefault()
        if (verifying || !pendingMobile) return

        hideAlert(otpAlert)
        clearOtpError()

        var code = otpCode()
        var formatError = validateOtp(code)
        if (formatError) {
          setOtpError(formatError)
          focusOtp(0)
          return
        }

        if (code !== DEMO_OTP) {
          otpAttempts += 1
          if (otpAttempts >= MAX_OTP_ATTEMPTS) {
            setOtpError('تعداد تلاش‌ها بیش از حد مجاز است. کد جدید دریافت کنید.')
            if (otpSubmit) otpSubmit.disabled = true
            if (otpResend) otpResend.disabled = false
            stopCountdown()
            if (otpCountdown) otpCountdown.textContent = 'برای ادامه، کد جدید بگیرید.'
          } else {
            setOtpError('کد واردشده صحیح نیست. دوباره بررسی کنید.')
          }
          focusOtp(0)
          return
        }

        verifying = true
        if (otpSubmit) setBusy(otpSubmit, true, 'در حال تأیید…')

        wait(REQUEST_DELAY_MS)
          .then(function () {
            var accounts = readAccounts()
            var account = null
            for (var i = 0; i < accounts.length; i += 1) {
              if (accounts[i].mobile === pendingMobile) {
                account = accounts[i]
                break
              }
            }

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
            saveSession({ user: publicUser(account), signedInAt: Date.now(), remember: false }, false)

            window.location.href = 'dashboard.html'
          })
          .catch(function () {
            showAlert(
              otpAlert,
              'error',
              '<strong>تأیید انجام نشد</strong><p>مشکلی پیش آمد. دوباره تلاش کنید.</p>'
            )
          })
          .then(function () {
            verifying = false
            if (otpSubmit) setBusy(otpSubmit, false)
          })
      })
    }

    /* Deep link from login: register.html?verify=09... */

    var verifyParam = null
    try {
      verifyParam = new URLSearchParams(window.location.search).get('verify')
    } catch (error) {
      verifyParam = null
    }

    if (verifyParam) {
      var normalized = normalizeMobile(verifyParam)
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

  /* ------------------------------------------------------------ dashboard page */

  function initDashboard() {
    if (!document.body.classList.contains('dash')) return

    var session = readSession()
    if (!session || !session.user) {
      window.location.replace('login.html')
      return
    }

    var user = session.user
    var name = user.fullName || 'کاربر بارینو'

    var roleLabels = {
      WHOLESALE_OWNER: 'صاحب عمده‌فروشی',
      DRIVER: 'راننده',
      SHOPKEEPER: 'مغازه‌دار',
      SHIPPER: 'فرستنده',
      CARRIER: 'حمل‌کننده'
    }

    var heroCopies = {
      WHOLESALE_OWNER:
        'شماره شما تأیید شده است. لیست توزیع امروز را بچینید و وضعیت تحویل مغازه‌ها و سررسید چک‌ها را دنبال کنید.',
      DRIVER:
        'شماره شما تأیید شده است. مسیر امروز، ایستگاه‌های باقی‌مانده و ثبت تحویل با امضا در کارتابل شماست.',
      SHOPKEEPER:
        'شماره شما تأیید شده است. بارهای در راه، رسیدهای امضاشده و چک‌های خود را یک‌جا ببینید.',
      SHIPPER:
        'شماره شما تأیید شده است. اولین مرسوله را ثبت کنید و مسیر آن را زنده دنبال کنید.',
      CARRIER:
        'شماره شما تأیید شده است. برای دریافت پیشنهادهای حمل، مرحله احراز هویت را تکمیل کنید.'
    }

    var setName = $('#welcome-name')
    if (setName) setName.textContent = name.split(' ')[0] || name

    var headerName = $('#header-name')
    if (headerName) headerName.textContent = name

    var headerMobile = $('#header-mobile')
    if (headerMobile) headerMobile.textContent = toFaDigits(user.mobile)

    var avatar = $('#avatar')
    if (avatar) avatar.textContent = name.trim().charAt(0) || 'ب'

    var rolePill = $('#role-pill')
    if (rolePill) rolePill.textContent = roleLabels[user.accountType] || 'کاربر بارینو'

    var heroCopy = $('#hero-copy')
    if (heroCopy) {
      heroCopy.textContent =
        heroCopies[user.accountType] || 'شماره شما تأیید شده است.'
    }

    $$('[data-role]').forEach(function (element) {
      element.hidden = element.getAttribute('data-role') !== user.accountType
    })

    var logout = $('#logout')
    if (logout) {
      logout.addEventListener('click', function () {
        clearSession()
        window.location.replace('login.html')
      })
    }
  }

  /* ------------------------------------------------------------------- boot */

  function init() {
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
})()
