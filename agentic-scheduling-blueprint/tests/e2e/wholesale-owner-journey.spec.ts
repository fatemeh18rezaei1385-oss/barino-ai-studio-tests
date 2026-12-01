import { expect, test } from '@playwright/test'
import { assertRtlAndScrollBehavior, loginWithDemoRole } from './helpers/auth'

test.describe('سفر کاربر — صاحب عمده‌فروشی (Wholesale Owner User Journey)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('مسیر فعلی: ورود صاحب عمده‌فروشی، مشاهده کارت‌های لیست توزیع و چک‌ها، اسکرول و خروج', async ({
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

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test.fixme(
    'مسیر عملیاتی کامل (BF-05/BF-10/BF-20/FR-36): ساخت لیست توزیع، جستجو و اسکرول سفارش‌ها، بررسی رسید و ثبت چک',
    async ({ page }) => {
      await loginWithDemoRole(page, 'WHOLESALE_OWNER')

      // ۱. ثبت سفارش و لیست توزیع جدید
      await page.getByRole('link', { name: /لیست توزیع امروز/ }).click()
      await page.getByRole('button', { name: /لیست توزیع جدید/ }).click()
      await page.getByLabel(/جستجوی مغازه‌دار/).fill('احمدی')
      await page.getByRole('option', { name: /سوپرمارکت احمدی/ }).click()
      await page.getByLabel(/نام کالا/).fill('کارتن روغن')
      await page.getByLabel(/تعداد/).fill('10')
      await page.getByRole('button', { name: /قفل نرخ و انتشار/ }).click()
      await expect(page.getByText(/منتشر شد/)).toBeVisible()

      // ۲. جستجو و اسکرول در فهرست سفارش‌ها و چک‌ها
      const orderSearch = page.getByRole('searchbox', { name: /جستجو در بارها و چک‌ها/ })
      await orderSearch.fill('احمدی')
      const tableContainer = page.getByTestId('delivery-list-table')
      await tableContainer.scrollIntoViewIfNeeded()
      await expect(tableContainer).toContainText('سوپرمارکت احمدی')

      // ۳. ثبت چک دریافتی و یادآوری سررسید
      await page.getByRole('link', { name: /چک‌ها و سررسید/ }).click()
      await page.getByRole('button', { name: /ثبت چک جدید/ }).click()
      await page.getByLabel(/مبلغ به ریال/).fill('150000000')
      await page.getByLabel(/سریال چک/).fill('98123456')
      await page.getByRole('button', { name: /ذخیره چک/ }).click()
      await expect(page.getByText(/ثبت شد/)).toBeVisible()
    }
  )
})
