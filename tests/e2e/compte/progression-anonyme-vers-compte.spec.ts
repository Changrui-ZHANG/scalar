// spec: specs/inscription-connexion.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, gotoHydrated, uniqueEmail } from './helpers'

test.describe('Inscription et progression anonyme', () => {
  test('la leçon terminée en anonyme passe au compte à l\'inscription', async ({ page }) => {
    const email = uniqueEmail('progression')

    // Lit le localStorage du site ouvert dans la page (clé -> valeur brute).
    const readLocalStorage = async (): Promise<Record<string, string>> => {
      const { origins } = await page.context().storageState()
      const origin = new URL(page.url()).origin
      const items = origins.find((o) => o.origin === origin)?.localStorage ?? []
      return Object.fromEntries(items.map(({ name, value }) => [name, value]))
    }

    // 1. Dans un contexte vierge, ouvrir /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage
    await gotoHydrated(page, '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Syntaxe et conventions de nommage' }),
    ).toBeVisible()

    // 2. Cliquer « Terminer la leçon et continuer »
    const completion = page.waitForResponse(
      (res) =>
        res.url().includes('/lessons/syntaxe-et-nommage/completions') &&
        res.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()
    const completionResponse = await completion
    expect(completionResponse.status()).toBe(200)
    const learnerId = completionResponse.request().headers()['x-learner-id']
    expect(learnerId).toBeTruthy()

    await expect(page).toHaveURL(/\/parcours\/javascript\/variables\/lecon\/variables-et-types-primitifs$/)
    const anonymousStorage = await readLocalStorage()
    expect(anonymousStorage['scalar:learner:v1']).toBe(learnerId)
    expect(anonymousStorage['scalar:progress:v4']).toContain('lesson:syntaxe-et-nommage:syntaxe-et-nommage')

    // 3. Ouvrir /inscription, s'inscrire avec un email unique
    await gotoHydrated(page, '/inscription')
    const main = page.getByRole('main')
    await main.getByRole('textbox', { name: 'Adresse email' }).fill(email)
    await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)
    const register = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    )
    await main.getByRole('button', { name: 'Créer mon compte' }).click()
    const registerResponse = await register
    expect(registerResponse.status()).toBe(201)
    expect(registerResponse.request().headers()['x-learner-id']).toBe(learnerId)

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('banner').getByRole('link', { name: email })).toBeVisible()
    expect(await readLocalStorage()).not.toHaveProperty('scalar:learner:v1')

    // 4. Lire GET /api/v1/learners/{id du compte}/progress (id depuis /api/v1/auth/me)
    const meResponse = await page.request.get('/api/v1/auth/me')
    expect(meResponse.status()).toBe(200)
    const accountId = (await meResponse.json()).data.id
    const progressResponse = await page.request.get(`/api/v1/learners/${accountId}/progress`)
    expect(progressResponse.status()).toBe(200)
    expect((await progressResponse.json()).data.lessons).toContainEqual(
      expect.objectContaining({
        track: 'javascript',
        chapter: 'syntaxe-et-nommage',
        lesson: 'syntaxe-et-nommage',
      }),
    )

    // 5. Ouvrir /parcours/javascript
    await gotoHydrated(page, '/parcours/javascript')
    await expect(main.getByText('1 épisode sur 19')).toBeVisible()
    await expect(
      main.getByRole('link', { name: /Syntaxe et nommage.*Terminé/ }),
    ).toBeVisible()
  })
})
