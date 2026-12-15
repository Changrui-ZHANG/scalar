// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('sans moteur d\'exécution, le résultat échoue avec un message', async ({ page }) => {
    // Aucune interception : Piston est injoignable en E2E, l'API répond réellement 503 (Observation 1).
    const unavailable = page.getByRole('alert').filter({
      hasText: 'Le moteur d’exécution est momentanément indisponible.',
    })

    // 1. Sans interception, répondre aux cinq questions à choix, arriver à la question 6 et cliquer « Essayer »
    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    const next = page.getByRole('button', { name: 'Suivant' })
    await page.getByRole('radio', { name: 'Je programme régulièrement, au travail ou en projet' }).click()
    await next.click()
    await page.getByRole('radio', { name: 'TypeScript' }).click()
    await next.click()
    await page.getByRole('radio', { name: '3', exact: true }).click()
    await next.click()
    await page.getByRole('radio', { name: 'Une ReferenceError' }).click()
    await next.click()
    await page.getByRole('radio', { name: '"object"' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 6 sur 8')).toBeVisible()

    const verification = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/questionnaire/exercises/6/verifications') &&
        response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Essayer' }).click()

    expect((await verification).status()).toBe(503)
    await expect(unavailable).toBeVisible()

    // 2. Cliquer Suivant deux fois puis « Voir mon résultat »
    await next.click()
    await next.click()

    const results = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/questionnaire/results') && response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Voir mon résultat' }).click()

    const response = await results
    expect(response.status()).toBe(503)
    expect(await response.request().headerValue('x-learner-id')).toBeTruthy()

    await expect(unavailable).toBeVisible()
    await expect(page.getByText('Test de positionnement · question 8 sur 8')).toBeVisible()
    await expect(page.getByText('Votre résultat')).toHaveCount(0)
  })
})
