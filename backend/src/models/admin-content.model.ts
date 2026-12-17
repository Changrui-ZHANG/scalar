import type { Chapter, Exercise, Lesson, Track } from '@prisma/client'

import type { ExerciseTestCase } from './test-case.model.ts'

/** Ce qui se publie : statut, et date de premiere publication posee par le service. */
interface PublicationChanges {
  readonly status?: Track['status']
  readonly firstPublishedAt?: Date
}

export type TrackInput = Pick<
  Track,
  'slug' | 'name' | 'summary' | 'programmingLanguage' | 'prerequisiteTrackId'
>
export type TrackChanges = Partial<TrackInput> & PublicationChanges

export type ChapterInput = Pick<Chapter, 'slug' | 'level' | 'title' | 'summary'>
export type ChapterChanges = Partial<ChapterInput> & PublicationChanges

export type LessonInput = Pick<Lesson, 'slug' | 'title' | 'summary' | 'body' | 'lastReviewedAt'>
export type LessonChanges = Partial<LessonInput> & PublicationChanges

export type TestCaseInput = Pick<
  ExerciseTestCase,
  'arguments' | 'expectedResult' | 'isHidden' | 'description'
>

export type ExerciseInput = Pick<
  Exercise,
  'slug' | 'title' | 'instructions' | 'functionName' | 'starterCode' | 'solutionCode' | 'hints'
> & {
  /** L'ordre de la liste donne les positions. */
  readonly testCases: readonly TestCaseInput[]
  readonly generatedByAi?: boolean
}

export type ExerciseChanges = Partial<ExerciseInput> &
  PublicationChanges &
  Partial<Pick<Exercise, 'solutionCheckStatus' | 'solutionCheckedAt'>>

export type SaveOutcome<T> =
  | { readonly status: 'saved'; readonly item: T }
  /** L'element, ou pour une creation de chapitre son parcours. */
  | { readonly status: 'not-found' }
  | { readonly status: 'slug-taken' }
  | { readonly status: 'prerequisite-not-found' }

/** `in-use` : du contenu, un certificat ou un positionnement en depend encore. */
export type DeleteOutcome = 'deleted' | 'not-found' | 'in-use'
