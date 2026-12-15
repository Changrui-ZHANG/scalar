// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, uniqueEmail } from './helpers'

test.describe('Inscription et progression anonyme', () => {
  test("l'inscription garde l'adresse de retour ?redirect=", async ({ page, browser, baseURL }) => {
    // 1. Ouvrir /inscription?redirect=/compte et s'inscrire avec un email unique
    const email = uniqueEmail('redirect')
    await gotoHydrated(page, '/inscription?redirect=/compte')
    const main = page.getByRole('main')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const register = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    expect((await register).status()).toBe(201)

    await expect(page).toHaveURL(/\/compte$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Mon compte' })).toBeVisible()
    await expect(page.getByRole('main').getByText(email)).toBeVisible()

    // 2. Dans un nouveau contexte, ouvrir /inscription?redirect=//evil.example et s'inscrire
    const otherContext = await browser.newContext({ baseURL })
    try {
      const otherPage = await otherContext.newPage()
      const otherEmail = uniqueEmail('redirect-externe')
      await gotoHydrated(otherPage, '/inscription?redirect=//evil.example')
      const otherMain = otherPage.getByRole('main')
      await otherMain.getByRole('textbox', { name: 'Adresse email' }).fill(otherEmail)
      await otherMain.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
      const otherRegister = otherPage.waitForResponse(
        (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
      )
      await otherMain.getByRole('button', { name: 'Créer mon compte' }).click()
      expect((await otherRegister).status()).toBe(201)

      await expect(otherPage).toHaveURL(`${baseURL}/`)
      await expect(otherPage.getByRole('banner').getByRole('link', { name: otherEmail })).toBeVisible()
    } finally {
      await otherContext.close()
    }
  })
})
