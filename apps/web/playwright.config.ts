import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout du web contre l'API réelle (PostgreSQL, Redis, Mailpit).
 * Prérequis : `pnpm build` (API et web). En local, le navigateur Chrome installé est utilisé
 * (PW_CHANNEL=chrome par défaut sous Windows, profil temporaire) ; en CI, Chromium installé par Playwright.
 */
const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'chrome' : undefined);
const API_URL = 'http://localhost:4000/api/v1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
    ...devices['Desktop Chrome'],
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: 'node --env-file-if-exists=../../.env ../api/dist/main.js',
      url: `${API_URL}/health/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // Les tests partagent une adresse IP : limite d'inscription relevée pour ce serveur de test uniquement.
      env: { RATE_LIMIT_REGISTER_PER_IP_HOUR: '1000', LOG_LEVEL: 'warn' },
    },
    {
      command: 'pnpm exec next start --port 3000',
      url: 'http://localhost:3000/fr',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { API_INTERNAL_URL: API_URL },
    },
  ],
});
