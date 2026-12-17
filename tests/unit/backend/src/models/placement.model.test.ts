import type { Placement as PlacementRow } from '@prisma/client'
import { describe, expect, it } from 'vitest'

import { toPlacement } from '../../../../../backend/src/models/placement.model.ts'

const placementRow: PlacementRow = {
  id: 8,
  score: 74,
  level: 'intermediate',
  trackId: 1,
  declared: 1 / 3,
  knowledge: 1,
  practical: 0.9,
  userId: null,
  createdAt: new Date('2026-11-06'),
}

describe('toPlacement', () => {
  it('garde chaque valeur telle quelle', () => {
    expect(toPlacement(placementRow)).toEqual(placementRow)
  })

  it('refuse le niveau ecosystem, que le questionnaire ne donne jamais', () => {
    expect(() => toPlacement({ ...placementRow, level: 'ecosystem' })).toThrow(/ecosystem/)
  })
})
