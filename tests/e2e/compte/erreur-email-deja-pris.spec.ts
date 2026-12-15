// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe("Cas d'erreur", () => {
  test("email déjà pris à l'inscription", async ({ page, request }) => {
    const email = uniqueEmail('deja-pris')
    await registerViaApi(request, email)

    const main = page.getByRole('main')
    const isRegister = (res: { url(): string; request(): { method(): string } }) =>
      res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST'

    // 1. S'inscrire de nouveau avec le même email et un autre mot de passe
    await gotoHydrated(page, '/inscription')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill('autremotdepasse456')
    const duplicate = page.waitForResponse(isRegister)
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await duplicate).status()).toBe(409)

    await expect(main.getByRole('alert')).toHaveText('Un compte existe déjà avec cette adresse email.')
    await expect(page).toHaveURL(/\/inscription$/)

    // 2. Recommencer avec le même email en majuscules
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email.toUpperCase())
    const duplicateUpper = page.waitForResponse(isRegister)
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await duplicateUpper).status()).toBe(409)

    await expect(main.getByRole('alert')).toHaveText('Un compte existe déjà avec cette adresse email.')
    await expect(page).toHaveURL(/\/inscription$/)
  })
})
