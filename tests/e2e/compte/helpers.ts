import { expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

export const PASSWORD = 'motdepasse123'

// La base scalar_e2e persiste entre les exécutions : un email neuf par test.
export function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@scalar.test`
}

// Attend /auth/me, lu au montage de l'app : avant, un clic soumet le formulaire en HTML natif.
export async function gotoHydrated(page: Page, url: string): Promise<void> {
  const me = page.waitForResponse((res) => res.url().includes('/api/v1/auth/me'))
  await page.goto(url)
  await me
}

// Crée un compte par l'API. Avec `page.request`, le contexte de la page reçoit aussi la session.
export async function registerViaApi(
  request: APIRequestContext,
  email: string,
  password = PASSWORD,
): Promise<void> {
  const res = await request.post('/api/v1/auth/register', { data: { email, password } })
  expect(res.status()).toBe(201)
}
