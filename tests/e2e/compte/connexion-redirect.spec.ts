// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe('Déconnexion et connexion', () => {
  test('la connexion suit ?redirect= et refuse un autre domaine', async ({ page, request, baseURL }) => {
    const email = uniqueEmail('connexion-redirect')
    await registerViaApi(request, email)

    const main = page.getByRole('main')
    const header = page.getByRole('banner')

    // 1. Ouvrir /connexion?redirect=/compte et se connecter avec un compte existant
    await gotoHydrated(page, '/connexion?redirect=/compte')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const firstLogin = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await firstLogin).status()).toBe(200)
    await expect(page).toHaveURL(`${baseURL}/compte`)

    // 2. Se déconnecter, ouvrir /connexion?redirect=//evil.example et se connecter
    const logout = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/logout') && res.request().method() === 'POST',
    )
    await header.getByRole('button', { name: 'Se déconnecter' }).click()
    expect((await logout).ok()).toBe(true)
    await expect(header.getByRole('link', { name: 'Se connecter' })).toBeVisible()

    await gotoHydrated(page, '/connexion?redirect=//evil.example')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const secondLogin = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Se connecter' }).click()
    expect((await secondLogin).status()).toBe(200)
    await expect(page).toHaveURL(`${baseURL}/`)
    await expect(header.getByRole('link', { name: email })).toBeVisible()
  })
})
