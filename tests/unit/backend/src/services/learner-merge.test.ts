import { describe, expect, it } from 'vitest'

import {
  earliest,
  mergeExerciseProgress,
} from '../../../../../backend/src/services/learner.service.ts'

const day = (n: number): Date => new Date(`2026-11-0${n}T10:00:00Z`)

describe('earliest', () => {
  it('garde la date la plus ancienne, ou celle qui existe', () => {
    expect(earliest(day(2), day(1))).toEqual(day(1))
    expect(earliest(day(1), day(2))).toEqual(day(1))
    expect(earliest(null, day(3))).toEqual(day(3))
    expect(earliest(day(3), null)).toEqual(day(3))
    expect(earliest(null, null)).toBeNull()
  })
})

describe('mergeExerciseProgress', () => {
  it('additionne les tentatives, garde la première réussite et la dernière tentative', () => {
    const account = { attempts: 2, firstPassedAt: null, lastAttemptAt: day(4) }
    const anonymous = { attempts: 3, firstPassedAt: day(2), lastAttemptAt: day(3) }

    expect(mergeExerciseProgress(account, anonymous)).toEqual({
      attempts: 5,
      firstPassedAt: day(2),
      lastAttemptAt: day(4),
    })
    expect(mergeExerciseProgress(anonymous, account)).toEqual({
      attempts: 5,
      firstPassedAt: day(2),
      lastAttemptAt: day(4),
    })
  })

  it('ne modifie aucune des deux lignes', () => {
    const into = Object.freeze({ attempts: 1, firstPassedAt: day(1), lastAttemptAt: day(1) })
    const from = Object.freeze({ attempts: 1, firstPassedAt: null, lastAttemptAt: day(2) })

    expect(() => mergeExerciseProgress(into, from)).not.toThrow()
    expect(into.attempts).toBe(1)
  })
})
