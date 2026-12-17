import type {
  ExerciseTestCase as ExerciseTestCaseRow,
  QuestionnaireTestCase as QuestionnaireTestCaseRow,
} from '@prisma/client'
import { describe, expect, it } from 'vitest'

import { toTestCase } from '../../../../../backend/src/models/test-case.model.ts'

const DATE = new Date('2026-11-01')

const exerciseCaseRow = (values: Partial<ExerciseTestCaseRow> = {}): ExerciseTestCaseRow => ({
  id: 6,
  exerciseId: 5,
  position: 1,
  arguments: [],
  expectedResult: 42,
  isHidden: false,
  description: null,
  createdAt: DATE,
  updatedAt: DATE,
  ...values,
})

const questionnaireCaseRow: QuestionnaireTestCaseRow = {
  id: 7,
  questionId: 3,
  position: 1,
  arguments: [1, 2],
  expectedResult: 3,
  isHidden: true,
  description: 'somme',
  createdAt: DATE,
  updatedAt: DATE,
}

describe('toTestCase', () => {
  it('garde la ligne telle quelle, arguments et résultat JSON compris, même imbriqués, nuls ou vides', () => {
    const row = exerciseCaseRow({
      arguments: [[1, 2], { a: null }, 'x'],
      expectedResult: null,
      description: null,
    })

    expect(toTestCase(row)).toEqual(row)
    expect(toTestCase(exerciseCaseRow({ arguments: [] })).arguments).toEqual([])
    expect(toTestCase(questionnaireCaseRow)).toEqual(questionnaireCaseRow)
  })

  it('refuse une ligne dont les arguments ne sont pas un tableau JSON', () => {
    for (const value of [{ a: 1 }, 42, '[1, 2]', null]) {
      expect(() => toTestCase(exerciseCaseRow({ id: 9, arguments: value }))).toThrow(
        /Cas de test 9/,
      )
      expect(() => toTestCase({ ...questionnaireCaseRow, id: 9, arguments: value })).toThrow(
        TypeError,
      )
    }
  })
})
