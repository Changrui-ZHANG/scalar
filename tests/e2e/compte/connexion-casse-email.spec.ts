// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe('Déconnexion et connexion', () => {
  test("l'email est insensible à la casse à la connexion", async ({ page, request }) => {
    const email = uniqueEmail('casse-email')
    await registerViaApi(request, email)

    // 1. Se connecter avec l'email d'un compte existant écrit en majuscules
    await gotoHydrated(page, '/connexion')
    const main = page.getByRole('main')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email.toUpperCase())
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const login = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await login).status()).toBe(200)

    await expect(page.getByRole('banner').getByRole('link', { name: email, exact: true })).toBeVisible()
  })
})
