// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

const LESSON = '/parcours/javascript/syntaxe-et-nommage/lecon/syntaxe-et-nommage'

const REDIRECTIONS: ReadonlyArray<readonly [string, number, string]> = [
  ['/connaissance', 301, '/parcours'],
  ['/connaissance/', 301, '/parcours'],
  ['/connaissance/javascript', 301, '/parcours/javascript'],
  ['/connaissance/javascript/syntaxe-et-nommage', 301, LESSON],
  ['/parcours/javascript/lecon/syntaxe-et-nommage', 301, LESSON],
  ['/parcours/javascript/variables', 301, '/parcours/javascript#variables'],
]

test.describe('Adresses anciennes et introuvables', () => {
  test('les anciennes adresses /connaissance redirigent en 301', async ({ page, request }) => {
    // 1. Demander sans suivre les redirections les anciennes adresses
    for (const [from, status, location] of REDIRECTIONS) {
      const response = await request.get(from, { maxRedirects: 0 })
      expect(response.status(), from).toBe(status)
      const header = response.headers()['location'] ?? ''
      expect(header.replace(/^https?:\/\/[^/]+/, ''), from).toBe(location)
    }

    // 2. Ouvrir /connaissance/javascript/syntaxe-et-nommage dans le navigateur
    await page.goto('/connaissance/javascript/syntaxe-et-nommage', { waitUntil: 'networkidle' })
    await expect(page).toHaveURL(new RegExp(`${LESSON}$`))
    await expect(
      page.getByRole('heading', { level: 1, name: 'Syntaxe et conventions de nommage' }),
    ).toBeVisible()
  })
})
