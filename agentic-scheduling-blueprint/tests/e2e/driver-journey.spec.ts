import { expect, test } from '@playwright/test'
import { assertRtlAndScrollBehavior, loginWithDemoRole } from './helpers/auth'

test.describe('سفر کاربر — راننده (Driver User Journey)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('مسیر فعلی: ورود راننده، مشاهده کارت‌های مسیر امروز و ثبت تحویل، اسکرول و خروج', async ({
    page,
  }) => {
    await loginWithDemoRole(page, 'DRIVER')
    await assertRtlAndScrollBehavior(page)

    const driverCards = page.locator('.dash-card[data-role="DRIVER"]')
    await expect(driverCards).toHaveCount(2)
    await expect(driverCards.nth(0)).toBeVisible()
    await expect(driverCards.nth(0)).toContainText('مسیر امروز')
    await expect(driverCards.nth(1)).toBeVisible()
    await expect(driverCards.nth(1)).toContainText('ثبت تحویل و امضا')

    // کارت‌های نقش‌های دیگر نباید دیده شوند
    await expect(page.locator('.dash-card[data-role="WHOLESALE_OWNER"]')).toHaveCount(2)
    await expect(page.locator('.dash-card[data-role="WHOLESALE_OWNER"]').first()).toBeHidden()
    await expect(page.locator('.dash-card[data-role="SHOPKEEPER"]').first()).toBeHidden()

    await page.locator('.dash-note').scrollIntoViewIfNeeded()
    await expect(page.locator('.dash-note')).toBeVisible()

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test.fixme(
    'مسیر عملیاتی کامل (BF-12/BF-15/BF-16/BF-17): ورود راننده، جستجو و اسکرول لیست بارها، کلیک روی بار، باز شدن فرم امضا و تأیید تحویل',
    async ({ page }) => {
      // ۱. ورود راننده و باز کردن کارتابل مسیر امروز
      await loginWithDemoRole(page, 'DRIVER')
      await page.getByRole('link', { name: /مسیر امروز|کارتابل بارها/ }).click()

      // ۲. جستجو در لیست بارها و اسکرول در لیست ایستگاه‌ها (FR-36)
      const searchBox = page.getByRole('searchbox', { name: /جستجوی بار یا مغازه/ })
      await expect(searchBox).toBeVisible()
      await searchBox.fill('احمدی')
      const stopCard = page.getByTestId('driver-stop-card').filter({ hasText: 'سوپرمارکت احمدی' })
      await stopCard.scrollIntoViewIfNeeded()
      await expect(stopCard).toBeVisible()

      // ۳. کلیک روی بار جهت مشاهده جزئیات و شروع تحویل
      await stopCard.click()
      await expect(page.getByTestId('stop-detail-panel')).toBeVisible()
      await page.getByRole('button', { name: /ثبت بارگیری|شروع تحویل/ }).click()

      // ۴. تأیید OTP مغازه‌دار و اصلاح تعداد در صورت مغایرت
      await page.getByLabel(/کد تأیید مغازه‌دار/).fill('123456')
      await page.getByRole('button', { name: /تأیید کد/ }).click()

      // ۵. باز شدن فرم و بوم امضای دیجیتال پس از انتخاب تحویل
      const signatureCanvas = page.getByTestId('signature-canvas')
      await signatureCanvas.scrollIntoViewIfNeeded()
      await expect(signatureCanvas).toBeVisible()

      const box = await signatureCanvas.boundingBox()
      if (box) {
        await page.mouse.move(box.x + 30, box.y + 30)
        await page.mouse.down()
        await page.mouse.move(box.x + 120, box.y + 60)
        await page.mouse.up()
      }

      await page.getByLabel(/نام تحویل‌گیرنده/).fill('حسین احمدی')
      await page.getByRole('button', { name: /ثبت نهایی تحویل/ }).click()
      await expect(page.getByText(/تحویل با موفقیت ثبت شد/)).toBeVisible()
    }
  )
})
