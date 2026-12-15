// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Catalogue et pages de parcours', () => {
  test('/parcours liste les trois parcours avec leur lien de départ', async ({ page }) => {
    // 1. Ouvrir /parcours
    await page.goto('/parcours', { waitUntil: 'networkidle' })

    await expect(page.getByRole('heading', { name: 'Parcours', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Faites le test de positionnement' })).toHaveAttribute(
      'href',
      '/positionnement',
    )

    const tracks = [
      { name: 'JavaScript', href: '/parcours/javascript' },
      { name: 'TypeScript', href: '/parcours/typescript' },
      { name: 'Conception', href: '/parcours/conception' },
    ]
    for (const { name, href } of tracks) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', href)
    }

    await expect(page.getByText('13 chapitres')).toBeVisible()
    await expect(page.getByText('13 leçons')).toBeVisible()
    await expect(page.getByText('6 exercices')).toBeVisible()
    await expect(page.getByText('Conseillé après JavaScript')).toBeVisible()
    await expect(page.getByText('Leçons seulement')).toBeVisible()

    const start = page.getByRole('link', { name: 'Commencer', exact: true })
    await expect(start).toHaveCount(3)
    await expect(start.nth(0)).toHaveAttribute(
      'href',
      '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage',
    )
    await expect(start.nth(1)).toHaveAttribute(
      'href',
      '/parcours/typescript/pourquoi-typer/lecon/pourquoi-typer',
    )
    await expect(start.nth(2)).toHaveAttribute(
      'href',
      '/parcours/conception/bases-de-la-conception/lecon/nommage-et-lisibilite',
    )

    // 2. Cliquer le lien « Commencer » de la carte Conception
    await start.nth(2).click()

    await expect(page.getByRole('heading', { name: 'Nommage et lisibilité', level: 1 })).toBeVisible()
  })
})
