import type { PrismaClient } from '@prisma/client'
import { CHAPTER_LEVELS } from '@scalar/shared/enums'
import type { ProgrammingLanguage } from '@scalar/shared/enums'
import { z } from 'zod'

import { ORDER_BY_POSITION } from '../constants.ts'
import type { AdminExercise, ExerciseInput } from '../models/index.ts'
import type { AdminContentService, AdminOutcome, SolutionCheck } from './admin-content.service.ts'
import { newExercise, parse, text } from './admin-content.service.ts'
import { EngineUnavailableError } from './execution.service.ts'
import type { ExerciseGenerator } from './exercise-generator.ts'

export interface GeneratedDraft {
  readonly exercise: AdminExercise
  /** Null si le moteur etait indisponible : l'admin relance la verification lui-meme. */
  readonly solutionCheck: Omit<SolutionCheck, 'exercise'> | null
}

/** Rien d'enregistre : le backoffice remplit son formulaire, l'admin relit puis cree. */
export interface ExerciseProposal {
  readonly exercise: ExerciseInput
  /** Null si le moteur etait indisponible. */
  readonly solutionCheck: Omit<SolutionCheck, 'exercise'> | null
}

const request = z.strictObject({
  topic: text(500),
  level: z.enum(CHAPTER_LEVELS).optional(),
  functionName: newExercise.shape.functionName.optional(),
})

const aiExercise = newExercise.refine((exercise) => exercise.testCases.length > 0)

function freeSlug(wanted: string, taken: ReadonlySet<string>): string {
  let slug = wanted
  for (let n = 2; taken.has(slug); n += 1) {
    slug = `${wanted}-${n}`
  }
  return slug
}

/** L'IA ne fait qu'un brouillon : seul l'admin publie, apres relecture et verification. */
export class ExerciseGenerationService {
  private readonly prisma: PrismaClient
  private readonly admin: AdminContentService
  /** Relu à chaque génération : le fournisseur et le modèle se changent dans les Paramètres. */
  private readonly generatorFor: () => Promise<ExerciseGenerator | null>

  constructor(
    prisma: PrismaClient,
    admin: AdminContentService,
    generatorFor: () => Promise<ExerciseGenerator | null>,
  ) {
    this.prisma = prisma
    this.admin = admin
    this.generatorFor = generatorFor
  }

  async generate(chapterId: number, body: unknown): Promise<AdminOutcome<GeneratedDraft>> {
    const written = await this.write(chapterId, body)
    if (written.status !== 'saved') {
      return written
    }
    // Meme chemin qu'une creation par l'admin : memes controles, meme position en fin de chapitre.
    const created = await this.admin.createExercise(chapterId, {
      ...written.item.exercise,
      generatedByAi: true,
    })
    if (created.status !== 'saved') {
      return created
    }
    return { status: 'saved', item: await this.check(created.item) }
  }

  async propose(chapterId: number, body: unknown): Promise<AdminOutcome<ExerciseProposal>> {
    const written = await this.write(chapterId, body)
    if (written.status !== 'saved') {
      return written
    }
    const { exercise, language } = written.item
    try {
      const solutionCheck = await this.admin.checkDraft(exercise, language)
      return { status: 'saved', item: { exercise, solutionCheck } }
    } catch (error: unknown) {
      if (error instanceof EngineUnavailableError) {
        return { status: 'saved', item: { exercise, solutionCheck: null } }
      }
      throw error
    }
  }

  private async write(
    chapterId: number,
    body: unknown,
  ): Promise<AdminOutcome<{ exercise: ExerciseInput; language: ProgrammingLanguage }>> {
    const parsed = parse(request, body)
    if (!parsed.ok) {
      return parsed.outcome
    }
    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { track: true },
    })
    if (!chapter) {
      return { status: 'not-found' }
    }
    const { track } = chapter
    if (!track.programmingLanguage) {
      return { status: 'no-language' }
    }
    const generator = await this.generatorFor()
    if (!generator) {
      return { status: 'ai-unavailable' }
    }
    const existing = await this.prisma.exercise.findMany({
      where: { chapterId },
      orderBy: ORDER_BY_POSITION,
      select: { slug: true },
    })
    const takenSlugs = existing.map((e) => e.slug)
    const output = await generator.generate({
      topic: parsed.data.topic,
      level: parsed.data.level ?? chapter.level,
      language: track.programmingLanguage,
      chapterTitle: chapter.title,
      chapterSummary: chapter.summary,
      takenSlugs,
      ...(parsed.data.functionName && { functionName: parsed.data.functionName }),
    })
    const valid = aiExercise.safeParse(output)
    const wanted = parsed.data.functionName
    if (!valid.success || (wanted && valid.data.functionName !== wanted)) {
      return { status: 'ai-output-invalid' }
    }
    const { generatedByAi: _, ...exercise } = valid.data
    return {
      status: 'saved',
      item: {
        exercise: { ...exercise, slug: freeSlug(exercise.slug, new Set(takenSlugs)) },
        language: track.programmingLanguage,
      },
    }
  }

  private async check(exercise: AdminExercise): Promise<GeneratedDraft> {
    try {
      const checked = await this.admin.checkSolution(exercise.id)
      if (checked.status !== 'saved') {
        return { exercise, solutionCheck: null }
      }
      const { exercise: verified, ...solutionCheck } = checked.item
      return { exercise: verified, solutionCheck }
    } catch (error: unknown) {
      if (error instanceof EngineUnavailableError) {
        return { exercise, solutionCheck: null }
      }
      throw error
    }
  }
}
