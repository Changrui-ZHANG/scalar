// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Catalogue et pages de parcours', () => {
  test('la page d\'un parcours montre progression, niveaux et chapitres Premium', async ({ page }) => {
    // 1. Ouvrir /parcours/javascript
    await page.goto('/parcours/javascript', { waitUntil: 'networkidle' })

    await expect(page.getByRole('heading', { name: 'JavaScript', level: 1 })).toBeVisible()
    await expect(page.getByText('0 épisodes sur 19 · 0 %')).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Commencer : Syntaxe et conventions de nommage' }),
    ).toHaveAttribute('href', '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage')

    const beginner = page.getByRole('button', { name: 'Débutant 7 chapitres' })
    await expect(beginner).toHaveAttribute('aria-expanded', 'true')
    const beginnerChapters = [
      /^1 Syntaxe et nommage/,
      /^2 Variables/,
      /^3 Conditions/,
      /^4 Boucles/,
      /^5 Fonctions/,
      /^6 Gérer les erreurs/,
      /^7 Classes/,
    ]
    for (const name of beginnerChapters) {
      await expect(page.getByRole('link', { name })).toBeVisible()
    }

    const breadcrumb = page.getByRole('navigation', { name: 'Fil d’Ariane' })
    await expect(breadcrumb.getByRole('link', { name: 'Parcours' })).toHaveAttribute('href', '/parcours')
    await expect(breadcrumb.getByRole('link', { name: 'JavaScript' })).toBeVisible()

    // 2. Cliquer le bouton « Avancé 2 chapitres »
    await page.getByRole('button', { name: 'Avancé 2 chapitres' }).click()

    await expect(page.getByRole('link', { name: /^10 Prototypes.*Premium$/ })).toBeVisible()
    await expect(page.getByRole('link', { name: /^11 Proxy et Reflect.*Premium$/ })).toBeVisible()

    // 3. Ouvrir /parcours/typescript, puis /parcours/conception
    await page.goto('/parcours/typescript', { waitUntil: 'networkidle' })
    await expect(page.getByText('0 épisodes sur 10 · 0 %')).toBeVisible()

    await page.goto('/parcours/conception', { waitUntil: 'networkidle' })
    await expect(page.getByText('0 épisodes sur 2 · 0 %')).toBeVisible()
    await expect(
      page.getByText('Leçons seulement : pas de langage de programmation, donc pas d’exercice'),
    ).toBeVisible()
  })
})
