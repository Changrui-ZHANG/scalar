// spec: specs/inscription-connexion.md (Observations, 1)
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { PASSWORD, uniqueEmail } from './helpers'

// Sans JavaScript, le formulaire est soumis en HTML natif : c'est ce qui arrive avant l'hydratation.
test.use({ javaScriptEnabled: false })

const FORMS = [
  { path: '/inscription', button: 'Créer mon compte' },
  { path: '/connexion', button: 'Se connecter' },
]

test.describe('Formulaires du compte avant hydratation', () => {
  for (const { path, button } of FORMS) {
    test(`${path} : le mot de passe ne part jamais dans l'URL`, async ({ page }) => {
      await page.goto(path)
      const main = page.getByRole('main')
      await main.getByRole('textbox', { name: 'Adresse email' }).fill(uniqueEmail('hors-url'))
      await main.getByRole('textbox', { name: 'Mot de passe' }).fill(PASSWORD)

      const submitted = page.waitForRequest((req) => req.isNavigationRequest())
      await main.getByRole('button', { name: button }).click()
      const request = await submitted

      expect(request.url()).not.toContain('password=')
      expect(request.url()).not.toContain(PASSWORD)
      expect(page.url()).not.toContain(PASSWORD)
    })
  }
})
