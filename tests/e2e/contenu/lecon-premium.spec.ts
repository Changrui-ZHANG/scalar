// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Catalogue et pages de parcours', () => {
  test('une leçon Premium répond 403 avec l\'offre', async ({ page }) => {
    // 1. Ouvrir /parcours/javascript/prototypes/lecon/prototypes
    const response = await page.goto('/parcours/javascript/prototypes/lecon/prototypes', {
      waitUntil: 'networkidle',
    })

    expect(response?.status()).toBe(403)

    const main = page.getByRole('main')
    await expect(
      main.getByRole('heading', { name: 'Chapitre réservé aux abonnés Premium', level: 1 }),
    ).toBeVisible()
    await expect(main.getByRole('link', { name: 'Voir l’offre Premium' })).toHaveAttribute('href', '/premium')
    await expect(main.getByRole('link', { name: 'Se connecter' })).toBeVisible()
  })
})
