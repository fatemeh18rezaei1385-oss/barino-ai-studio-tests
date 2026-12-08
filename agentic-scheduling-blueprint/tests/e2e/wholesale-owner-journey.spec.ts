import { expect, test } from '@playwright/test'
import { assertRtlAndScrollBehavior, loginWithDemoRole } from './helpers/auth'

test.describe('سفر کاربر — صاحب عمده‌فروشی (Wholesale Owner User Journey)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies()
    await page.request.post('/api/v1/__test/reset')
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('ورود صاحب عمده‌فروشی، کارت‌های نقش، جستجوی سراسری با ارقام فارسی و خروج', async ({
    page,
  }) => {
    await loginWithDemoRole(page, 'WHOLESALE_OWNER')
    await assertRtlAndScrollBehavior(page)

    const ownerCards = page.locator('.dash-card[data-role="WHOLESALE_OWNER"]')
    await expect(ownerCards).toHaveCount(2)
    await expect(ownerCards.nth(0)).toContainText('لیست توزیع امروز')
    await expect(ownerCards.nth(1)).toContainText('چک‌ها و سررسید')

    await expect(page.locator('.dash-card[data-role="DRIVER"]').first()).toBeHidden()
    await expect(page.locator('.dash-card[data-role="SHOPKEEPER"]').first()).toBeHidden()
    await expect(page.locator('#workspace-panel')).toBeVisible()

    // جستجوی سراسری با ارقام فارسی و کلیک روی نتیجه برای مشاهده جزئیات
    const globalSearch = page.locator('#global-search')
    await globalSearch.fill('۹۸۱۲۳۴۵۶')
    const chequeResult = page.locator('#global-search-results .search-result-item').first()
    await expect(chequeResult).toBeVisible()
    await expect(chequeResult).toContainText('سوپرمارکت احمدی')
    await chequeResult.click()

    await expect(page.locator('#detail-panel')).toContainText('چک سریال ۹۸۱۲۳۴۵۶')
    await assertRtlAndScrollBehavior(page)

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test('مسیر عملیاتی کامل (BF-05/BF-10/BF-20/FR-36): ساخت لیست توزیع، تخصیص خودکار، جستجو، چک و گزارش', async ({
    page,
    isMobile,
  }) => {
    await loginWithDemoRole(page, 'WHOLESALE_OWNER')

    // ۱. ثبت لیست توزیع روزانه جدید با پیشنهاد تخصیص خودکار
    await page.getByRole('link', { name: /لیست توزیع امروز/ }).click()
    await page.getByRole('button', { name: /لیست توزیع جدید/ }).click()
    await page.getByRole('option', { name: /سوپرمارکت احمدی/ }).click()
    await page.getByLabel(/نام کالا/).fill('کارتن روغن سرخ‌کردنی')
    await page.getByLabel(/^تعداد$/).fill('10')
    await page.locator('#btn-auto-dispatch-suggest').click()
    await expect(page.locator('.auto-dispatch-box')).toContainText('راننده پیشنهادی')

    await page.getByRole('button', { name: /قفل نرخ و انتشار/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('منتشر شد')

    // ۲. جستجو و اسکرول در لیست توزیع و بررسی جزئیات سفارش
    const orderSearch = page.getByRole('searchbox', { name: /جستجو در بارها و چک‌ها/ })
    await orderSearch.fill('احمدی')
    const tableContainer = page.getByTestId('delivery-list-table')
    await tableContainer.scrollIntoViewIfNeeded()
    await expect(tableContainer).toContainText('سوپرمارکت احمدی')
    await tableContainer.locator('[data-select-dist]').first().click()
    await expect(page.locator('#detail-panel')).toContainText('مقایسه مقدار درخواستی با تحویلی')

    // ۳. مدیریت چک‌ها: ثبت چک جدید، یادآوری پرداخت و تغییر وضعیت به پاس‌شده
    await page.locator('[data-tab-id="owner-cheques"]').click()
    await page.getByRole('button', { name: /ثبت چک جدید/ }).click()
    await page.getByLabel(/مبلغ به ریال/).fill('۱۵۰۰۰۰۰۰۰')
    await page.getByLabel(/سریال چک/).fill('۱۱۲۲۳۳۴۴')
    await page.getByRole('button', { name: /ذخیره چک/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('ثبت شد')

    await page.locator('#btn-send-cheque-reminder').click()
    await expect(page.locator('#workspace-alert')).toContainText('یادآور ارسال شد')
    await page.locator('#btn-cheque-clear').click()
    await expect(page.locator('#detail-panel')).toContainText('پاس‌شده')

    // ۴. گزارش روزانه و ماهانه
    await page.locator('[data-tab-id="shared-reports"]').click()
    await page.locator('[data-report-period="MONTHLY"]').click()
    await expect(page.locator('#workspace-primary')).toContainText('گزارش روزانه و ماهانه')
    await expect(page.locator('#btn-download-csv')).toBeVisible()

    // ۵. بررسی پنل کناری سرمه‌ای سمت راست (مغازه‌ها و چک‌ها)
    if (isMobile) {
      await page.locator('#mobile-sidebar-open').click()
    }
    await expect(page.locator('#sidebar-item-cheques')).toBeVisible()
    await page.locator('[data-sidebar-item="shops"]').click()
    await expect(page.getByTestId('shops-directory-list')).toBeVisible()
    await expect(page.getByTestId('shop-detail-panel')).toBeVisible()
    await assertRtlAndScrollBehavior(page)
  })
})
