// spec: specs/inscription-connexion.md (Observations, 9)
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'
import { gotoHydrated, registerViaApi, uniqueEmail } from './helpers'

test.describe('Déconnexion et connexion', () => {
  test('une fois connecté, /connexion et /inscription renvoient ailleurs', async ({
    page,
    baseURL,
  }) => {
    await registerViaApi(page.request, uniqueEmail('connecte'))

    await gotoHydrated(page, '/connexion')
    await expect(page).toHaveURL(`${baseURL}/`)

    await gotoHydrated(page, '/inscription')
    await expect(page).toHaveURL(`${baseURL}/`)

    // ?redirect= est suivi s'il reste sur le site
    await gotoHydrated(page, '/connexion?redirect=/compte')
    await expect(page).toHaveURL(`${baseURL}/compte`)

    await gotoHydrated(page, '/inscription?redirect=//evil.example')
    await expect(page).toHaveURL(`${baseURL}/`)
  })
})
