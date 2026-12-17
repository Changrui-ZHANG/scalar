import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { Prisma } from '@prisma/client'
import type { Chapter, Exercise, Lesson, PrismaClient, Track } from '@prisma/client'
import type { ChapterLevel, ProgrammingLanguage, SolutionCheckStatus } from '@scalar/shared/enums'
import { CHAPTER_LEVELS, PROGRAMMING_LANGUAGES, PUBLICATION_STATUSES } from '@scalar/shared/enums'
import {
  MAX_CASE_JSON_BYTES,
  MAX_EXERCISE_CODE_LENGTH,
  MAX_EXERCISE_INSTRUCTIONS_LENGTH,
  MAX_EXERCISE_TITLE_LENGTH,
  MAX_FUNCTION_NAME_LENGTH,
  MAX_HINT_LENGTH,
  MAX_HINTS,
  MAX_LESSON_BODY_LENGTH,
  MAX_LESSON_SUMMARY_LENGTH,
  MAX_LESSON_TITLE_LENGTH,
  MAX_TEST_CASE_DESCRIPTION_LENGTH,
  MAX_TEST_CASES,
} from '@scalar/shared/limits'
import { z } from 'zod'

import {
  CHAPTER_ORDER,
  FUNCTION_NAME_PATTERN,
  MESSAGES,
  ORDER_BY_POSITION,
  SLUG_PATTERN,
} from '../constants.ts'
import type {
  AdminExercise,
  ChapterChanges,
  ChapterInput,
  DeleteOutcome,
  ExerciseChanges,
  ExerciseInput,
  LessonChanges,
  LessonInput,
  SaveOutcome,
  TestCaseInput,
  TrackChanges,
  TrackInput,
} from '../models/index.ts'
import { toTestCase } from '../models/index.ts'
import type { ExecutionResult } from './execution.service.ts'
import { executeCode, parseSubmission, toJavaScript } from './execution.service.ts'
import type { VerificationCheck, VerificationResult } from './verification.service.ts'
import { buildHarness, readVerdict } from './verification.service.ts'
import { prismaErrorCode } from './utils/prisma-errors.ts'

export type Refusal =
  | 'not-found'
  | 'slug-taken'
  | 'slug-locked'
  | 'prerequisite-not-found'
  | 'own-prerequisite'
  | 'published-once'
  | 'in-use'
  | 'exercise-locked'
  | 'solution-not-checked'
  | 'no-language'
  | 'no-test-cases'
  | 'check-outdated'
  | 'ai-unavailable'
  | 'ai-output-invalid'

type SolutionSource = Pick<ExerciseInput, 'solutionCode' | 'functionName' | 'testCases'>

export interface SolutionCheck {
  readonly exercise: AdminExercise
  readonly passed: boolean
  readonly checks: readonly VerificationCheck[]
  readonly stderr: string
}

export type AdminOutcome<T> =
  | { readonly status: 'saved'; readonly item: T }
  | { readonly status: 'deleted' }
  | { readonly status: 'invalid'; readonly error: string }
  | { readonly status: Refusal }

const slug = z.string().regex(SLUG_PATTERN).max(64)
export const text = (max: number) => z.string().trim().min(1).max(max)
const status = z.enum(PUBLICATION_STATUSES)

const trackFields = {
  slug,
  name: text(100),
  summary: text(500),
  programmingLanguage: z.enum(PROGRAMMING_LANGUAGES).nullable(),
  prerequisiteTrackId: z.int().positive().nullable(),
}
// Strict : une faute de frappe dans un nom de champ est refusee, pas ignoree en silence.
const newTrack = z.strictObject({
  ...trackFields,
  programmingLanguage: trackFields.programmingLanguage.default(null),
  prerequisiteTrackId: trackFields.prerequisiteTrackId.default(null),
})
const trackChanges = z.strictObject(trackFields).partial().extend({ status: status.optional() })

const chapterFields = {
  slug,
  level: z.enum(CHAPTER_LEVELS),
  title: text(100),
  summary: text(500),
}
const newChapter = z.strictObject(chapterFields)
const chapterChanges = z.strictObject(chapterFields).partial().extend({ status: status.optional() })

