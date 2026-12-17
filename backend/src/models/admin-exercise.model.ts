import type { Exercise } from '@prisma/client'

import type { ExerciseTestCase } from './test-case.model.ts'

export type AdminExercise = Exercise & { readonly testCases: readonly ExerciseTestCase[] }
