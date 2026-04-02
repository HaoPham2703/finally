import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  use: {
    baseURL: process.env.API_BASE ?? 'http://localhost:8000',
    headless: true,
  },
  webServer: {
    // No web server needed — the container handles this
  },
});
