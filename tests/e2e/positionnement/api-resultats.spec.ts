// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

const RESULTS = '/api/v1/questionnaire/results'

test.describe('Test de positionnement', () => {
  test("l'API refuse une réponse invalide et accepte un envoi vide", async ({ request }) => {
    // 1. POST avec une option qui n'appartient pas à la question
    const wrongOption = await request.post(RESULTS, {
      data: { choices: [{ questionId: 1, optionId: 9 }], submissions: [] },
    })
    expect(wrongOption.status()).toBe(400)
    const wrongOptionBody = await wrongOption.json()
    expect(wrongOptionBody.success).toBe(false)
    expect(wrongOptionBody.error).toBe('L’option 9 n’appartient pas à la question 1.')

    // 2. POST avec deux choix pour la question 1
    const duplicate = await request.post(RESULTS, {
      data: {
        choices: [
          { questionId: 1, optionId: 1 },
          { questionId: 1, optionId: 2 },
        ],
        submissions: [],
      },
    })
    expect(duplicate.status()).toBe(400)
    const duplicateBody = await duplicate.json()
    expect(duplicateBody.success).toBe(false)
    expect(duplicateBody.error).toBe('La question 1 a plusieurs réponses.')

    // 3. POST avec des listes vides (comportement actuel : Observation 4)
    const empty = await request.post(RESULTS, { data: { choices: [], submissions: [] } })
    expect(empty.status()).toBe(200)
    const emptyBody = await empty.json()
    expect(emptyBody.success).toBe(true)
    expect(emptyBody.data.score).toBe(0)
    expect(emptyBody.data.level).toBe('beginner')
    expect(emptyBody.data.track.slug).toBe('javascript')
  })
})
