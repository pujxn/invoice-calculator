import { defineConfig } from '@playwright/test';

// Tests for the Windows (Electron) app. They start the real app, so they need the web app built
// first (npm run build). Set LEDGERLY_EXE to the path of a built Ledgerly.exe to test that
// instead of the app run from the repository (CI does this with the packaged app).
export default defineConfig({
  testDir: 'desktop/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { trace: 'off' },
});
