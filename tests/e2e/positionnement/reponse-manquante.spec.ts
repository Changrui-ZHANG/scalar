// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('une question à choix sans réponse bloque « Suivant »', async ({ page }) => {
    // 1. Ouvrir /positionnement
    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    const next = page.getByRole('button', { name: 'Suivant' })
    await expect(next).toBeDisabled()

    // 2. Choisir « J’ai suivi quelques tutoriels »
    await page.getByRole('radio', { name: 'J’ai suivi quelques tutoriels' }).click()

    await expect(next).toBeEnabled()

    // 3. Cliquer Suivant
    await next.click()

    await expect(page.getByText('Test de positionnement · question 2 sur 8')).toBeVisible()
    await expect(page.getByText('Quel langage voulez-vous apprendre ?').first()).toBeVisible()
    await expect(next).toBeDisabled()
  })
})
