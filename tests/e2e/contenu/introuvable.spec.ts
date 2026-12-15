// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

const ADRESSES_INTROUVABLES: ReadonlyArray<string> = [
  '/parcours/inconnu',
  '/parcours/javascript/syntaxe-et-nommage/lecon/inexistante',
  '/parcours/javascript/inexistant/lecon/syntaxe-et-nommage',
  '/parcours/javascript/variables/lecon/syntaxe-et-nommage',
  '/parcours/javascript/variables/inexistant',
  '/connaissance/javascript/inexistante',
  '/parcours/javascript/inexistant',
  '/parcours/inconnu/variables',
  '/connaissance/a/b/c',
]

test.describe('Adresses anciennes et introuvables', () => {
  test('un parcours, un chapitre, une leçon ou un exercice inexistants donnent 404', async ({ page, request }) => {
    // 1. Ouvrir successivement les adresses inexistantes
    for (const adresse of ADRESSES_INTROUVABLES) {
      const response = await page.goto(adresse, { waitUntil: 'networkidle' })
      expect(response?.status(), adresse).toBe(404)
      await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' }), adresse).toBeVisible()
      await expect(page, adresse).toHaveTitle(/^Page introuvable/)
      await expect(page.getByText('Cette adresse ne mène à aucune page.'), adresse).toBeVisible()
      const main = page.getByRole('main')
      await expect(main.getByRole('link', { name: 'Voir les parcours' }), adresse).toHaveAttribute('href', '/parcours')
      await expect(main.getByRole('link', { name: 'Accueil' }), adresse).toHaveAttribute('href', '/')
    }

    // 2. Ouvrir /connaissance/inconnu
    const redirection = await request.get('/connaissance/inconnu', { maxRedirects: 0 })
    expect(redirection.status()).toBe(301)
    const location = redirection.headers()['location'] ?? ''
    expect(location.replace(/^https?:\/\/[^/]+/, '')).toBe('/parcours/inconnu')

    const response = await page.goto('/connaissance/inconnu', { waitUntil: 'networkidle' })
    expect(response?.status()).toBe(404)
    await expect(page).toHaveURL(/\/parcours\/inconnu$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible()
  })
})
