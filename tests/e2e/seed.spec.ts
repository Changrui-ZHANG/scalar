import { test, expect } from '@playwright/test'
import { ADMIN_STATE, E2E_ADMIN } from '../../playwright.config'

// Point de départ des agents Playwright et des tests admin : session admin enregistrée.
test('seed : connexion admin', async ({ page }) => {
  await page.goto('/admin/connexion')
  await page.getByRole('textbox', { name: 'Identifiant' }).fill(E2E_ADMIN.email)
  await page.getByRole('textbox', { name: 'Mot de passe' }).fill(E2E_ADMIN.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()

  await expect(page).not.toHaveURL(/\/admin\/connexion/)
  await page.context().storageState({ path: ADMIN_STATE })
})
