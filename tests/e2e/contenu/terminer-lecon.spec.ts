// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Leçons, enchaînement et complétion', () => {
  test('terminer une leçon passe à la suivante et enregistre la complétion', async ({ page }) => {
    // 1. Ouvrir /parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage
    await page.goto('/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage', {
      waitUntil: 'networkidle',
    })

    await expect(
      page.getByRole('heading', { name: 'Syntaxe et conventions de nommage', level: 1 }),
    ).toBeVisible()
    await expect(page.getByText('Chapitre 1 · Syntaxe et nommage · épisode 1 sur 1')).toBeVisible()

    const breadcrumb = page.getByRole('navigation', { name: 'Fil d’Ariane' })
    await expect(breadcrumb.getByRole('link', { name: 'Parcours' })).toHaveAttribute('href', '/parcours')
    await expect(breadcrumb.getByRole('link', { name: 'JavaScript' })).toHaveAttribute(
      'href',
      '/parcours/javascript',
    )
    await expect(breadcrumb.getByRole('link', { name: 'Syntaxe et nommage' })).toHaveAttribute(
      'href',
      '/parcours/javascript#syntaxe-et-nommage',
    )

    await expect(page.getByText('Ensuite · Leçon')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Variables et types primitifs', level: 2 })).toBeVisible()

    // 2. Cliquer « Terminer la leçon et continuer »
    const learnerResponse = page.waitForResponse(
      (response) => response.url().endsWith('/api/v1/learners') && response.request().method() === 'POST',
    )
    const completionResponse = page.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith('/api/v1/tracks/javascript/chapters/syntaxe-et-nommage/lessons/syntaxe-et-nommage/completions') &&
        response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Terminer la leçon et continuer' }).click()

    expect((await learnerResponse).status()).toBe(201)
    expect((await completionResponse).status()).toBe(200)

    await expect(page).toHaveURL('/parcours/javascript/variables/lecon/variables-et-types-primitifs')
    await expect(
      page.getByRole('heading', { name: 'Variables et types primitifs', level: 1 }),
    ).toBeVisible()
    await expect(page.getByText('Chapitre 2 · Variables · épisode 1 sur 3')).toBeVisible()

    await expect
      .poll(async () => {
        const progress = await page.evaluate(() => localStorage.getItem('scalar:progress:v4'))
        return progress ? JSON.parse(progress).completed?.javascript : undefined
      })
      .toEqual(expect.arrayContaining(['lesson:syntaxe-et-nommage:syntaxe-et-nommage', 'chapter:syntaxe-et-nommage']))
    expect(await page.evaluate(() => localStorage.getItem('scalar:learner:v1'))).not.toBeNull()

    // 3. Ouvrir /parcours/javascript, puis recharger la page
    await page.goto('/parcours/javascript', { waitUntil: 'networkidle' })
    await expect(page.getByText('1 épisode sur 19 · 5 %')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Reprendre : Variables et types primitifs' })).toBeVisible()

    await page.reload({ waitUntil: 'networkidle' })
    await expect(page.getByText('1 épisode sur 19 · 5 %')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Reprendre : Variables et types primitifs' })).toBeVisible()

    // 4. Revenir à la première leçon
    await page.goto('/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage', {
      waitUntil: 'networkidle',
    })
    await expect(page.getByRole('button', { name: 'Continuer', exact: true })).toBeVisible()

    // 5. Ouvrir /parcours et choisir le filtre « En cours »
    await page.goto('/parcours', { waitUntil: 'networkidle' })
    await page.getByRole('radio', { name: 'En cours' }).click()

    await expect(page.getByRole('link', { name: 'JavaScript', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'TypeScript', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Conception', exact: true })).toHaveCount(0)
  })
})
