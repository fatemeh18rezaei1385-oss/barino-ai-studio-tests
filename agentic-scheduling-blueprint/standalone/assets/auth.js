/* ==========================================================================
   Barino — API-backed authentication runtime (login + registration)
   Uses HttpOnly server sessions (/api/v1/auth/*) backed by SQLite.
   ========================================================================== */
;(function () {
  'use strict'

  /* ------------------------------------------------------------------ config */

  var DEMO_PASSWORD = 'Barino@1404'
  var RESEND_SECONDS = 60

  var ROLE_NAME_COPY = {
    WHOLESALE_OWNER: { label: 'نام کسب‌وکار', placeholder: 'مثلاً پخش مواد غذایی محمدی' },
    DRIVER: { label: 'نام و نام خانوادگی', placeholder: 'مثلاً رضا کریمی' },
    SHOPKEEPER: { label: 'نام فروشگاه', placeholder: 'مثلاً سوپرمارکت احمدی' },
  }

  /* ------------------------------------------------------------------- utils */

  function $(selector, root) {
    return (root || document).querySelector(selector)
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector))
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

  function hasDigit(value) {
    return /[0-9۰-۹]/.test(value)
  }

  function hasLetter(value) {
    return /\p{L}/u.test(value)
  }

  function passwordStrength(password) {
    if (!password) {
      return { level: 'weak', label: 'ضعیف' }
    }

    var score = 0
    if (password.length >= 8) score += 1
    if (password.length >= 12) score += 1
    if (hasLetter(password) && hasDigit(password)) score += 1
    if (/[^A-Za-z0-9]/.test(password)) score += 1

    if (/(.)\1{3,}/.test(password) || /^(password|12345678|qwerty123|admin123)$/i.test(password)) {
      score = Math.min(score, 1)
    }

    if (score <= 1) return { level: 'weak', label: 'ضعیف' }
    if (score <= 3) return { level: 'medium', label: 'متوسط' }
    return { level: 'strong', label: 'قوی' }
  }

  var API_BASE = (function () {
    if (typeof window === 'undefined' || !window.location) return 'http://localhost:3001'
    var loc = window.location
    if (loc.protocol === 'file:') return 'http://localhost:3001'
    var isLocal = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1'
    if (isLocal && loc.port && loc.port !== '3001' && loc.port !== '3100') {
      return 'http://localhost:3001'
    }
    return ''
  })()

  function resolveApiUrl(url) {
    if (!API_BASE) return url
    return /^\/api\//.test(String(url || '')) ? API_BASE + url : url
  }

  function apiRequest(url, options) {
    var opts = Object.assign(
      {
        method: 'GET',
        credentials: API_BASE ? 'include' : 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Barino-Web',
        },
      },
      options || {}
    )
    return window
      .fetch(resolveApiUrl(url), opts)
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return {}
          })
          .then(function (data) {
            return { ok: response.ok, status: response.status, data: data || {} }
          })
      })
  }

  /* ---------------------------------------------------------------- ui utils */

  var NOTICE_ICONS = {
    error:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none"/></svg>',
    success:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.2l2.6 2.6 5.2-5.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>',
  }

  function showNotice(element, variant, title, message, link) {
    if (!element) return

    element.className = 'notice notice--' + variant
    element.innerHTML = NOTICE_ICONS[variant] || NOTICE_ICONS.info

    var body = document.createElement('div')
    body.className = 'notice-body'

    if (title) {
      var heading = document.createElement('strong')
      heading.textContent = title
      body.appendChild(heading)
    }

    if (message) {
      var paragraph = document.createElement('p')
      paragraph.textContent = message
      body.appendChild(paragraph)
    }

    if (link && link.href) {
      var linkLine = document.createElement('p')
      var anchor = document.createElement('a')
      anchor.href = link.href
      anchor.textContent = link.text || 'ادامه'
      linkLine.appendChild(anchor)
      body.appendChild(linkLine)
    }

    element.appendChild(body)
    element.hidden = false
  }

  function hideNotice(element) {
    if (!element) return
    element.hidden = true
    element.textContent = ''
  }

  function errorElementFor(input) {
    var field = input.closest('.field')
    return field ? field.querySelector('.field-error') : null
  }

  function setFieldError(input, message) {
    var error = errorElementFor(input)
    var control = input.closest('.control')

    if (error) {
      error.textContent = message
      error.hidden = false
    }
    if (control) control.classList.add('is-invalid')
    input.setAttribute('aria-invalid', 'true')
  }

  function clearFieldError(input) {
    var error = errorElementFor(input)
    var control = input.closest('.control')

    if (error) {
      error.textContent = ''
      error.hidden = true
    }
    if (control) control.classList.remove('is-invalid')
    input.removeAttribute('aria-invalid')
  }

  function focusField(input) {
    if (!input) return
    if (input.type === 'hidden') return
    input.focus()
    if (input.select) {
      try {
        input.select()
      } catch (error) {
        /* some input types do not support select */
      }
    }
  }

  function setBusy(button, busy, label) {
    if (!button) return

    var spinner = button.querySelector('.spinner')
    var labelElement = button.querySelector('.btn-label')
    var arrow = button.querySelector('.btn-arrow')

    button.disabled = busy
    if (spinner) spinner.hidden = !busy
    if (arrow) arrow.hidden = busy
    if (labelElement && label) labelElement.textContent = label
  }

  function markDone(button, label) {
    if (!button) return
    var spinner = button.querySelector('.spinner')
    var labelElement = button.querySelector('.btn-label')
    var arrow = button.querySelector('.btn-arrow')

    button.disabled = true
    button.classList.add('is-done')
    if (spinner) spinner.hidden = true
    if (arrow) arrow.hidden = true
    if (labelElement && label) labelElement.textContent = label
  }

  /* -------------------------------------------------------------- validation */

  function validateName(value) {
    var name = value.trim().replace(/\s+/g, ' ')

    if (!name) return 'نام را وارد کنید.'
    if (name.length < 3) return 'نام باید حداقل ۳ کاراکتر باشد.'
    if (name.length > 80) return 'نام نمی‌تواند بیش از ۸۰ کاراکتر باشد.'
    if (/^[\d\s]+$/.test(name)) return 'نام نمی‌تواند فقط شامل رقم باشد.'
    if (!hasLetter(name)) return 'نام باید شامل حرف باشد.'
    return null
  }

  function validateMobileField(value) {
    if (!value.trim()) return 'شماره موبایل را وارد کنید.'
    if (!isValidMobile(value)) return 'شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۱۲۳۴۵۶۷'
    return null
  }

  function validatePassword(value) {
    if (!value) return 'رمز عبور را وارد کنید.'
    if (value.length < 8) return 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
    if (!hasLetter(value)) return 'رمز عبور باید حداقل یک حرف داشته باشد.'
    if (!hasDigit(value)) return 'رمز عبور باید حداقل یک رقم داشته باشد.'
    return null
  }

  /* -------------------------------------------------------------- password mg */

  function initPasswordToggles() {
    $$('[data-toggle-password]').forEach(function (button) {
      button.addEventListener('click', function () {
        var input = document.getElementById(button.getAttribute('data-target'))
        if (!input) return

        var show = input.type === 'password'
        input.type = show ? 'text' : 'password'
        button.setAttribute('aria-pressed', String(show))
        button.setAttribute('aria-label', show ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور')

        var eye = button.querySelector('.icon-eye')
        var eyeOff = button.querySelector('.icon-eye-off')
        if (eye) eye.hidden = show
        if (eyeOff) eyeOff.hidden = !show

        input.focus()
      })
    })
  }

  /* ------------------------------------------------------------------ login */

  function initLogin() {
    var form = $('#login-form')
    if (!form) return

    var alertBox = $('#login-alert')
    var mobileInput = $('#login-mobile')
    var passwordInput = $('#login-password')
    var rememberInput = $('#login-remember')
    var submitButton = $('#login-submit')
    var forgotButton = $('#forgot-link')
    var banner = $('#session-banner')

    if (banner) {
      apiRequest('/api/v1/auth/me')
        .then(function (resp) {
          if (resp.ok && resp.data && resp.data.user) {
            var sessionName = $('#session-name')
            if (sessionName) {
              sessionName.textContent = resp.data.user.fullName || 'کاربر بارینو'
            }
            banner.hidden = false
          }
        })
        .catch(function () {
          /* unauthenticated */
        })
    }

    if (forgotButton) {
      forgotButton.addEventListener('click', function () {
        showNotice(
          alertBox,
          'info',
          'بازیابی رمز عبور',
          'برای تست می‌توانید با یکی از حساب‌های آماده وارد شوید یا یک حساب جدید بسازید.'
        )
      })
    }

    ;[mobileInput, passwordInput].forEach(function (input) {
      if (!input) return
      input.addEventListener('input', function () {
        clearFieldError(input)
        hideNotice(alertBox)
      })
    })

    $$('[data-demo-mobile]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (!mobileInput || !passwordInput) return
        mobileInput.value = chip.getAttribute('data-demo-mobile') || ''
        passwordInput.value = chip.getAttribute('data-demo-password') || DEMO_PASSWORD
        clearFieldError(mobileInput)
        clearFieldError(passwordInput)
        hideNotice(alertBox)
        showNotice(
          alertBox,
          'info',
          'حساب نمایشی انتخاب شد',
          'شماره و رمز پر شد. برای ورود، دکمه «ورود به حساب» را بزنید.'
        )
        submitButton.focus()
      })
    })

    form.addEventListener('submit', function (event) {
      event.preventDefault()
      hideNotice(alertBox)

      clearFieldError(mobileInput)
      clearFieldError(passwordInput)

      var mobileIssue = validateMobileField(mobileInput.value)
      var passwordIssue = !passwordInput.value ? 'رمز عبور را وارد کنید.' : null

      if (mobileIssue) {
        setFieldError(mobileInput, mobileIssue)
        focusField(mobileInput)
        return
      }
      if (passwordIssue) {
        setFieldError(passwordInput, passwordIssue)
        focusField(passwordInput)
        return
      }

      var mobile = normalizeMobile(mobileInput.value)
      var password = passwordInput.value
      var remember = Boolean(rememberInput && rememberInput.checked)

      setBusy(submitButton, true, 'در حال بررسی…')

      apiRequest('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ mobile: mobile, password: password, remember: remember }),
      })
        .then(function (resp) {
          if (!resp.ok) {
            setBusy(submitButton, false, 'ورود به حساب')
            var data = resp.data || {}
            if (resp.status === 423 || data.error === 'ACCOUNT_LOCKED') {
              showNotice(
                alertBox,
                'error',
                'ورود موقتاً محدود شده است',
                data.message || 'به دلیل تلاش‌های ناموفق، ورود موقتاً محدود شده است.'
              )
              return
            }
            if (data.error === 'PENDING_VERIFICATION' || data.pendingVerification) {
              showNotice(
                alertBox,
                'info',
                'شماره موبایل تأیید نشده است',
                data.message || 'برای فعال‌سازی حساب، کد تأیید پیامک‌شده را وارد کنید.',
                { href: 'register.html?verify=' + encodeURIComponent(mobile), text: 'دریافت کد تأیید' }
              )
              return
            }
            if (data.error === 'ACCOUNT_SUSPENDED') {
              showNotice(alertBox, 'error', 'حساب معلق است', data.message || 'این حساب معلق شده است.')
              return
            }

            showNotice(
              alertBox,
              'error',
              'ورود انجام نشد',
              data.message || 'شماره موبایل یا رمز عبور درست نیست.'
            )
            passwordInput.value = ''
            focusField(passwordInput)
            return
          }

          markDone(submitButton, 'ورود موفق؛ انتقال به داشبورد')
          showNotice(alertBox, 'success', 'خوش آمدید', 'در حال باز کردن دفتر بار شما…')

          window.setTimeout(function () {
            window.location.href = 'dashboard.html'
          }, 260)
        })
        .catch(function () {
          setBusy(submitButton, false, 'ورود به حساب')
          showNotice(alertBox, 'error', 'ارتباط برقرار نشد', 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.')
        })
    })
  }

  /* --------------------------------------------------------------- register */

  function initRegister() {
    var form = $('#register-form')
    if (!form) return

    var stepOne = $('#register-step')
    var otpStep = $('#otp-step')
    var alertBox = $('#register-alert')
    var otpAlert = $('#otp-alert')

    var nameInput = $('#register-name')
    var nameLabel = $('#register-name-label')
    var mobileInput = $('#register-mobile')
    var passwordInput = $('#register-password')
    var confirmInput = $('#register-confirm')
    var termsInput = $('#register-terms')
    var submitButton = $('#register-submit')
    var strengthBox = $('#password-strength')

    var otpForm = $('#otp-form')
    var otpInputs = $$('#otp-inputs input')
    var otpMobileLabel = $('#otp-mobile')
    var otpError = $('#otp-error')
    var otpTimer = $('#otp-timer')
    var otpResend = $('#otp-resend')
    var otpSubmit = $('#otp-submit')
    var otpEdit = $('#otp-edit-mobile')

    var pendingMobile = null
    var countdownId = null
    var remaining = 0

    function applyRoleCopy(role) {
      var copy = ROLE_NAME_COPY[role] || ROLE_NAME_COPY.WHOLESALE_OWNER
      if (nameLabel) nameLabel.textContent = copy.label
      if (nameInput) nameInput.placeholder = copy.placeholder
      var roleError = $('#register-role-error')
      if (roleError) {
        roleError.hidden = true
        roleError.textContent = ''
      }
    }

    $$('input[name="accountType"]', form).forEach(function (radio) {
      radio.addEventListener('change', function () {
        applyRoleCopy(radio.value)
      })
      if (radio.checked) applyRoleCopy(radio.value)
    })

    ;[nameInput, mobileInput, confirmInput].forEach(function (input) {
      if (!input) return
      input.addEventListener('input', function () {
        clearFieldError(input)
        hideNotice(alertBox)
      })
    })

    if (passwordInput) {
      passwordInput.addEventListener('input', function () {
        clearFieldError(passwordInput)
        hideNotice(alertBox)

        if (!strengthBox) return
        var strength = passwordStrength(passwordInput.value)
        strengthBox.setAttribute('data-level', strength.level)
        var label = strengthBox.querySelector('.strength-label')
        if (label) label.textContent = strength.label
      })
    }

    if (termsInput) {
      termsInput.addEventListener('change', function () {
        if (termsInput.checked) {
          termsInput.removeAttribute('aria-invalid')
          var error = $('#register-terms-error')
          if (error) {
            error.hidden = true
            error.textContent = ''
          }
        }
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

    function clearOtpInputs(preserveError) {
      otpInputs.forEach(function (input) {
        input.value = ''
      })
      if (!preserveError) {
        clearOtpError()
      }
    }

    function otpCode() {
      return otpInputs
        .map(function (input) {
          return input.value
        })
        .join('')
    }

    function focusOtp(index) {
      var target = otpInputs[Math.max(0, Math.min(otpInputs.length - 1, index))]
      if (target) target.focus()
    }

    function stopCountdown() {
      if (countdownId) {
        window.clearInterval(countdownId)
        countdownId = null
      }
    }

    function startCountdown() {
      stopCountdown()
      remaining = RESEND_SECONDS

      if (otpResend) otpResend.disabled = true
      if (otpTimer) otpTimer.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)

      countdownId = window.setInterval(function () {
        remaining -= 1

        if (remaining <= 0) {
          stopCountdown()
          if (otpResend) otpResend.disabled = false
          if (otpTimer) otpTimer.textContent = 'کد را دریافت نکردید؟'
          return
        }

        if (otpTimer) otpTimer.textContent = 'ارسال مجدد تا ' + formatCountdown(remaining)
      }, 1000)
    }

    function showOtpStep(mobile) {
      pendingMobile = mobile

      clearOtpInputs()
      hideNotice(otpAlert)
      if (otpSubmit) {
        otpSubmit.disabled = false
        setBusy(otpSubmit, false, 'تأیید و ادامه')
      }
      if (otpMobileLabel) otpMobileLabel.textContent = maskMobile(mobile)
      if (stepOne) stepOne.hidden = true
      if (otpStep) otpStep.hidden = false
      startCountdown()

      window.scrollTo(0, 0)
      focusOtp(0)
    }

    function backToForm() {
      stopCountdown()
      pendingMobile = null
      clearOtpInputs()
      hideNotice(otpAlert)

      if (otpStep) otpStep.hidden = true
      if (stepOne) stepOne.hidden = false

      window.scrollTo(0, 0)
      window.setTimeout(function () {
        if (mobileInput) focusField(mobileInput)
      }, 60)
    }

    otpInputs.forEach(function (input, index) {
      input.addEventListener('input', function () {
        var digit = onlyDigits(input.value).slice(-1)
        input.value = digit
        clearOtpError()
        if (digit) focusOtp(index + 1)
      })

      input.addEventListener('keydown', function (event) {
        if (event.key === 'Backspace' && !input.value && index > 0) {
          event.preventDefault()
          otpInputs[index - 1].value = ''
          focusOtp(index - 1)
          clearOtpError()
          return
        }
        if (event.key === 'ArrowRight' && index < otpInputs.length - 1) {
          event.preventDefault()
          focusOtp(index + 1)
        }
        if (event.key === 'ArrowLeft' && index > 0) {
          event.preventDefault()
          focusOtp(index - 1)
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
        apiRequest('/api/v1/auth/resend-otp', {
          method: 'POST',
          body: JSON.stringify({ mobile: pendingMobile }),
        })
          .then(function (resp) {
            if (otpSubmit) {
              otpSubmit.disabled = false
              setBusy(otpSubmit, false, 'تأیید و ادامه')
            }
            clearOtpInputs()
            startCountdown()
            if (resp.ok) {
              showNotice(otpAlert, 'info', 'کد جدید ارسال شد', 'کد تأیید جدید ارسال شد (در حالت آزمایشی: ۱۲۳۴۵۶).')
            } else {
              showNotice(otpAlert, 'error', 'خطا در ارسال مجدد', resp.data.message || 'ارسال مجدد انجام نشد.')
            }
            focusOtp(0)
          })
          .catch(function () {
            showNotice(otpAlert, 'error', 'ارتباط برقرار نشد', 'مشکلی پیش آمد.')
          })
      })
    }

    if (otpEdit) {
      otpEdit.addEventListener('click', backToForm)
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault()
      hideNotice(alertBox)

      var roleInput = $('input[name="accountType"]:checked', form)
      var role = roleInput ? roleInput.value : 'WHOLESALE_OWNER'

      var nameIssue = validateName(nameInput.value)
      var mobileIssue = validateMobileField(mobileInput.value)
      var passwordIssue = validatePassword(passwordInput.value)
      var confirmIssue = !confirmInput.value
        ? 'تکرار رمز عبور را وارد کنید.'
        : confirmInput.value !== passwordInput.value
          ? 'تکرار رمز عبور با رمز عبور یکسان نیست.'
          : null

      clearFieldError(nameInput)
      clearFieldError(mobileInput)
      clearFieldError(passwordInput)
      clearFieldError(confirmInput)

      var termsError = $('#register-terms-error')
      if (termsError) {
        termsError.hidden = true
        termsError.textContent = ''
      }
      if (termsInput) termsInput.removeAttribute('aria-invalid')

      var firstInvalid = null

      if (nameIssue) {
        setFieldError(nameInput, nameIssue)
        firstInvalid = firstInvalid || nameInput
      }
      if (mobileIssue) {
        setFieldError(mobileInput, mobileIssue)
        firstInvalid = firstInvalid || mobileInput
      }
      if (passwordIssue) {
        setFieldError(passwordInput, passwordIssue)
        firstInvalid = firstInvalid || passwordInput
      }
      if (confirmIssue) {
        setFieldError(confirmInput, confirmIssue)
        firstInvalid = firstInvalid || confirmInput
      }
      if (termsInput && !termsInput.checked) {
        if (termsError) {
          termsError.textContent = 'برای ساخت حساب، پذیرش قوانین الزامی است.'
          termsError.hidden = false
        }
        termsInput.setAttribute('aria-invalid', 'true')
        firstInvalid = firstInvalid || termsInput
      }

      if (firstInvalid) {
        focusField(firstInvalid)
        return
      }

      var mobile = normalizeMobile(mobileInput.value)
      var name = nameInput.value.trim().replace(/\s+/g, ' ')

      setBusy(submitButton, true, 'در حال ساخت حساب…')

      apiRequest('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: name,
          mobile: mobile,
          password: passwordInput.value,
          accountType: role,
        }),
      })
        .then(function (resp) {
          setBusy(submitButton, false, 'ساخت حساب')
          if (!resp.ok) {
            var data = resp.data || {}
            if (resp.status === 409 && data.pendingVerification) {
              setFieldError(mobileInput, 'این شماره قبلاً ثبت‌نام کرده و در انتظار تأیید کد است.')
              showNotice(
                alertBox,
                'info',
                'تکمیل ثبت‌نام در انتظار تأیید',
                data.message || 'این شماره قبلاً ثبت شده اما کد تأیید ۶ رقمی آن هنوز وارد نشده است.',
                { href: 'register.html?verify=' + encodeURIComponent(mobile), text: 'ادامه و تأیید کد' }
              )
              focusField(mobileInput)
              return
            }
            if (resp.status === 409) {
              setFieldError(mobileInput, 'این شماره قبلاً ثبت‌نام کرده است.')
              showNotice(
                alertBox,
                'info',
                'این شماره قبلاً ثبت شده است',
                'اگر حساب دارید وارد شوید؛ در غیر این صورت شماره دیگری را ثبت کنید.',
                { href: 'login.html', text: 'رفتن به صفحه ورود' }
              )
              focusField(mobileInput)
              return
            }
            showNotice(alertBox, 'error', 'ثبت‌نام انجام نشد', data.message || 'اطلاعات را دوباره بررسی کنید.')
            return
          }

          showOtpStep(resp.data.mobile || mobile)
        })
        .catch(function () {
          setBusy(submitButton, false, 'ساخت حساب')
          showNotice(alertBox, 'error', 'ارتباط برقرار نشد', 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.')
        })
    })

    if (otpForm) {
      otpForm.addEventListener('submit', function (event) {
        event.preventDefault()
        hideNotice(otpAlert)

        if (!pendingMobile) return

        var code = otpCode()
        if (code.length !== otpInputs.length) {
          setOtpError('کد ۶ رقمی را کامل وارد کنید.')
          focusOtp(code.length)
          return
        }

        setBusy(otpSubmit, true, 'در حال تأیید…')

        apiRequest('/api/v1/auth/verify-otp', {
          method: 'POST',
          body: JSON.stringify({ mobile: pendingMobile, code: code }),
        })
          .then(function (resp) {
            if (!resp.ok) {
              var data = resp.data || {}
              setBusy(otpSubmit, false, 'تأیید و ادامه')
              setOtpError(data.message || 'کد تأیید درست نیست.')
              if (resp.status === 429 || data.attemptsLeft === 0) {
                if (otpSubmit) otpSubmit.disabled = true
              }
              clearOtpInputs(true)
              focusOtp(0)
              return
            }

            var user = resp.data.user || {}
            markDone(otpSubmit, 'حساب فعال شد؛ انتقال به داشبورد')
            showNotice(
              otpAlert,
              'success',
              'خوش آمدید، ' + (user.fullName || 'همراه بارینو'),
              'حساب شما فعال شد. در حال باز کردن دفتر بار شما…'
            )

            window.setTimeout(function () {
              window.location.href = 'dashboard.html'
            }, 260)
          })
          .catch(function () {
            setBusy(otpSubmit, false, 'تأیید و ادامه')
            showNotice(otpAlert, 'error', 'ارتباط برقرار نشد', 'مشکلی پیش آمد. لطفاً دوباره تلاش کنید.')
          })
      })
    }

    try {
      var params = new URLSearchParams(window.location.search)
      var verifyMobile = params.get('verify')
      if (verifyMobile && isValidMobile(verifyMobile)) {
        showOtpStep(normalizeMobile(verifyMobile))
      }
    } catch (error) {
      /* ignore */
    }
  }

  /* ------------------------------------------------------------------- boot */

  function init() {
    initPasswordToggles()
    initLogin()
    initRegister()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()
