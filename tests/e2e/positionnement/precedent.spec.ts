// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('« Précédent » garde les réponses déjà données', async ({ page }) => {
    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    const next = page.getByRole('button', { name: 'Suivant' })

    // 1. Répondre à la question 1 (« J’ai suivi quelques tutoriels ») et passer à la question 2
    await page.getByRole('radio', { name: 'J’ai suivi quelques tutoriels' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 2 sur 8')).toBeVisible()

    // 2. Cliquer « Précédent »
    await page.getByRole('button', { name: 'Précédent' }).click()

    await expect(page.getByText('Test de positionnement · question 1 sur 8')).toBeVisible()
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(1)
    await expect(page.getByRole('radio', { name: 'J’ai suivi quelques tutoriels' })).toBeChecked()
    await expect(next).toBeEnabled()

    // 3. Cliquer Suivant
    await next.click()

    await expect(page.getByText('Test de positionnement · question 2 sur 8')).toBeVisible()
  })
})
