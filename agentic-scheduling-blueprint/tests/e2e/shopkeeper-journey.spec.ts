import { expect, test } from '@playwright/test'
import { assertRtlAndScrollBehavior, loginWithDemoRole } from './helpers/auth'

test.describe('سفر کاربر — مغازه‌دار (Shopkeeper User Journey)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('مسیر فعلی: ورود مغازه‌دار، مشاهده کارت‌های بارهای در راه و چک‌های من، اسکرول و خروج', async ({
    page,
  }) => {
    await loginWithDemoRole(page, 'SHOPKEEPER')
    await assertRtlAndScrollBehavior(page)

    const shopCards = page.locator('.dash-card[data-role="SHOPKEEPER"]')
    await expect(shopCards).toHaveCount(2)
    await expect(shopCards.nth(0)).toContainText('بارهای در راه')
    await expect(shopCards.nth(1)).toContainText('چک‌های من')

    await expect(page.locator('.dash-card[data-role="WHOLESALE_OWNER"]').first()).toBeHidden()
    await expect(page.locator('.dash-card[data-role="DRIVER"]').first()).toBeHidden()

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test.fixme(
    'مسیر عملیاتی کامل (BF-14/BF-16/BF-18/BF-24/FR-36): مشاهده و جستجوی بارهای در راه، اسکرول، امضای رسید، دانلود PDF و مشاهده چک‌ها',
    async ({ page }) => {
      await loginWithDemoRole(page, 'SHOPKEEPER')

      // ۱. مشاهده و جستجو در بارهای در راه
      await page.getByRole('link', { name: /بارهای در راه/ }).click()
      const searchInput = page.getByRole('searchbox', { name: /جستجوی سفارش یا عمده‌فروش/ })
      await searchInput.fill('پخش محمدی')

      const incomingCard = page.getByTestId('incoming-shipment-card').first()
      await incomingCard.scrollIntoViewIfNeeded()
      await expect(incomingCard).toBeVisible()
      await incomingCard.click()

      // ۲. مشاهده رسید امضاشده و دانلود PDF
      await expect(page.getByTestId('shipment-items-list')).toBeVisible()
      const downloadBtn = page.getByRole('button', { name: /دانلود رسید/ })
      await downloadBtn.scrollIntoViewIfNeeded()
      await expect(downloadBtn).toBeVisible()

      // ۳. بررسی وضعیت چک‌ها
      await page.getByRole('link', { name: /چک‌های من/ }).click()
      await expect(page.getByTestId('shopkeeper-cheques-list')).toBeVisible()
    }
  )
})
