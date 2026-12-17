import type {
  ExerciseTestCase as ExerciseTestCaseRow,
  QuestionnaireTestCase as QuestionnaireTestCaseRow,
} from '@prisma/client'
import type { JsonValue } from '@scalar/shared/api'

/** Une ligne de cas de test dont les colonnes JSON sont typees : `arguments` est un tableau. */
export type TypedTestCase<Row> = Omit<Row, 'arguments' | 'expectedResult'> & {
  readonly arguments: readonly JsonValue[]
  readonly expectedResult: JsonValue
}

export type ExerciseTestCase = TypedTestCase<ExerciseTestCaseRow>
export type QuestionnaireTestCase = TypedTestCase<QuestionnaireTestCaseRow>

interface TestCaseRow {
  readonly id: number
  readonly arguments: unknown
  readonly expectedResult: unknown
}

/** Prisma type une colonne JSON sans plus de precision : la forme est verifiee ici. */
export function toTestCase<Row extends TestCaseRow>(row: Row): TypedTestCase<Row> {
  if (!Array.isArray(row.arguments)) {
    throw new TypeError(`Cas de test ${row.id} : arguments n'est pas un tableau JSON`)
  }
  return row as unknown as TypedTestCase<Row>
}
