// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe("Cas d'erreur", () => {
  test('mauvais mot de passe : message générique, pas de connexion', async ({ page, request }) => {
    const email = uniqueEmail('mauvais-mdp')
    await registerViaApi(request, email)

    const main = page.getByRole('main')
    const header = page.getByRole('banner')
    const isLogin = (res: { url(): string; request(): { method(): string } }) =>
      res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST'

    // 1. Sur /connexion, saisir l'email d'un compte existant et « mauvaismotdepasse », cliquer « Se connecter »
    await gotoHydrated(page, '/connexion')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill('mauvaismotdepasse')
    const wrongPassword = page.waitForResponse(isLogin)
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await wrongPassword).status()).toBe(401)

    await expect(main.getByRole('alert')).toHaveText('Email ou mot de passe incorrect.')
    await expect(page).toHaveURL(/\/connexion$/)
    await expect(header.getByRole('link', { name: 'Se connecter' })).toBeVisible()

    // 2. Recommencer avec un email inconnu
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(uniqueEmail('inconnu'))
    const unknownEmail = page.waitForResponse(isLogin)
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await unknownEmail).status()).toBe(401)

    await expect(main.getByRole('alert')).toHaveText('Email ou mot de passe incorrect.')
  })
})
