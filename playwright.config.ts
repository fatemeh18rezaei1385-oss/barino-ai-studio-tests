import fs from 'node:fs'
import { chromium, defineConfig, devices } from '@playwright/test'

const fallbackHeadlessShell = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (!fs.existsSync(chromium.executablePath()) && fs.existsSync(fallbackHeadlessShell)
    ? fallbackHeadlessShell
    : undefined)

export default defineConfig({
  testDir: './agentic-scheduling-blueprint/tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3100',
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:3100/login.html',
    env: {
      PORT: '3100',
      BARINO_DB_PATH: './data/barino-e2e.sqlite',
      BARINO_EVIDENCE_DIR: './data/evidence-e2e',
      BARINO_E2E_ISOLATION: '1',
    },
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
