import type { ChapterLevel, Placement as PlacementRow } from '@prisma/client'

export type PlacementLevel = Exclude<ChapterLevel, 'ecosystem'>

export type Placement = Omit<PlacementRow, 'level'> & { readonly level: PlacementLevel }

/** Toujours anonyme a l'enregistrement : un compte le reprend ensuite. */
export type NewPlacement = Omit<Placement, 'id' | 'userId'>

/** Le controle CHECK de la base interdit `ecosystem` : verifie ici pour le type. */
export function toPlacement(row: PlacementRow): Placement {
  const { level } = row
  if (level === 'ecosystem') {
    throw new TypeError(`Positionnement ${row.id} : niveau ecosystem impossible`)
  }
  return { ...row, level }
}
