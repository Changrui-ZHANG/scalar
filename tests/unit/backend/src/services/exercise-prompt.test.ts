import { describe, expect, it } from 'vitest'

import type { ExerciseBrief } from '../../../../../backend/src/services/exercise-generator.ts'
import { userPrompt } from '../../../../../backend/src/services/exercise-prompt.ts'

const BRIEF: ExerciseBrief = {
  topic: 'Somme',
  level: 'beginner',
  language: 'javascript',
  chapterTitle: 'Les boucles',
  chapterSummary: 'for, while',
  takenSlugs: [],
}

describe('userPrompt', () => {
  it('impose le nom de fonction d’un exercice existant', () => {
    expect(userPrompt({ ...BRIEF, functionName: 'somme' })).toContain(
      'Nom de fonction imposé : somme',
    )
  })

  it('laisse l’IA nommer la fonction d’un nouvel exercice', () => {
    expect(userPrompt(BRIEF)).not.toContain('Nom de fonction imposé')
  })
})
