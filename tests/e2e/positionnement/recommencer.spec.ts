// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('« Recommencer le test » efface les réponses', async ({ page }) => {
    // 1. Avec l'interception de 4.1, répondre « Je n’ai jamais programmé », « JavaScript », « 2 », « Elle affiche 2 », « "null" », passer les exercices et cliquer « Voir mon résultat »
    // Piston est injoignable en E2E : sans ce relais, l'API répond 503 (Observations 1).
    await page.route('**/api/v1/questionnaire/results', async (route) => {
      const body = route.request().postDataJSON()
      await route.fetch({ postData: JSON.stringify({ ...body, submissions: [] }) }).then((response) =>
        route.fulfill({ response }),
      )
    })

    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    const next = page.getByRole('button', { name: 'Suivant' })
    await page.getByRole('radio', { name: 'Je n’ai jamais programmé' }).click()
    await next.click()
    await page.getByRole('radio', { name: 'JavaScript' }).click()
    await next.click()
    await page.getByRole('radio', { name: '2', exact: true }).click()
    await next.click()
    await page.getByRole('radio', { name: 'Elle affiche 2' }).click()
    await next.click()
    await page.getByRole('radio', { name: '"null"' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 6 sur 8')).toBeVisible()
    await next.click()
    await next.click()
    await page.getByRole('button', { name: 'Voir mon résultat' }).click()

    await expect(page.getByRole('heading', { name: 'Niveau débutant', level: 1 })).toBeVisible()
    await expect(page.getByText('Score : 0 sur 100.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Parcours conseillé : JavaScript', level: 2 })).toBeVisible()

    // 2. Cliquer « Recommencer le test »
    await page.getByRole('button', { name: 'Recommencer le test' }).click()

    await expect(page.getByText('Test de positionnement · question 1 sur 8')).toBeVisible()
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(next).toBeDisabled()
  })
})
