// spec: specs/inscription-connexion.md (Observations, 3)
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, uniqueEmail } from './helpers'

test.describe("Cas d'erreur", () => {
  test("un mot de passe fait seulement d'espaces est refusé à l'inscription", async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('espaces')
    const blank = ' '.repeat(8)
    const main = page.getByRole('main')

    await gotoHydrated(page, '/inscription')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(blank)
    const register = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Créer mon compte' }).click()

    expect((await register).status()).toBe(400)
    await expect(main.getByRole('alert')).toHaveText(
      'Le mot de passe ne peut pas contenir que des espaces.',
    )
    await expect(page).toHaveURL(/\/inscription$/)

    // Aucun compte n'est créé
    const login = await request.post('/api/v1/auth/login', { data: { email, password: blank } })
    expect(login.status()).toBe(401)
  })
})
