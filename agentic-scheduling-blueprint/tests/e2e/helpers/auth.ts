import { expect, type Page } from '@playwright/test'

export type DemoRole = 'WHOLESALE_OWNER' | 'DRIVER' | 'SHOPKEEPER'

export const DEMO_CREDENTIALS: Record<
  DemoRole,
  { mobile: string; password: string; roleLabel: string; displayName: string }
> = {
  WHOLESALE_OWNER: {
    mobile: '09121234567',
    password: 'Barino@1404',
    roleLabel: 'صاحب عمده‌فروشی',
    displayName: 'سارا محمدی',
  },
  DRIVER: {
    mobile: '09351234567',
    password: 'Barino@1404',
    roleLabel: 'راننده',
    displayName: 'رضا کریمی',
  },
  SHOPKEEPER: {
    mobile: '09127654321',
    password: 'Barino@1404',
    roleLabel: 'مغازه‌دار',
    displayName: 'حسین احمدی',
  },
}

/**
 * Logs in via the demo quick-fill chip and waits for redirection to dashboard.html.
 */
export async function loginWithDemoRole(page: Page, role: DemoRole): Promise<void> {
  const creds = DEMO_CREDENTIALS[role]
  await page.goto('/login.html')
  await page.locator(`[data-demo-mobile="${creds.mobile}"]`).click()
  await expect(page.locator('#login-mobile')).toHaveValue(creds.mobile)
  await page.locator('#login-submit').click()
  await page.waitForURL('**/dashboard.html')
  await expect(page.locator('#role-pill')).toHaveText(creds.roleLabel)
}

/**
 * Enters a 6-digit OTP across the six #otp-inputs boxes.
 */
export async function fillOtpCode(page: Page, code = '123456'): Promise<void> {
  const inputs = page.locator('#otp-inputs input')
  await expect(inputs).toHaveCount(6)
  for (let i = 0; i < 6; i += 1) {
    await inputs.nth(i).fill(code.charAt(i))
  }
}

/**
 * Verifies RTL direction, zero unintended horizontal overflow, and smooth vertical scrollability.
 */
export async function assertRtlAndScrollBehavior(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement
    const startY = window.scrollY
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight)
    window.scrollTo(0, maxScroll)
    const afterDownY = window.scrollY
    window.scrollTo(0, 0)
    const afterUpY = window.scrollY

    return {
      dir: doc.dir,
      lang: doc.lang,
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      maxScroll,
      startY,
      afterDownY,
      afterUpY,
    }
  })

  expect(metrics.dir).toBe('rtl')
  expect(metrics.lang).toBe('fa')
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1)
  if (metrics.maxScroll > 20) {
    expect(metrics.afterDownY).toBeGreaterThan(0)
    expect(metrics.afterUpY).toBe(0)
  }
}
