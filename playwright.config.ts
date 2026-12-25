import { defineConfig } from '@playwright/test';

const web = 'http://127.0.0.1:4180/tuyen-pho-thanh-nien/';
export default defineConfig({
  testDir: 'tests/e2e', workers: 1, timeout: 120_000, expect: { timeout: 8000 }, reporter: 'list', outputDir: 'test-results',
  use: { baseURL: web, locale: 'vi-VN', actionTimeout: 10_000, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  projects: [
    { name: 'dien-thoai', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Ho_Chi_Minh' } },
    // Máy đặt sai múi giờ: mọi giờ hiện ra vẫn phải là giờ Việt Nam
    { name: 'may-tinh', use: { viewport: { width: 1280, height: 800 }, timezoneId: 'America/New_York' } },
  ],
  webServer: {
    command: 'npx vite build && node tests/e2e/server.ts', url: web, reuseExistingServer: !process.env.CI, timeout: 120_000,
    env: { VITE_SUPABASE_URL: 'http://127.0.0.1:54329', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_thu' },
  },
});