const lessonFields = {
  slug,
  title: text(MAX_LESSON_TITLE_LENGTH),
  summary: text(MAX_LESSON_SUMMARY_LENGTH),
  // Pas de trim : il casserait l'indentation d'un bloc de code en tete ou en fin de cours.
  body: z
    .string()
    .max(MAX_LESSON_BODY_LENGTH)
    .refine((markdown) => markdown.trim() !== ''),
}
const newLesson = z.strictObject(lessonFields)
const lessonChanges = z.strictObject(lessonFields).partial().extend({ status: status.optional() })

const code = z
  .string()
  .max(MAX_EXERCISE_CODE_LENGTH)
  .refine((source) => source.trim() !== '')
const caseJson = <T extends z.ZodType>(schema: T) =>
  schema.refine((value) => Buffer.byteLength(JSON.stringify(value)) <= MAX_CASE_JSON_BYTES)

const testCase = z.strictObject({
  arguments: caseJson(z.array(z.json())),
  expectedResult: caseJson(z.json()),
  isHidden: z.boolean().default(false),
  description: text(MAX_TEST_CASE_DESCRIPTION_LENGTH).nullable().default(null),
})

const exerciseFields = {
  slug,
  title: text(MAX_EXERCISE_TITLE_LENGTH),
  instructions: text(MAX_EXERCISE_INSTRUCTIONS_LENGTH),
  functionName: z.string().regex(FUNCTION_NAME_PATTERN).max(MAX_FUNCTION_NAME_LENGTH),
  starterCode: code,
  solutionCode: code,
  hints: z.array(text(MAX_HINT_LENGTH)).max(MAX_HINTS),
  testCases: z.array(testCase).max(MAX_TEST_CASES),
}
export const newExercise = z.strictObject({
  ...exerciseFields,
  hints: exerciseFields.hints.default([]),
  testCases: exerciseFields.testCases.default([]),
  // Un formulaire rempli par l'IA garde sa marque une fois cree par l'admin.
  generatedByAi: z.boolean().optional(),
})
const exerciseChanges = z
  .strictObject(exerciseFields)
  .partial()
  .extend({ status: status.optional() })

type Parsed<T> =
  { ok: true; data: T } | { ok: false; outcome: { status: 'invalid'; error: string } }

export function parse<T>(schema: z.ZodType<T>, body: unknown): Parsed<T> {
  const parsed = schema.safeParse(body ?? {})
  if (parsed.success) {
    return { ok: true, data: parsed.data }
  }
  const issue = parsed.error.issues[0]
  const field = issue?.code === 'unrecognized_keys' ? issue.keys.join(', ') : issue?.path.join('.')
  const error = field ? `${MESSAGES.invalidField} ${field}.` : MESSAGES.invalidRequest
  return { ok: false, outcome: { status: 'invalid', error } }
}

const fromDelete = (outcome: DeleteOutcome): AdminOutcome<never> =>
  outcome === 'deleted' ? { status: 'deleted' } : { status: outcome }

interface Published {
  readonly slug: string
  readonly firstPublishedAt: Date | null
}

/** Refus commun : slug fige une fois publie. Sinon, date de premiere publication a poser. */
function publication(
  current: Published,
  changes: { slug?: string; status?: string },
  now: Date,
): { refusal: 'slug-locked' } | { firstPublishedAt?: Date } {
  if (changes.slug !== undefined && changes.slug !== current.slug && current.firstPublishedAt) {
    return { refusal: 'slug-locked' }
  }
  return changes.status === 'published' && !current.firstPublishedAt
    ? { firstPublishedAt: now }
    : {}
}

/** Vrai si ce que la verification a valide change : champs de code ou cas de test. */
function changesCheckedContent(current: AdminExercise, changes: ExerciseChanges): boolean {
  const fields = ['functionName', 'starterCode', 'solutionCode'] as const
  if (fields.some((f) => changes[f] !== undefined && changes[f] !== current[f])) {
    return true
  }
  const currentCases = current.testCases.map((t) => ({
    arguments: t.arguments,
    expectedResult: t.expectedResult,
    isHidden: t.isHidden,
    description: t.description,
  }))
  return changes.testCases !== undefined && !isDeepStrictEqual(changes.testCases, currentCases)
}

type Transaction = Prisma.TransactionClient

const WITH_TEST_CASES = { testCases: { orderBy: ORDER_BY_POSITION } } as const

const toAdminExercise = ({
  testCases,
  ...exercise
}: Prisma.ExerciseGetPayload<{ include: typeof WITH_TEST_CASES }>): AdminExercise => ({
  ...exercise,
  testCases: testCases.map(toTestCase),
})

