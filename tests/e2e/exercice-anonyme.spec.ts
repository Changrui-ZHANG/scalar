import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { VerificationResult } from '@scalar/shared/api'

const EXERCISE_URL = '/parcours/javascript/variables/echanger-valeurs'

// Piston simulé : `passedCount` des 3 cas visibles réussis. Ordre de `checks` : exécution,
// fonction définie, puis un élément par cas (voir frontend/app/utils/verification.ts).
function verification(passedCount: number): VerificationResult {
  const run = { stdout: '', stderr: '', output: '', code: 0, signal: null, wall_time: 10 }
  const general = ["Le programme s'exécute", 'La fonction swap est définie'].map((label) => ({
    label,
    passed: true,
    detail: null,
    caseIndex: null,
    actual: null,
  }))
  const cases = [0, 1, 2].map((i) => ({
    label: `cas ${i + 1}`,
    passed: i < passedCount,
    detail: null,
    caseIndex: i,
    actual: null,
  }))
  return {
    passed: passedCount === 3,
    passedCount: passedCount + 2,
    total: 5,
    checks: [...general, ...cases],
    execution: { status: 'OK', label: 'OK', run },
  }
}

// Renvoie le code reçu par chaque vérification simulée.
async function mockVerification(page: Page, result: VerificationResult): Promise<string[]> {
  const sentCode: string[] = []
  await page.unrouteAll()
  await page.route('**/api/v1/tracks/*/chapters/*/exercises/*/verifications', async (route) => {
    sentCode.push((route.request().postDataJSON() as { code: string }).code)
    await route.fulfill({ json: { success: true, data: result } })
  })
  return sentCode
}

async function writeCode(page: Page, code: string): Promise<void> {
  await page.locator('.cm-content').click()
  await page.keyboard.press('ControlOrMeta+a')
  // insertText évite la fermeture automatique des parenthèses de l'éditeur.
  await page.keyboard.insertText(code)
}

test('un visiteur anonyme voit les cas échouer, puis réussit l’exercice', async ({ page }) => {
  await page.goto(EXERCISE_URL)
  await expect(page.getByRole('heading', { level: 1, name: 'Échanger deux valeurs' })).toBeVisible()

  const failing = await mockVerification(page, verification(1))
  await writeCode(page, 'function swap(a, b) {\n  return [a, b]\n}\n')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.getByText('1 cas sur 3 réussis').first()).toBeVisible()
  expect(failing[0]).toContain('return [a, b]')

  const passing = await mockVerification(page, verification(3))
  await writeCode(page, 'function swap(a, b) {\n  return [b, a]\n}\n')
  await page.getByRole('button', { name: 'Vérifier' }).click()
  await expect(page.getByText('Exercice réussi')).toBeVisible()
  expect(passing[0]).toContain('return [b, a]')
})
