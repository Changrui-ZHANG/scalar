import { defineConfig, devices } from '@playwright/test'

// Ports propres aux E2E : les serveurs de développement (3000-3002) peuvent tourner à côté.
// Surchargeables pour faire tourner deux suites E2E en parallèle sur la même machine.
const SITE_PORT = Number(process.env.E2E_SITE_PORT ?? 4000)
const API_PORT = Number(process.env.E2E_API_PORT ?? 4001)
const ADMIN_PORT = Number(process.env.E2E_ADMIN_PORT ?? 4002)
const E2E_DATABASE = process.env.E2E_DATABASE ?? 'scalar_e2e'

const API_BASE = `http://127.0.0.1:${API_PORT}/api/v1`
const BASE_URL = `http://127.0.0.1:${SITE_PORT}`

// Valeurs de test, sans secret réel. Base dédiée sur le PostgreSQL du compose, jamais `scalar`.
export const E2E_ADMIN = { email: 'admin-e2e@scalar.test', password: 'admin-e2e-mot-de-passe' }
// Session admin écrite par seed.spec.ts, à passer en `storageState` aux tests du backoffice.
export const ADMIN_STATE = 'tests/e2e/.auth/admin.json'

const backendEnv = {
  PORT: String(API_PORT),
  DATABASE_URL: `postgres://scalar:scalar@localhost:5433/${E2E_DATABASE}`,
  CONTENT_SOURCE: 'database',
  SEED_ON_EMPTY: 'true',
  // Piston est simulé dans le navigateur (page.route) ; cette adresse ne répond pas.
  PISTON_URL: 'http://127.0.0.1:9/api/v2',
  JWT_SECRET: 'e2e-jwt-secret-non-secret-au-moins-32-caracteres',
  AUTH_COOKIE_SECURE: 'false',
  ADMIN_EMAIL: E2E_ADMIN.email,
  ADMIN_PASSWORD: E2E_ADMIN.password,
  EXECUTION_RATE_LIMIT: '1000',
  LEARNER_CREATION_RATE_LIMIT: '1000',
  AUTH_ATTEMPTS_LIMIT: '1000',
  AUTH_IP_ATTEMPTS_LIMIT: '1000',
  AUTH_ACCOUNT_ATTEMPTS_LIMIT: '1000',
  FRONTEND_URL: BASE_URL,
  LOG_LEVEL: 'warn',
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    // Site, backoffice (/admin/) et API (/api/v1) sur cette seule origine, par le pont du frontend.
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'setup', testMatch: /seed\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      testIgnore: /seed\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    {
      command: `npm run dev --workspace backend -- --port ${API_PORT} --strictPort`,
      url: `${API_BASE}/health`,
      env: backendEnv,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npm run dev --workspace admin -- --port ${ADMIN_PORT} --host 127.0.0.1`,
      url: `http://127.0.0.1:${ADMIN_PORT}/admin/`,
      env: { NUXT_API_INTERNAL_BASE: API_BASE },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: `npm run dev --workspace frontend -- --port ${SITE_PORT} --host 127.0.0.1`,
      url: BASE_URL,
      env: {
        NUXT_API_INTERNAL_BASE: API_BASE,
        NUXT_ADMIN_DEV_BASE: `http://127.0.0.1:${ADMIN_PORT}/admin/`,
      },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
})