const toTestCaseRow = (testCase: TestCaseInput, index: number) => ({
  position: index + 1,
  arguments: testCase.arguments as Prisma.InputJsonValue,
  // Un `null` JavaScript veut dire « champ absent » pour Prisma, pas la valeur JSON null.
  expectedResult:
    testCase.expectedResult === null
      ? Prisma.JsonNull
      : (testCase.expectedResult as Prisma.InputJsonValue),
  isHidden: testCase.isHidden,
  description: testCase.description,
})

// P2002 : unicite (slug) ; P2003 : cle etrangere (prerequis ou parcours absent) ; P2025 : aucune ligne visee.
async function save<T>(write: () => Promise<T>): Promise<SaveOutcome<T>> {
  try {
    return { status: 'saved', item: await write() }
  } catch (error: unknown) {
    switch (prismaErrorCode(error)) {
      case 'P2002':
        return { status: 'slug-taken' }
      case 'P2003':
        return { status: 'prerequisite-not-found' }
      case 'P2025':
        return { status: 'not-found' }
      default:
        throw error
    }
  }
}

// Creation sous un parent : la seule cle etrangere est ce parent, absent veut dire introuvable.
const underParent = <T>(outcome: SaveOutcome<T>): SaveOutcome<T> =>
  outcome.status === 'prerequisite-not-found' ? { status: 'not-found' } : outcome

// 23001 : une ligne en depend encore (chapitre, lecon, exercice, certificat, positionnement).
async function remove(write: () => Promise<unknown>): Promise<DeleteOutcome> {
  try {
    await write()
    return 'deleted'
  } catch (error: unknown) {
    switch (prismaErrorCode(error)) {
      case '23001':
      case 'P2003':
        return 'in-use'
      case 'P2025':
        return 'not-found'
      default:
        throw error
    }
  }
}

async function nextChapterPosition(
  tx: Transaction,
  trackId: number,
  level: ChapterLevel,
): Promise<number> {
  const { _max } = await tx.chapter.aggregate({
    where: { trackId, level },
    _max: { position: true },
  })
  return (_max.position ?? 0) + 1
}

export class AdminContentService {
  private readonly prisma: PrismaClient
  private readonly now: () => Date
  private readonly execute: (code: string) => Promise<ExecutionResult>

  constructor(
    prisma: PrismaClient,
    now: () => Date = () => new Date(),
    execute: (code: string) => Promise<ExecutionResult> = executeCode,
  ) {
    this.prisma = prisma
    this.now = now
    this.execute = execute
  }

  listTracks(): Promise<readonly Track[]> {
    return this.prisma.track.findMany({ orderBy: ORDER_BY_POSITION })
  }

  findTrack(id: number): Promise<Track | null> {
    return this.prisma.track.findUnique({ where: { id } })
  }

  async createTrack(body: unknown): Promise<AdminOutcome<Track>> {
    const parsed = parse(newTrack, body)
    return parsed.ok ? this.insertTrack(parsed.data) : parsed.outcome
  }

