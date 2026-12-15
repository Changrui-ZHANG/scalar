// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Leçons, enchaînement et complétion', () => {
  test('le retour arrière du navigateur ramène à la leçon précédente', async ({ page }) => {
    // 1. Depuis la première leçon JavaScript, cliquer « Terminer la leçon et continuer » et attendre le titre « Variables et types primitifs »
    await page.goto('/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage', {
      waitUntil: 'networkidle',
    })
    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()

    await expect(page).toHaveURL('/parcours/javascript/variables/lecon/variables-et-types-primitifs')
    await expect(
      page.getByRole('heading', { name: 'Variables et types primitifs', level: 1 }),
    ).toBeVisible()

    // 2. Faire page.goBack()
    await page.goBack()

    await expect(page).toHaveURL('/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage')
    await expect(
      page.getByRole('heading', { name: 'Syntaxe et conventions de nommage', level: 1 }),
    ).toBeVisible()
  })
})
