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

  test('ورود راننده، مشاهده کارت‌های مسیر امروز و ثبت تحویل، اسکرول و خروج', async ({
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

    await page.locator('#workspace-panel').scrollIntoViewIfNeeded()
    await expect(page.locator('#workspace-panel')).toBeVisible()

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test('مسیر عملیاتی کامل (BF-12/BF-15/BF-16/BF-17): جستجوی بار، ثبت اختلاف، عکس، OTP، امضای دستی و ثبت تحویل', async ({
    page,
  }) => {
    // ۱. ورود راننده و باز کردن کارتابل مسیر امروز
    await loginWithDemoRole(page, 'DRIVER')
    await page.getByRole('link', { name: /مسیر امروز|کارتابل بارها/ }).click()

    // ۲. جستجو در لیست بارها و اسکرول در لیست ایستگاه‌ها (FR-36)
    const searchBox = page.getByRole('searchbox', { name: /جستجوی بار یا مغازه/ })
    await expect(searchBox).toBeVisible()
    await searchBox.fill('احمدی')
    const stopCard = page
      .getByTestId('driver-stop-card')
      .filter({ hasText: 'سوپرمارکت احمدی' })
      .first()
    await stopCard.scrollIntoViewIfNeeded()
    await expect(stopCard).toBeVisible()

    // ۳. کلیک روی بار جهت مشاهده جزئیات و ثبت مراحل مسیر
    await stopCard.click()
    const detailPanel = page.getByTestId('stop-detail-panel')
    await expect(detailPanel).toBeVisible()
    await page.locator('#btn-mark-picked').click()
    await expect(detailPanel).toContainText('بارگیری‌شده')
    await page.locator('#btn-mark-enroute').click()
    await expect(detailPanel).toContainText('در مسیر')

    // ۴. ثبت مقدار واقعی تحویل (اختلاف نسبت به مقدار درخواستی) و انتخاب علت
    const qtyInput = detailPanel.locator('[data-actual-qty-idx="0"]')
    await qtyInput.fill('8')
    await qtyInput.press('Tab')
    await expect(detailPanel).toContainText('اختلاف بین مقدار درخواستی و تحویلی شناسایی شد')
    await page.locator('#driver-discrepancy-reason').selectOption('کسری در بارگیری')

    // ۵. پیوست تصویر نمونه بار و رسید
    await page.locator('#btn-attach-sample-photos').click()
    await expect(detailPanel.locator('.photo-thumb')).toHaveCount(2)

    // ۶. کنترل خطای OTP اشتباه و تأیید کد صحیح نمایشی ۱۲۳۴۵۶
    await page.getByLabel(/کد تأیید مغازه‌دار/).fill('000000')
    await page.getByRole('button', { name: /تأیید کد/ }).click()
    await expect(page.locator('#driver-otp-error')).toContainText('کد تأیید درست نیست')

    await page.getByLabel(/کد تأیید مغازه‌دار/).fill('123456')
    await page.getByRole('button', { name: /تأیید کد/ }).click()
    await expect(detailPanel).toContainText('کد مغازه‌دار با موفقیت تأیید شد')

    // ۷. رسم امضای دستی مغازه‌دار با انگشت/اشاره‌گر روی بوم و ثبت نهایی تحویل
    const signatureCanvas = page.getByTestId('signature-canvas')
    await signatureCanvas.scrollIntoViewIfNeeded()
    await expect(signatureCanvas).toBeVisible()

    const box = await signatureCanvas.boundingBox()
    expect(box).not.toBeNull()
    if (box) {
      await page.mouse.move(box.x + 25, box.y + 35)
      await page.mouse.down()
      await page.mouse.move(box.x + 95, box.y + 70, { steps: 6 })
      await page.mouse.move(box.x + 160, box.y + 45, { steps: 6 })
      await page.mouse.up()
    }

    await page.getByLabel(/نام تحویل‌گیرنده/).fill('حسین احمدی')
    await page.getByRole('button', { name: /ثبت نهایی تحویل/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('تحویل با موفقیت ثبت شد')
    await expect(page.locator('#btn-driver-download-receipt')).toBeVisible()
    await assertRtlAndScrollBehavior(page)
  })
})
