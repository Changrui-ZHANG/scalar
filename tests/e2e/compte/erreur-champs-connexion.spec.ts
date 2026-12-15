// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated } from './helpers'

test.describe("Cas d'erreur", () => {
  test('champs invalides à la connexion', async ({ page }) => {
    const main = page.getByRole('main')
    const isLogin = (res: { url(): string; request(): { method(): string } }) =>
      res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'

    // 1. Sur /connexion, soumettre les deux champs vides
    await gotoHydrated(page, '/connexion')
    const emptyForm = page.waitForResponse(isLogin)
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await emptyForm).status()).toBe(400)
    await expect(main.getByRole('alert')).toHaveText('Adresse email invalide.')

    // 2. Saisir « pas-un-email » et un mot de passe, soumettre
    await main.getByRole('textbox', { name: 'Adresse email' }).fill('pas-un-email')
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill('motdepasse123')
    const malformedEmail = page.waitForResponse(isLogin)
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await malformedEmail).status()).toBe(401)
    await expect(main.getByRole('alert')).toHaveText('Email ou mot de passe incorrect.')
  })
})