  async updateTrack(id: number, body: unknown): Promise<AdminOutcome<Track>> {
    const parsed = parse(trackChanges, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const current = await this.findTrack(id)
    if (!current) {
      return { status: 'not-found' }
    }
    if (parsed.data.prerequisiteTrackId === id) {
      return { status: 'own-prerequisite' }
    }
    const published = publication(current, parsed.data, this.now())
    if ('refusal' in published) {
      return { status: published.refusal }
    }
    return this.writeTrack(id, { ...parsed.data, ...published })
  }

  async deleteTrack(id: number): Promise<AdminOutcome<never>> {
    const current = await this.findTrack(id)
    if (current?.firstPublishedAt) {
      return { status: 'published-once' }
    }
    return fromDelete(await this.removeTrack(id))
  }

  async listChapters(trackId: number): Promise<readonly Chapter[] | null> {
    if (!(await this.findTrack(trackId))) {
      return null
    }
    return this.prisma.chapter.findMany({ where: { trackId }, orderBy: CHAPTER_ORDER })
  }

  findChapter(trackId: number, id: number): Promise<Chapter | null> {
    return this.prisma.chapter.findUnique({ where: { id, trackId } })
  }

  async createChapter(trackId: number, body: unknown): Promise<AdminOutcome<Chapter>> {
    const parsed = parse(newChapter, body)
    return parsed.ok ? this.insertChapter(trackId, parsed.data) : parsed.outcome
  }

  async updateChapter(trackId: number, id: number, body: unknown): Promise<AdminOutcome<Chapter>> {
    const parsed = parse(chapterChanges, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const current = await this.findChapter(trackId, id)
    if (!current) {
      return { status: 'not-found' }
    }
    const published = publication(current, parsed.data, this.now())
    if ('refusal' in published) {
      return { status: published.refusal }
    }
    return this.writeChapter(trackId, id, { ...parsed.data, ...published })
  }

  async deleteChapter(trackId: number, id: number): Promise<AdminOutcome<never>> {
    const current = await this.findChapter(trackId, id)
    if (current?.firstPublishedAt) {
      return { status: 'published-once' }
    }
    return fromDelete(await this.removeChapter(trackId, id))
  }

  async listLessons(chapterId: number): Promise<readonly Lesson[] | null> {
    if (!(await this.findChapterById(chapterId))) {
      return null
    }
    return this.prisma.lesson.findMany({ where: { chapterId }, orderBy: ORDER_BY_POSITION })
  }

  findLesson(id: number): Promise<Lesson | null> {
    return this.prisma.lesson.findUnique({ where: { id } })
  }

  async createLesson(chapterId: number, body: unknown): Promise<AdminOutcome<Lesson>> {
    const parsed = parse(newLesson, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    return this.insertLesson(chapterId, { ...parsed.data, lastReviewedAt: this.now() })
  }

  async updateLesson(id: number, body: unknown): Promise<AdminOutcome<Lesson>> {
    const parsed = parse(lessonChanges, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const current = await this.findLesson(id)
    if (!current) {
      return { status: 'not-found' }
    }
    const published = publication(current, parsed.data, this.now())
    if ('refusal' in published) {
      return { status: published.refusal }
    }
    const reviewed = parsed.data.body !== undefined && parsed.data.body !== current.body
    return this.writeLesson(id, {
      ...parsed.data,
      ...published,
      ...(reviewed && { lastReviewedAt: this.now() }),
    })
  }

  async deleteLesson(id: number): Promise<AdminOutcome<never>> {
    const current = await this.findLesson(id)
    if (current?.firstPublishedAt) {
      return { status: 'published-once' }
    }
    return fromDelete(await this.removeLesson(id))
  }

  async listExercises(chapterId: number): Promise<readonly AdminExercise[] | null> {
    if (!(await this.findChapterById(chapterId))) {
      return null
    }
    const rows = await this.prisma.exercise.findMany({
      where: { chapterId },
      orderBy: ORDER_BY_POSITION,
      include: WITH_TEST_CASES,
    })
    return rows.map(toAdminExercise)
  }

  async findExercise(id: number): Promise<AdminExercise | null> {
    const row = await this.prisma.exercise.findUnique({ where: { id }, include: WITH_TEST_CASES })
    return row && toAdminExercise(row)
  }

  async createExercise(chapterId: number, body: unknown): Promise<AdminOutcome<AdminExercise>> {
    const parsed = parse<ExerciseInput>(newExercise, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const chapter = await this.findChapterById(chapterId)
    if (!chapter) {
      return { status: 'not-found' }
    }
    if (!(await this.languageOf(chapter.id))) {
      return { status: 'no-language' }
    }
    return this.insertExercise(chapterId, parsed.data)
  }

  async updateExercise(id: number, body: unknown): Promise<AdminOutcome<AdminExercise>> {
    const parsed = parse<ExerciseChanges>(exerciseChanges, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const current = await this.findExercise(id)
    if (!current) {
      return { status: 'not-found' }
    }
    const changes = parsed.data
    const touched = changesCheckedContent(current, changes)
    const wasPublished = current.status === 'published'
    if (touched && wasPublished && (changes.status ?? current.status) === 'published') {
      return { status: 'exercise-locked' }
    }
    // Seulement au passage en publie : un exercice deja en ligne reste corrigeable (titre, indices).
    if (
      changes.status === 'published' &&
      !wasPublished &&
      (touched || current.solutionCheckStatus !== 'passed')
    ) {
      return { status: 'solution-not-checked' }
    }
    const published = publication(current, changes, this.now())
    if ('refusal' in published) {
      return { status: published.refusal }
    }
    return this.writeExercise(id, {
      ...changes,
      ...published,
      ...(touched && { solutionCheckStatus: 'not_checked', solutionCheckedAt: null }),
    })
  }

  async deleteExercise(id: number): Promise<AdminOutcome<never>> {
    const current = await this.findExercise(id)
    if (current?.firstPublishedAt) {
      return { status: 'published-once' }
    }
    return fromDelete(await this.removeExercise(id))
  }

  async checkSolution(id: number): Promise<AdminOutcome<SolutionCheck>> {
    const exercise = await this.findExercise(id)
    if (!exercise) {
      return { status: 'not-found' }
    }
    if (exercise.testCases.length === 0) {
      return { status: 'no-test-cases' }
    }
    const language = await this.languageOf(exercise.chapterId)
    if (!language) {
      return { status: 'no-language' }
    }
    const verdict = await this.runSolution(exercise, language)
    const checked = await this.recordSolutionCheck(
      exercise,
      verdict.passed ? 'passed' : 'failed',
      this.now(),
    )
    return checked
      ? { status: 'saved', item: { ...verdict, exercise: checked } }
      : { status: 'check-outdated' }
  }

  /** Le code d'un apprenant, brouillon compris : cas caches masques, rien d'enregistre. */
  async tryExercise(id: number, body: unknown): Promise<AdminOutcome<VerificationResult>> {
    const parsed = parseSubmission({ code: (body as { code?: unknown } | undefined)?.code })
    if (!parsed.ok) {
      return { status: 'invalid', error: parsed.error }
    }
    const exercise = await this.findExercise(id)
    if (!exercise) {
      return { status: 'not-found' }
    }
    if (exercise.testCases.length === 0) {
      return { status: 'no-test-cases' }
    }
    const language = await this.languageOf(exercise.chapterId)
    if (!language) {
      return { status: 'no-language' }
    }
    const converted = toJavaScript(language, parsed.submission.code)
    if (!converted.ok) {
      return { status: 'invalid', error: converted.error }
    }
    const marker = `__scalar_${randomUUID()}__`
    const { functionName, testCases } = exercise
    const harness = buildHarness(converted.code, functionName, testCases, marker)
    const item = readVerdict(await this.execute(harness), functionName, testCases, marker)
    return { status: 'saved', item }
  }

  private async languageOf(chapterId: number): Promise<ProgrammingLanguage | null> {
    const chapter = await this.findChapterById(chapterId)
    const track = chapter && (await this.findTrack(chapter.trackId))
    return track?.programmingLanguage ?? null
  }

  /** La solution d'un exercice pas encore enregistre, jugee sur ses propres cas. */
  checkDraft(exercise: SolutionSource, language: ProgrammingLanguage) {
    return this.runSolution(exercise, language)
  }

  private async runSolution(
    exercise: SolutionSource,
    language: ProgrammingLanguage,
  ): Promise<Omit<SolutionCheck, 'exercise'>> {
    const converted = toJavaScript(language, exercise.solutionCode)
    if (!converted.ok) {
      const check = {
        label: 'Le programme s’exécute',
        passed: false,
        detail: converted.error,
        caseIndex: null,
        actual: null,
      }
      return { passed: false, checks: [check], stderr: '' }
    }
    // Rien de cache pour un admin : le verdict detaille aussi les cas caches.
    const cases = exercise.testCases.map((t) => ({ ...t, isHidden: false }))
    const marker = `__scalar_${randomUUID()}__`
    const harness = buildHarness(converted.code, exercise.functionName, cases, marker)
    const execution = await this.execute(harness)
    const { passed, checks } = readVerdict(execution, exercise.functionName, cases, marker)
    return { passed, checks, stderr: execution.run.stderr }
  }

  // Ecritures : la base fait respecter unicite et cles etrangeres, traduites en refus.

  private findChapterById(id: number): Promise<Chapter | null> {
    return this.prisma.chapter.findUnique({ where: { id } })
  }

  /** Toujours en brouillon, place apres les parcours existants. */
  private insertTrack(input: TrackInput): Promise<SaveOutcome<Track>> {
    return save(() =>
      this.prisma.$transaction(async (tx) => {
        const { _max } = await tx.track.aggregate({ _max: { position: true } })
        return tx.track.create({ data: { ...input, position: (_max.position ?? 0) + 1 } })
      }),
    )
  }

  private writeTrack(id: number, changes: TrackChanges): Promise<SaveOutcome<Track>> {
    return save(() => this.prisma.track.update({ where: { id }, data: changes }))
  }

  private removeTrack(id: number): Promise<DeleteOutcome> {
    return remove(() => this.prisma.track.delete({ where: { id } }))
  }

  /** Toujours en brouillon, place a la fin de son niveau. */
  private async insertChapter(trackId: number, input: ChapterInput): Promise<SaveOutcome<Chapter>> {
    return underParent(
      await save(() =>
        this.prisma.$transaction(async (tx) => {
          const position = await nextChapterPosition(tx, trackId, input.level)
          return tx.chapter.create({ data: { ...input, trackId, position } })
        }),
      ),
    )
  }

  /** Un changement de niveau replace le chapitre a la fin de son nouveau niveau. */
  private writeChapter(
    trackId: number,
    id: number,
    changes: ChapterChanges,
  ): Promise<SaveOutcome<Chapter>> {
    return save(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.chapter.findUniqueOrThrow({ where: { id, trackId } })
        const moved = changes.level !== undefined && changes.level !== current.level
        const position = moved
          ? await nextChapterPosition(tx, trackId, changes.level!)
          : current.position
        return tx.chapter.update({ where: { id }, data: { ...changes, position } })
      }),
    )
  }

  private removeChapter(trackId: number, id: number): Promise<DeleteOutcome> {
    return remove(() => this.prisma.chapter.delete({ where: { id, trackId } }))
  }

  /** Toujours en brouillon, placee a la fin du chapitre. */
  private async insertLesson(chapterId: number, input: LessonInput): Promise<SaveOutcome<Lesson>> {
    return underParent(
      await save(() =>
        this.prisma.$transaction(async (tx) => {
          const { _max } = await tx.lesson.aggregate({
            where: { chapterId },
            _max: { position: true },
          })
          return tx.lesson.create({
            data: { ...input, chapterId, position: (_max.position ?? 0) + 1 },
          })
        }),
      ),
    )
  }

  private writeLesson(id: number, changes: LessonChanges): Promise<SaveOutcome<Lesson>> {
    return save(() => this.prisma.lesson.update({ where: { id }, data: changes }))
  }

  private removeLesson(id: number): Promise<DeleteOutcome> {
    return remove(() => this.prisma.lesson.delete({ where: { id } }))
  }

  /** Toujours en brouillon et non verifie, place a la fin du chapitre. */
  private async insertExercise(
    chapterId: number,
    { testCases, ...input }: ExerciseInput,
  ): Promise<SaveOutcome<AdminExercise>> {
    return underParent(
      await save(() =>
        this.prisma.$transaction(async (tx) => {
          const { _max } = await tx.exercise.aggregate({
            where: { chapterId },
            _max: { position: true },
          })
          const row = await tx.exercise.create({
            data: {
              ...input,
              chapterId,
              position: (_max.position ?? 0) + 1,
              testCases: { create: testCases.map(toTestCaseRow) },
            },
            include: WITH_TEST_CASES,
          })
          return toAdminExercise(row)
        }),
      ),
    )
  }

  /** `testCases`, si present, remplace toute la liste. */
  private writeExercise(
    id: number,
    { testCases, ...changes }: ExerciseChanges,
  ): Promise<SaveOutcome<AdminExercise>> {
    return save(async () =>
      toAdminExercise(
        await this.prisma.exercise.update({
          where: { id },
          data: {
            ...changes,
            ...(testCases && {
              testCases: { deleteMany: {}, create: testCases.map(toTestCaseRow) },
            }),
          },
          include: WITH_TEST_CASES,
        }),
      ),
    )
  }

  private removeExercise(id: number): Promise<DeleteOutcome> {
    return remove(() => this.prisma.exercise.delete({ where: { id } }))
  }

  /** Null si l'exercice a change depuis `checked` : le verdict ne vaut plus pour lui. */
  private async recordSolutionCheck(
    checked: Exercise,
    result: SolutionCheckStatus,
    at: Date,
  ): Promise<AdminExercise | null> {
    const { count } = await this.prisma.exercise.updateMany({
      where: { id: checked.id, updatedAt: checked.updatedAt },
      data: { solutionCheckStatus: result, solutionCheckedAt: at },
    })
    return count === 0 ? null : this.findExercise(checked.id)
  }
}
