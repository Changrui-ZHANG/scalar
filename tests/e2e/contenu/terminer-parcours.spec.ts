// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Leçons, enchaînement et complétion', () => {
  test('terminer le dernier épisode marque le parcours terminé', async ({ page }) => {
    // 1. Ouvrir /parcours/conception/bases-de-la-conception/lecon/nommage-et-lisibilite et cliquer « Terminer la leçon et continuer »
    await page.goto('/parcours/conception/bases-de-la-conception/lecon/nommage-et-lisibilite', {
      waitUntil: 'networkidle',
    })
    await expect(page.getByRole('heading', { name: 'Nommage et lisibilité', level: 1 })).toBeVisible()

    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()

    // Le titre est attendu en plus de l'URL : l'URL change avant le contenu.
    await expect(page).toHaveURL('/parcours/conception/bases-de-la-conception/lecon/architecture-mvc')
    await expect(page.getByRole('heading', { name: 'L’architecture MVC', level: 1 })).toBeVisible()
    await expect(page.getByText('Vous avez atteint la fin du parcours')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Terminer le parcours' })).toBeVisible()

    // 2. Cliquer « Terminer le parcours »
    await page.getByRole('button', { name: 'Terminer le parcours' }).click()

    await expect(page).toHaveURL('/parcours/conception')
    await expect(page.getByRole('heading', { name: 'Conception', level: 1 })).toBeVisible()
    await expect(page.getByText('2 épisodes sur 2 · 100 %')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Revoir le parcours' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Les bases de la conception.*Terminé/ })).toBeVisible()

    // 3. Ouvrir /parcours et choisir le filtre « Terminés »
    await page.goto('/parcours', { waitUntil: 'networkidle' })
    await page.getByRole('radio', { name: 'Terminés' }).click()

    await expect(page.getByRole('link', { name: 'Conception', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'JavaScript', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'TypeScript', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Revoir le parcours' })).toBeVisible()
  })
})
