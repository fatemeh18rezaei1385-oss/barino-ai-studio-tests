import { expect, test } from '@playwright/test'
import {
  assertRtlAndScrollBehavior,
  DEMO_CREDENTIALS,
  fillOtpCode,
  loginWithDemoRole,
} from './helpers/auth'

test.describe('بارینو — جریان احراز هویت، ثبت‌نام و ناوبری صفحات', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies()
    await page.request.post('/api/v1/__test/reset')
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('ریدایرکت از index.html به صفحه ورود و بررسی راست‌به‌چپ و اسکرول', async ({ page }) => {
    await page.goto('/')
    await page.waitForURL('**/login.html')
    await expect(page.locator('h1.panel-title')).toContainText('دفتر بار شما')
    await assertRtlAndScrollBehavior(page)

    const registerLink = page.locator('a[href="register.html"]')
    await registerLink.scrollIntoViewIfNeeded()
    await expect(registerLink).toBeVisible()
  })

  test('پرکردن خودکار حساب‌های نمایشی، نمایش رمز عبور و ورود موفقیت‌آمیز هر سه نقش', async ({
    page,
  }) => {
    for (const role of ['WHOLESALE_OWNER', 'DRIVER', 'SHOPKEEPER'] as const) {
      await page.goto('/login.html')
      const creds = DEMO_CREDENTIALS[role]

      await page.locator(`[data-demo-mobile="${creds.mobile}"]`).click()
      await expect(page.locator('#login-mobile')).toHaveValue(creds.mobile)
      await expect(page.locator('#login-password')).toHaveValue(creds.password)

      const toggleBtn = page.locator('[data-toggle-password][data-target="login-password"]')
      await toggleBtn.click()
      await expect(page.locator('#login-password')).toHaveAttribute('type', 'text')
      await toggleBtn.click()
      await expect(page.locator('#login-password')).toHaveAttribute('type', 'password')

      await page.locator('#login-submit').click()
      await page.waitForURL('**/dashboard.html')
      await expect(page.locator('#role-pill')).toHaveText(creds.roleLabel)
      await expect(page.locator('#header-name')).toHaveText(creds.displayName)
      await assertRtlAndScrollBehavior(page)

      await page.locator('#logout').click()
      await page.waitForURL('**/login.html')
    }
  })

  test('محافظ نشست: کاربر احرازنشده از dashboard.html به login.html هدایت می‌شود', async ({
    page,
  }) => {
    await page.goto('/dashboard.html')
    await page.waitForURL('**/login.html')
    await expect(page.locator('#login-form')).toBeVisible()
  })

  test('اعتبارسنجی فرم ورود و قفل موقت پس از ۵ تلاش ناموفق', async ({ page }) => {
    await page.goto('/login.html')
    await page.locator('#login-submit').click()
    await expect(page.locator('#login-mobile-error')).toBeVisible()

    await page.locator('#login-mobile').fill('09121234567')
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await page.locator('#login-password').fill('WrongPass@99')
      await page.locator('#login-submit').click()
      await expect(page.locator('#login-alert')).toBeVisible()
    }

    await expect(page.locator('#login-alert')).toContainText('موقتاً محدود')
  })

  test('ثبت‌نام کامل سه‌نقشی، تغییر پویا در برچسب نام، تأیید OTP و انتقال به داشبورد', async ({
    page,
  }) => {
    await page.goto('/register.html')
    await assertRtlAndScrollBehavior(page)

    // انتخاب نقش راننده و بررسی تغییر برچسب نام
    await page.locator('input[name="accountType"][value="DRIVER"]').check({ force: true })
    await expect(page.locator('#register-name-label')).toHaveText('نام و نام خانوادگی')

    // انتخاب نقش مغازه‌دار و بررسی تغییر برچسب نام
    await page.locator('input[name="accountType"][value="SHOPKEEPER"]').check({ force: true })
    await expect(page.locator('#register-name-label')).toHaveText('نام فروشگاه')

    await page.locator('#register-name').fill('سوپرمارکت البرز')
    await page.locator('#register-mobile').fill('۰۹۱۲۹۸۷۶۵۴۳')
    await page.locator('#register-password').fill('Barino@1405!')
    await expect(page.locator('#password-strength')).toHaveAttribute('data-level', 'strong')
    await page.locator('#register-confirm').fill('Barino@1405!')

    await page.locator('#register-terms').scrollIntoViewIfNeeded()
    await page.locator('#register-terms').check({ force: true })
    await page.locator('#register-submit').click()

    // گام دوم: تایید OTP
    await expect(page.locator('#otp-step')).toBeVisible()
    await expect(page.locator('#otp-mobile')).toContainText('۰۹۱۲***۶۵۴۳')

    // وارد کردن کد اشتباه برای اطمینان از کنترل خطا
    await fillOtpCode(page, '000000')
    await page.locator('#otp-submit').click()
    await expect(page.locator('#otp-error')).toContainText('کد تأیید درست نیست')

    // وارد کردن کد صحیح نمایشی 123456
    await fillOtpCode(page, '123456')
    await page.locator('#otp-submit').click()

    await page.waitForURL('**/dashboard.html')
    await expect(page.locator('#role-pill')).toHaveText('مغازه‌دار')
    await expect(page.locator('#header-name')).toHaveText('سوپرمارکت البرز')
  })

  test('نمایش بنر نشست فعال در صفحه ورود پس از لاگین', async ({ page }) => {
    await loginWithDemoRole(page, 'WHOLESALE_OWNER')
    await page.goto('/login.html')
    await expect(page.locator('#session-banner')).toBeVisible()
    await expect(page.locator('#session-name')).toHaveText('سارا محمدی')
  })
})
