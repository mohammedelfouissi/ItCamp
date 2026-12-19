import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout du web contre l'API réelle (PostgreSQL, Redis, Mailpit).
 * Prérequis : `pnpm build` (API et web). En local, le navigateur Chrome installé est utilisé
 * (PW_CHANNEL=chrome par défaut sous Windows, profil temporaire) ; en CI, Chromium installé par Playwright.
 */
// PW_BROWSER=firefox ou webkit : mêmes tests sur les deux autres moteurs (NFR-13).
const browserName = (process.env.PW_BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const channel =
  browserName === 'chromium'
    ? (process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'chrome' : undefined))
    : undefined;
const device = { chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' };
// Assistant IA : doublure déterministe du service (scripts/ai-stub.mjs), aucun modèle ni appel externe.
const AI_PORT = '8765';
const AI_TOKEN = 'jeton-interne-de-test-playwright-0123456789';
const API_URL = 'http://localhost:4000/api/v1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
    ...devices[device[browserName]],
    browserName,
    ...(channel ? { channel } : {}),
  },
  webServer: [
    {
      command: `node ../../scripts/ai-stub.mjs ${AI_PORT}`,
      url: `http://127.0.0.1:${AI_PORT}/health/live`,
      reuseExistingServer: !process.env.CI,
      env: { AI_INTERNAL_TOKEN: AI_TOKEN },
    },
    {
      command: 'node --env-file-if-exists=../../.env ../api/dist/main.js',
      url: `${API_URL}/health/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // Tous les tests (et, en CI, les tests e2e de l'API lancés juste avant) partagent 127.0.0.1 et le même
      // Redis : limites par IP relevées pour ce serveur de test uniquement. La limite par compte reste active.
      env: {
        RATE_LIMIT_REGISTER_PER_IP_HOUR: '1000',
        RATE_LIMIT_LOGIN_PER_IP: '1000',
        LOG_LEVEL: 'warn',
        AI_SERVICE_URL: `http://127.0.0.1:${AI_PORT}`,
        AI_INTERNAL_TOKEN: AI_TOKEN,
        AI_MAX_DISTANCE: '0.6',
        AI_MONTHLY_TOKEN_BUDGET: '1000000000',
      },
    },
    {
      command: 'pnpm exec next start --port 3000',
      url: 'http://localhost:3000/fr',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { API_INTERNAL_URL: API_URL, MEDIA_PUBLIC_ORIGIN: 'http://localhost:8333' },
    },
  ],
});
