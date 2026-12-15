// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('recharger la page en cours de test repart de zéro', async ({ page }) => {
    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    const next = page.getByRole('button', { name: 'Suivant' })

    // 1. Répondre aux questions 1 et 2, arriver à la question 3
    await page.getByRole('radio', { name: 'J’ai suivi quelques tutoriels' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 2 sur 8')).toBeVisible()

    await page.getByRole('radio', { name: 'JavaScript' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 3 sur 8')).toBeVisible()

    // 2. Recharger la page (comportement actuel : voir Observation 2)
    await page.reload({ waitUntil: 'networkidle' })

    await expect(page.getByText('Test de positionnement · question 1 sur 8')).toBeVisible()
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Suivant' })).toBeDisabled()
  })
})
