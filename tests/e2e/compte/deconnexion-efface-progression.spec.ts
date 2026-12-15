// spec: specs/inscription-connexion.md (Observations, 7)
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe('Déconnexion et connexion', () => {
  test('la déconnexion efface la progression du navigateur', async ({ page }) => {
    const email = uniqueEmail('deconnexion-progression')
    const main = page.getByRole('main')
    const header = page.getByRole('banner')
    const chapterDone = main.getByRole('link', { name: /Syntaxe et nommage.*Terminé/ })
    const storedProgress = () => page.evaluate(() => localStorage.getItem('scalar:progress:v4'))

    // Une leçon terminée, puis un compte : la progression est dans le navigateur
    await gotoHydrated(page, '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage')
    const completion = page.waitForResponse(
      (res) =>
        res.url().includes('/lessons/syntaxe-et-nommage/completions') &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()
    expect((await completion).status()).toBe(200)
    await registerViaApi(page.request, email)

    await gotoHydrated(page, '/parcours/javascript')
    await expect(header.getByRole('link', { name: email })).toBeVisible()
    await expect(chapterDone).toBeVisible()

    // Se déconnecter
    const logout = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/logout') && res.request().method() === 'POST',
    )
    await header.getByRole('button', { name: 'Se déconnecter' }).click()
    expect((await logout).ok()).toBe(true)
    await expect(header.getByRole('link', { name: 'Se connecter' })).toBeVisible()

    // Plus rien du compte précédent, ni à l'écran ni dans le stockage, même après rechargement
    await expect(chapterDone).toHaveCount(0)
    expect(await storedProgress()).toBeNull()
    await gotoHydrated(page, '/parcours/javascript')
    await expect(main.getByText('0 épisodes sur 19 · 0 %')).toBeVisible()
    await expect(chapterDone).toHaveCount(0)
  })
})
