// Sortie destinee au navigateur : jamais la solution ni les cas caches.

import { randomUUID } from 'node:crypto'

import type { ProgrammingLanguage } from '@scalar/shared/enums'
import type { Chapter } from '../entity/chapter.entity.ts'
import type { Exercise } from '../entity/exercise.entity.ts'
import type { Track } from '../entity/track.entity.ts'
import type { ExerciseRepository } from '../repository/exercise.repository.ts'
import type { TrackRepository } from '../repository/track.repository.ts'
import { executeCode, toJavaScript } from './execution.service.ts'
import type { TrackLink } from './track.service.ts'
import { rank, toTrackLink } from './track.service.ts'
import type { VerificationCase, VerificationResult } from './verification.service.ts'
import { buildHarness, readVerdict } from './verification.service.ts'

export interface TestCaseView {
  readonly arguments: readonly unknown[]
  readonly expectedResult: unknown
  readonly description: string | null
}

export interface PublicExercise {
  readonly slug: string
  readonly title: string
  readonly number: number
  readonly instructions: string
  readonly functionName: string
  readonly starterCode: string
  readonly hints: readonly string[]
  readonly testCases: readonly TestCaseView[]
  /** Nombre de cas caches : le site affiche « + n cas caches », sans jamais les reveler. */
  readonly hiddenTestCaseCount: number
  readonly track: TrackLink & { readonly programmingLanguage: ProgrammingLanguage }
  readonly chapter: { readonly slug: string; readonly title: string; readonly number: number }
  readonly next: { readonly chapterSlug: string; readonly slug: string } | null
}

export interface ExerciseToVerify {
  readonly exerciseId: number
  readonly functionName: string
  readonly programmingLanguage: ProgrammingLanguage
  readonly cases: readonly VerificationCase[]
}

export type Verification =
  | { readonly ok: true; readonly result: VerificationResult }
  | { readonly ok: false; readonly error: string }

/** L'id de l'exercice corrige sert a enregistrer la tentative ; il ne part pas au navigateur. */
export type ExerciseVerification =
  | { readonly ok: true; readonly result: VerificationResult; readonly exerciseId: number }
  | { readonly ok: false; readonly error: string }

interface Located {
  readonly track: Track
  readonly programmingLanguage: ProgrammingLanguage
  readonly chapter: Chapter
  readonly exercise: Exercise
}

export class ExerciseService {
  private readonly tracks: TrackRepository
  private readonly exercises: ExerciseRepository

  constructor(tracks: TrackRepository, exercises: ExerciseRepository) {
    this.tracks = tracks
    this.exercises = exercises
  }

  async getExercise(
    trackSlug: string,
    chapterSlug: string,
    exerciseSlug: string,
  ): Promise<PublicExercise | null> {
    const located = await this.locate(trackSlug, chapterSlug, exerciseSlug)
    if (!located) {
      return null
    }
    const { track, programmingLanguage, chapter, exercise } = located
    const chapters = await this.tracks.listChapters(track.id)
    const siblings = await this.exercises.listExercises(chapter.id)
    const testCases = await this.exercises.listTestCases(exercise.id)

    let hiddenTestCaseCount = 0
    for (const testCase of testCases) {
      if (testCase.isHidden) {
        hiddenTestCaseCount += 1
      }
    }

    return {
      slug: exercise.slug,
      title: exercise.title,
      number: rank(siblings, exercise),
      instructions: exercise.instructions,
      functionName: exercise.functionName,
      starterCode: exercise.starterCode,
      hints: exercise.hints,
      testCases: testCases
        .filter((t) => !t.isHidden)
        .map((t) => ({
          arguments: t.arguments,
          expectedResult: t.expectedResult,
          description: t.description,
        })),
      hiddenTestCaseCount,
      track: { ...toTrackLink(track), programmingLanguage },
      chapter: { slug: chapter.slug, title: chapter.title, number: rank(chapters, chapter) },
      next: await this.findNext(exercise, siblings, chapter, chapters),
    }
  }

  /** Solution d'un exercice publie ; le controleur la reserve aux comptes Premium. */
  async getSolution(
    trackSlug: string,
    chapterSlug: string,
    exerciseSlug: string,
  ): Promise<{ readonly solutionCode: string } | null> {
    const located = await this.locate(trackSlug, chapterSlug, exerciseSlug)
    return located && { solutionCode: located.exercise.solutionCode }
  }

  async findForVerification(
    trackSlug: string,
    chapterSlug: string,
    exerciseSlug: string,
  ): Promise<ExerciseToVerify | null> {
    const located = await this.locate(trackSlug, chapterSlug, exerciseSlug)
    if (!located) {
      return null
    }
    const testCases = await this.exercises.listTestCases(located.exercise.id)
    return {
      exerciseId: located.exercise.id,
      functionName: located.exercise.functionName,
      programmingLanguage: located.programmingLanguage,
      cases: testCases.map((t) => ({
        arguments: t.arguments,
        expectedResult: t.expectedResult,
        description: t.description,
        isHidden: t.isHidden,
      })),
    }
  }

  async verify(
    trackSlug: string,
    chapterSlug: string,
    exerciseSlug: string,
    code: string,
    onRun: () => void = () => {},
  ): Promise<ExerciseVerification | null> {
    const target = await this.findForVerification(trackSlug, chapterSlug, exerciseSlug)
    if (!target) {
      return null
    }
    const converted = toJavaScript(target.programmingLanguage, code)
    if (!converted.ok) {
      return converted
    }
    const marker = `__scalar_${randomUUID()}__`
    const harness = buildHarness(converted.code, target.functionName, target.cases, marker)
    onRun()
    const execution = await executeCode(harness)
    return {
      ok: true,
      result: readVerdict(execution, target.functionName, target.cases, marker),
      exerciseId: target.exerciseId,
    }
  }

  private async locate(
    trackSlug: string,
    chapterSlug: string,
    exerciseSlug: string,
  ): Promise<Located | null> {
    const track = await this.tracks.findTrackBySlug(trackSlug)
    const programmingLanguage = track?.programmingLanguage
    if (!track || !programmingLanguage) {
      return null
    }
    const chapter = await this.tracks.findChapter(track.id, chapterSlug)
    const exercise = chapter && (await this.exercises.findExercise(chapter.id, exerciseSlug))
    if (!chapter || !exercise) {
      return null
    }
    return { track, programmingLanguage, chapter, exercise }
  }

  private async findNext(
    exercise: Exercise,
    siblings: readonly Exercise[],
    chapter: Chapter,
    chapters: readonly Chapter[],
  ): Promise<PublicExercise['next']> {
    const nextInChapter = siblings[rank(siblings, exercise)]
    if (nextInChapter) {
      return { chapterSlug: chapter.slug, slug: nextInChapter.slug }
    }

    for (const next of chapters.slice(rank(chapters, chapter))) {
      const [first] = await this.exercises.listExercises(next.id)
      if (first) {
        return { chapterSlug: next.slug, slug: first.slug }
      }
    }
    return null
  }
}
