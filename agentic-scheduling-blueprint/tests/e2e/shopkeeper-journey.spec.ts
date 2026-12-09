import { expect, test } from '@playwright/test'
import { assertRtlAndScrollBehavior, fillOtpCode, loginWithDemoRole } from './helpers/auth'

test.describe('سفر کاربر — مغازه‌دار (Shopkeeper User Journey)', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies()
    await page.request.post('/api/v1/__test/reset')
    await page.goto('/login.html')
    await page.evaluate(() => {
      localStorage.clear()
      sessionStorage.clear()
    })
  })

  test('ورود مغازه‌دار، مشاهده کارت‌های بارهای در راه و چک‌های من، اسکرول و خروج', async ({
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
    await expect(page.locator('#workspace-panel')).toBeVisible()

    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')
  })

  test('مسیر عملیاتی کامل (BF-14/BF-16/BF-18/BF-24/FR-36): جستجو، جزئیات بار، دانلود رسید و تأیید چک‌ها', async ({
    page,
    isMobile,
  }) => {
    await loginWithDemoRole(page, 'SHOPKEEPER')

    // ۱. مشاهده و جستجو در بارهای در راه و تحویلی
    await page.getByRole('link', { name: /بارهای در راه/ }).click()
    const searchInput = page.getByRole('searchbox', { name: /جستجوی سفارش یا عمده‌فروش/ })
    await searchInput.fill('پخش محمدی')

    const deliveredCard = page
      .getByTestId('incoming-shipment-card')
      .filter({ hasText: 'BRN-1405-105' })
    await deliveredCard.scrollIntoViewIfNeeded()
    await expect(deliveredCard).toBeVisible()
    await deliveredCard.click()

    // ۲. مشاهده اقلام و امضای ثبت‌شده و دانلود رسید
    const detailPanel = page.getByTestId('shipment-items-list')
    await expect(detailPanel).toBeVisible()
    await expect(detailPanel).toContainText('کارتن ماکارونی ۷۰۰ گرمی')
    await expect(detailPanel.locator('.signature-preview-img')).toBeVisible()
    const downloadBtn = page.getByRole('button', { name: /دانلود رسید/ })
    await downloadBtn.scrollIntoViewIfNeeded()
    await expect(downloadBtn).toBeVisible()
    await downloadBtn.click()
    await expect(page.locator('#workspace-alert')).toContainText('رسید دانلود شد')

    // ۳. بررسی وضعیت چک‌ها و تأیید تحویل چک ثبت‌شده
    await page.getByRole('link', { name: /چک‌های من/ }).click()
    const chequesList = page.getByTestId('shopkeeper-cheques-list')
    await expect(chequesList).toBeVisible()
    await chequesList.locator('[data-select-shop-cheque="chq_55667788"]').click()
    await page.locator('#btn-confirm-cheque-handover').click()
    await expect(page.locator('#detail-panel')).toContainText('تحویل چک توسط شما تأیید شده است')

    // ۴. بررسی پنل کناری سرمه‌ای سمت راست (مغازه‌ها و چک‌ها)
    if (isMobile) {
      await page.locator('#mobile-sidebar-open').click()
    }
    await expect(page.locator('#sidebar-item-cheques')).toBeVisible()
    await page.locator('[data-sidebar-item="shops"]').click()
    await expect(page.getByTestId('shops-directory-list')).toBeVisible()
    await assertRtlAndScrollBehavior(page)
  })

  test('چرخه کامل سه‌نقشی: ثبت سفارش توسط عمده‌فروش، تحویل با امضا توسط راننده و مشاهده رسید در پنل مغازه‌دار', async ({
    page,
  }) => {
    // ۱. عمده‌فروش لیست توزیع جدید برای سوپرمارکت احمدی می‌سازد و به رضا کریمی می‌سپارد
    await loginWithDemoRole(page, 'WHOLESALE_OWNER')
    await page.getByRole('button', { name: /لیست توزیع جدید/ }).click()
    await page.getByRole('option', { name: /سوپرمارکت احمدی/ }).click()
    await page.getByLabel(/نام کالا/).fill('بسته چای ممتاز ۵۰۰ گرمی')
    await page.getByLabel(/^تعداد$/).fill('6')
    await page.locator('#dist-driver-select').selectOption('drv_karimi')
    await page.getByRole('button', { name: /قفل نرخ و انتشار/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('BRN-1405-106')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۲. راننده همان سفارش را تحویل می‌دهد و امضای دستی ثبت می‌کند
    await loginWithDemoRole(page, 'DRIVER')
    const newStop = page.getByTestId('driver-stop-card').filter({ hasText: 'BRN-1405-106' })
    await expect(newStop).toBeVisible()
    await newStop.click()

    await page.getByLabel(/کد تأیید مغازه‌دار/).fill('123456')
    await page.getByRole('button', { name: /تأیید کد/ }).click()
    const canvas = page.getByTestId('signature-canvas')
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.boundingBox()
    if (box) {
      await page.mouse.move(box.x + 20, box.y + 40)
      await page.mouse.down()
      await page.mouse.move(box.x + 140, box.y + 55, { steps: 5 })
      await page.mouse.up()
    }
    await page.getByLabel(/نام تحویل‌گیرنده/).fill('حسین احمدی')
    await page.getByRole('button', { name: /ثبت نهایی تحویل/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('تحویل با موفقیت ثبت شد')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۳. مغازه‌دار سفارش تحویل‌شده را با وضعیت تحویل‌شده و رسید قابل دانلود می‌بیند
    await loginWithDemoRole(page, 'SHOPKEEPER')
    const receivedCard = page
      .getByTestId('incoming-shipment-card')
      .filter({ hasText: 'BRN-1405-106' })
    await expect(receivedCard).toBeVisible()
    await receivedCard.click()
    await expect(page.getByTestId('shipment-items-list')).toContainText('تحویل‌شده')
    await expect(page.getByRole('button', { name: /دانلود رسید/ })).toBeVisible()
  })

  test('اتصال کامل سه داشبورد با ثبت‌نام راننده جدید و سوپری توکل: پذیرش بار، در مسیر و تحویل نهایی', async ({
    page,
  }) => {
    // ۱. ثبت‌نام راننده جدید
    await page.goto('/register.html')
    await page.locator('input[name="accountType"][value="DRIVER"]').check({ force: true })
    await page.locator('#register-name').fill('بهرام سلمانی')
    await page.locator('#register-mobile').fill('09124445566')
    await page.locator('#register-password').fill('Driver@1405!')
    await page.locator('#register-confirm').fill('Driver@1405!')
    await page.locator('#register-terms').check({ force: true })
    await page.locator('#register-submit').click()
    await fillOtpCode(page, '123456')
    await page.locator('#otp-submit').click()
    await page.waitForURL('**/dashboard.html')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۲. ثبت‌نام مغازه‌دار جدید (سوپری توکل)
    await page.goto('/register.html')
    await page.locator('input[name="accountType"][value="SHOPKEEPER"]').check({ force: true })
    await page.locator('#register-name').fill('سوپری توکل')
    await page.locator('#register-mobile').fill('09126667788')
    await page.locator('#register-password').fill('Shop@1405!')
    await page.locator('#register-confirm').fill('Shop@1405!')
    await page.locator('#register-terms').check({ force: true })
    await page.locator('#register-submit').click()
    await fillOtpCode(page, '123456')
    await page.locator('#otp-submit').click()
    await page.waitForURL('**/dashboard.html')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۳. ورود عمده‌فروش، مشاهده راننده جدید در لیست کشویی و ثبت بار برای سوپری توکل
    await loginWithDemoRole(page, 'WHOLESALE_OWNER')
    await page.getByRole('button', { name: /لیست توزیع جدید/ }).click()
    await page.locator('#dist-shop-input').fill('سوپری توکل')
    await page.getByLabel(/نام کالا/).fill('کارتن روغن سرخ‌کردنی')
    await page.getByLabel(/^تعداد$/).fill('4')
    const driverOptionValue = await page
      .locator('#dist-driver-select option', { hasText: 'بهرام سلمانی' })
      .getAttribute('value')
    expect(driverOptionValue).toBeTruthy()
    await page.locator('#dist-driver-select').selectOption(String(driverOptionValue))
    await page.getByRole('button', { name: /قفل نرخ و انتشار/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('BRN-1405-106')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۴. ورود راننده جدید، مشاهده بار در انتظار پذیرش، زدن «پذیرش بار» و ثم حرکت («در مسیر مغازه»)
    await page.locator('#login-mobile').fill('09124445566')
    await page.locator('#login-password').fill('Driver@1405!')
    await page.locator('#login-submit').click()
    await page.waitForURL('**/dashboard.html')

    await page.locator('[data-drv-filter="AWAITING_ACCEPTANCE"]').click()
    const stopCard = page.getByTestId('driver-stop-card').filter({ hasText: 'سوپری توکل' })
    await expect(stopCard).toBeVisible()
    await expect(stopCard).toContainText('در انتظار پذیرش')
    await stopCard.click()

    await page.locator('#btn-accept-shipment').click()
    await expect(page.locator('#workspace-alert')).toContainText('بار پذیرفته شد')
    await expect(page.getByTestId('stop-detail-panel')).toContainText('پذیرفته‌شده')

    await page.locator('#btn-mark-enroute').click()
    await expect(page.getByTestId('stop-detail-panel')).toContainText('در مسیر')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۵. ورود سوپری توکل و مشاهده بار در راه به همراه نام راننده و وضعیت لحظه‌ای
    await page.locator('#login-mobile').fill('09126667788')
    await page.locator('#login-password').fill('Shop@1405!')
    await page.locator('#login-submit').click()
    await page.waitForURL('**/dashboard.html')

    const incomingCard = page.getByTestId('incoming-shipment-card').filter({ hasText: 'BRN-1405-106' })
    await expect(incomingCard).toBeVisible()
    await expect(incomingCard).toContainText('بهرام سلمانی')
    await expect(incomingCard).toContainText('در مسیر')
    await incomingCard.click()
    await expect(page.getByTestId('shipment-items-list')).toContainText('بهرام سلمانی')
    await expect(page.getByTestId('shipment-items-list')).toContainText('در مسیر مغازه')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    // ۶. راننده تحویل را با OTP و امضا نهایی می‌کند و هر دو داشبورد وضعیت تحویل‌شده می‌بینند
    await page.locator('#login-mobile').fill('09124445566')
    await page.locator('#login-password').fill('Driver@1405!')
    await page.locator('#login-submit').click()
    await page.waitForURL('**/dashboard.html')
    await page.getByTestId('driver-stop-card').filter({ hasText: 'BRN-1405-106' }).click()
    await page.getByLabel(/کد تأیید مغازه‌دار/).fill('123456')
    await page.getByRole('button', { name: /تأیید کد/ }).click()
    const canvas = page.getByTestId('signature-canvas')
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.boundingBox()
    if (box) {
      await page.mouse.move(box.x + 25, box.y + 35)
      await page.mouse.down()
      await page.mouse.move(box.x + 125, box.y + 55, { steps: 5 })
      await page.mouse.up()
    }
    await page.getByLabel(/نام تحویل‌گیرنده/).fill('اکبر توکل')
    await page.getByRole('button', { name: /ثبت نهایی تحویل/ }).click()
    await expect(page.locator('#workspace-alert')).toContainText('تحویل با موفقیت ثبت شد')
    await page.locator('#logout').click()
    await page.waitForURL('**/login.html')

    await page.locator('#login-mobile').fill('09126667788')
    await page.locator('#login-password').fill('Shop@1405!')
    await page.locator('#login-submit').click()
    await page.waitForURL('**/dashboard.html')
    const deliveredToShop = page.getByTestId('incoming-shipment-card').filter({ hasText: 'BRN-1405-106' })
    await expect(deliveredToShop).toContainText('تحویل‌شده')
  })
})
