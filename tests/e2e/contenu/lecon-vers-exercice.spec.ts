// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Leçons, enchaînement et complétion', () => {
  test('la leçon suivante peut être un exercice', async ({ page }) => {
    // 1. Ouvrir /parcours/javascript/variables/lecon/variables-et-types-primitifs et cliquer « Terminer la leçon et continuer »
    await page.goto('/parcours/javascript/variables/lecon/variables-et-types-primitifs', {
      waitUntil: 'networkidle',
    })
    await expect(page.getByText('Ensuite · Exercice')).toBeVisible()

    // Quand l'épisode suivant est un exercice, le bouton s'appelle « Terminer la leçon et pratiquer »
    await page.getByRole('button', { name: 'Terminer la leçon et pratiquer' }).click()

    await expect(page).toHaveURL('/parcours/javascript/variables/echanger-valeurs')
    await expect(page.getByRole('heading', { name: 'Échanger deux valeurs', level: 1 })).toBeVisible()
    await expect(page.getByText('Exercice Chapitre 2 · épisode 2 sur 3')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Consigne' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Leçon' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Indices · 0/2' })).toBeVisible()
  })
})
