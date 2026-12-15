// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, uniqueEmail } from './helpers'

test.describe('Déconnexion et connexion', () => {
  test('se déconnecter puis se reconnecter depuis /connexion retrouve la progression', async ({
    page,
    browser,
    baseURL,
  }) => {
    // Deux navigateurs et une inscription : dépasse 30 s quand toute la suite tourne en parallèle
    test.slow()
    const email = uniqueEmail('deconnexion')

    // 1. Préparer un compte : terminer en anonyme la leçon syntaxe-et-nommage puis s'inscrire
    await gotoHydrated(page, '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage')
    const completion = page.waitForResponse(
      (res) =>
        res.url().includes('/lessons/syntaxe-et-nommage/completions') &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()
    expect((await completion).status()).toBe(200)

    await gotoHydrated(page, '/inscription')
    const main = page.getByRole('main')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const register = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await register).status()).toBe(201)

    const header = page.getByRole('banner')
    await expect(page).toHaveURL(/\/$/)
    await expect(header.getByRole('link', { name: email })).toBeVisible()

    // 2. Ouvrir /compte et cliquer le bouton « Se déconnecter » de l'en-tête
    await gotoHydrated(page, '/compte')
    const logout = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/logout') && res.request().method() === 'POST',
    )
    await header.getByRole('button', { name: 'Se déconnecter' }).click()
    expect((await logout).ok()).toBe(true)

    await expect(header.getByRole('link', { name: 'Se connecter' })).toBeVisible()
    await expect(page).toHaveURL(/\/compte$/)
    await expect(main.getByText('Connectez-vous pour gérer votre compte.')).toBeVisible()

    // 3. Vider cookies et localStorage (nouvel appareil), ouvrir /connexion, saisir l'email et le mot de passe, cliquer « Se connecter »
    const newDevice = await browser.newContext({ baseURL })
    try {
      const devicePage = await newDevice.newPage()
      await gotoHydrated(devicePage, '/connexion')
      const deviceMain = devicePage.getByRole('main')
      await deviceMain.getByRole('textbox', { name: 'Adresse email' }).fill(email)
      await deviceMain.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
      const login = devicePage.waitForResponse(
        (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
      )
      await deviceMain.getByRole('button', { name: 'Se connecter' }).click()
      expect((await login).status()).toBe(200)

      await expect(devicePage).toHaveURL(`${baseURL}/`)
      await expect(devicePage.getByRole('banner').getByRole('link', { name: email })).toBeVisible()

      // 4. Ouvrir /parcours/javascript
      await gotoHydrated(devicePage, '/parcours/javascript')
      await expect(deviceMain.getByText('1 épisode sur 19 · 5 %')).toBeVisible()
    } finally {
      await newDevice.close()
    }
  })
})
