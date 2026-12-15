// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, uniqueEmail } from './helpers'

test.describe('Inscription et progression anonyme', () => {
  test("un visiteur crée son compte depuis /inscription et arrive connecté sur l'accueil", async ({ page }) => {
    const email = uniqueEmail('inscription')

    // 1. Ouvrir /inscription et attendre la fin de l'hydratation
    await gotoHydrated(page, '/inscription')
    const main = page.getByRole('main')
    await expect(page.getByRole('heading', { level: 1, name: 'Créer un compte' })).toBeVisible()
    await expect(main.getByRole('textbox', { name: 'Adresse email' })).toBeVisible()
    await expect(main.getByRole('textbox', { name: 'Mot de passe' })).toBeVisible()
    await expect(main.getByText('8 caractères au moins.')).toBeVisible()
    await expect(main.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/connexion')

    // 2. Saisir un email unique et le mot de passe, puis cliquer « Créer mon compte »
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const register = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await register).status()).toBe(201)

    await expect(page).toHaveURL(/\/$/)
    const header = page.getByRole('banner')
    await expect(header.getByRole('link', { name: email })).toBeVisible()
    await expect(header.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Se connecter' })).toHaveCount(0)

    // 3. Ouvrir /compte
    await gotoHydrated(page, '/compte')
    await expect(page.getByRole('heading', { level: 1, name: 'Mon compte' })).toBeVisible()
    await expect(page.getByRole('main').getByText(email)).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Double authentification' }).getByText('Inactive'),
    ).toBeVisible()
  })
})
