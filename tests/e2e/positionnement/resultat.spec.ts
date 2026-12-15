// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

test.describe('Test de positionnement', () => {
  test('répondre au test jusqu\'au résultat et suivre le parcours conseillé', async ({ page }) => {
    // 1. Intercepter POST /api/v1/questionnaire/results pour vider `submissions`, puis ouvrir /positionnement
    // Piston est injoignable en E2E : sans ce relais, l'API répond 503 (Observations 1).
    let relayedBody: { choices: unknown[]; submissions: unknown[] } | undefined
    await page.route('**/api/v1/questionnaire/results', async (route) => {
      relayedBody = route.request().postDataJSON()
      await route.fetch({ postData: JSON.stringify({ ...relayedBody, submissions: [] }) }).then((response) =>
        route.fulfill({ response }),
      )
    })

    await page.goto('/positionnement', { waitUntil: 'networkidle' })

    await expect(page.getByText('Test de positionnement · question 1 sur 8')).toBeVisible()
    await expect(page.getByText('Où en êtes-vous en programmation ?').first()).toBeVisible()
    const next = page.getByRole('button', { name: 'Suivant' })
    await expect(next).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Précédent' })).toHaveCount(0)

    // 2. Choisir les réponses des cinq questions à choix, avec Suivant après chacune
    await page.getByRole('radio', { name: 'Je programme régulièrement, au travail ou en projet' }).click()
    await next.click()
    await page.getByRole('radio', { name: 'TypeScript' }).click()
    await next.click()
    await page.getByRole('radio', { name: '3', exact: true }).click()
    await next.click()
    await page.getByRole('radio', { name: 'Une ReferenceError' }).click()
    await next.click()
    await page.getByRole('radio', { name: '"object"' }).click()
    await next.click()

    await expect(page.getByText('Test de positionnement · question 6 sur 8')).toBeVisible()
    await expect(page.getByText('Somme de deux nombres').first()).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Code de la fonction ajouter' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Essayer' })).toBeVisible()
    await expect(
      page.getByText('Vous pouvez laisser cet exercice de côté : il comptera simplement comme non réussi.'),
    ).toBeVisible()
    await expect(next).toBeEnabled()

    // 3. Cliquer Suivant deux fois, puis « Voir mon résultat »
    await next.click()
    await next.click()
    await page.getByRole('button', { name: 'Voir mon résultat' }).click()

    await expect(page.getByText('Votre résultat')).toBeVisible()
    expect(relayedBody?.choices).toHaveLength(5)
    expect(relayedBody?.submissions).toHaveLength(3)

    await expect(page.getByRole('heading', { name: 'Niveau débutant', level: 1 })).toBeVisible()
    await expect(page.getByText('Score : 40 sur 100.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Parcours conseillé : JavaScript', level: 2 })).toBeVisible()
    await expect(page.getByText('Commencez au chapitre « Syntaxe et nommage ».')).toBeVisible()

    const exercises = page.getByRole('listitem')
    await expect(exercises.filter({ hasText: 'Somme de deux nombres' }).filter({ hasText: '0 cas sur 4' })).toBeVisible()
    await expect(exercises.filter({ hasText: 'Palindrome' }).filter({ hasText: '0 cas sur 6' })).toBeVisible()
    await expect(exercises.filter({ hasText: 'Factorielle' }).filter({ hasText: '0 cas sur 4' })).toBeVisible()

    // 4. Cliquer « Commencer JavaScript »
    await page.getByRole('link', { name: 'Commencer JavaScript' }).click()

    await expect(page).toHaveURL('/parcours/javascript#syntaxe-et-nommage')
    await expect(page.getByRole('heading', { name: 'JavaScript', level: 1 })).toBeVisible()
  })
})
