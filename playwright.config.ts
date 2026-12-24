import { defineConfig, devices } from '@playwright/test';

// Set BASE_URL to run the same tests against a deployment.
const baseURL = process.env.BASE_URL ?? 'http://localhost:3100';
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  use: { baseURL, channel: process.env.PW_CHANNEL || undefined, screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: process.env.PW_CHANNEL || undefined } },
  ],
  webServer: process.env.BASE_URL ? undefined : { command: 'npx next start -p 3100', url: baseURL, reuseExistingServer: true },
});
