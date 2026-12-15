// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, uniqueEmail } from './helpers'

test.describe("Cas d'erreur", () => {
  test("champs invalides à l'inscription", async ({ page, request }) => {
    const main = page.getByRole('main')
    const isRegister = (res: { url(): string; request(): { method(): string } }) =>
      res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST'

    // 1. Sur /inscription, cliquer « Créer mon compte » avec les deux champs vides
    await gotoHydrated(page, '/inscription')
    const emptyForm = page.waitForResponse(isRegister)
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await emptyForm).status()).toBe(400)
    await expect(main.getByRole('alert')).toHaveText('Adresse email invalide.')

    // 2. Saisir « pas-un-email » et « motdepasse123 », soumettre
    await main.getByRole('textbox', { name: 'Adresse email' }).fill('pas-un-email')
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill('motdepasse123')
    const badEmail = page.waitForResponse(isRegister)
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await badEmail).status()).toBe(400)
    await expect(main.getByRole('alert')).toHaveText('Adresse email invalide.')

    // 3. Saisir un email valide unique et « 1234567 » (7 caractères), soumettre
    const email = uniqueEmail('champs-inscription')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill('1234567')
    const shortPassword = page.waitForResponse(isRegister)
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await shortPassword).status()).toBe(400)
    await expect(main.getByRole('alert')).toHaveText(
      'Le mot de passe doit contenir entre 8 et 128 caractères.',
    )
    await expect(page).toHaveURL(/\/inscription$/)

    // Aucun compte n'est créé : la connexion avec cet email est refusée
    const login = await request.post('/api/v1/auth/login', { data: { email, password: '1234567' } })
    expect(login.status()).toBe(401)
  })
})
