import type { ExerciseProgress, Prisma, PrismaClient } from '@prisma/client'

import { CHAPTER_ORDER, ORDER_BY_POSITION, PUBLISHED } from '../constants.ts'
import type { Placement, PlacementLevel } from '../models/index.ts'
import { toPlacement } from '../models/index.ts'
import type { CertificateService, CertificateView } from './certificate.service.ts'
import type { Badge, LearningPath, LearningPathService } from './learning-path.service.ts'
import type { TrackLink } from './track.service.ts'
import { toTrackLink } from './track.service.ts'
import { isUuid } from './utils/uuid.ts'

export interface ExerciseProgressView {
  readonly track: string
  readonly chapter: string
  readonly exercise: string
  readonly title: string
  readonly attempts: number
  readonly passed: boolean
  readonly firstPassedAt: Date | null
  readonly lastAttemptAt: Date
}

export interface LessonProgressView {
  readonly track: string
  readonly chapter: string
  readonly lesson: string
  readonly title: string
  readonly completedAt: Date
}

export interface PlacementView {
  readonly score: number
  readonly level: PlacementLevel
  readonly track: TrackLink | null
  readonly createdAt: Date
}

export interface LearnerProgress {
  /** Dernier questionnaire passe avec cet identifiant, null s'il n'en a passe aucun. */
  readonly placement: PlacementView | null
  readonly passedCount: number
  readonly exercises: readonly ExerciseProgressView[]
  /** Lecons terminees, dans l'ordre des identifiants. */
  readonly lessons: readonly LessonProgressView[]
  readonly certificates: readonly CertificateView[]
  /** Parcours conseille : celui du positionnement, sinon celui de la derniere tentative. */
  readonly path: LearningPath | null
  readonly badges: readonly Badge[]
}

export type LearnerAccess = 'allowed' | 'not-found' | 'unauthenticated' | 'forbidden'

interface ExerciseLink {
  readonly track: string
  readonly chapter: string
  readonly exercise: string
  readonly title: string
}

interface LessonLink {
  readonly track: string
  readonly chapter: string
  readonly lesson: string
  readonly title: string
}

/** La plus ancienne des deux dates ; une date nulle ne compte pas. */
export function earliest(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b
  if (b === null) return a
  return a <= b ? a : b
}

type ProgressValues = Pick<ExerciseProgress, 'attempts' | 'firstPassedAt' | 'lastAttemptAt'>

/** Fusion de deux lignes de progression sur le meme exercice. */
export function mergeExerciseProgress(into: ProgressValues, from: ProgressValues): ProgressValues {
  return {
    attempts: into.attempts + from.attempts,
    firstPassedAt: earliest(into.firstPassedAt, from.firstPassedAt),
    lastAttemptAt:
      into.lastAttemptAt >= from.lastAttemptAt ? into.lastAttemptAt : from.lastAttemptAt,
  }
}

const published = { status: PUBLISHED }

// Le catalogue publie, avec les exercices ou les lecons de chaque chapitre : sert a nommer
// ce qu'un apprenant a fait.
const publishedCatalog = <Content extends 'exercises' | 'lessons'>(content: Content) =>
  ({
    where: published,
    orderBy: ORDER_BY_POSITION,
    include: {
      chapters: {
        where: published,
        orderBy: CHAPTER_ORDER,
        include: { [content]: { where: published, orderBy: ORDER_BY_POSITION } } as Record<
          Content,
          { where: typeof published; orderBy: typeof ORDER_BY_POSITION }
        >,
      },
    },
  }) satisfies Prisma.TrackFindManyArgs

export class LearnerService {
  private readonly prisma: PrismaClient
  private readonly certificates: CertificateService
  private readonly learningPath: LearningPathService

  constructor(
    prisma: PrismaClient,
    certificates: CertificateService,
    learningPath: LearningPathService,
  ) {
    this.prisma = prisma
    this.certificates = certificates
    this.learningPath = learningPath
  }

  async createLearner(): Promise<{ readonly id: string }> {
    const { id } = await this.prisma.user.create({ data: {}, select: { id: true } })
    return { id }
  }

  async exists(learnerId: string): Promise<boolean> {
    return (await this.findUser(learnerId)) !== null
  }

  /** Un anonyme reste accessible par son seul identifiant ; un compte inscrit, par sa session seulement. */
  async access(learnerId: string, sessionUserId: string | null): Promise<LearnerAccess> {
    const learner = await this.findUser(learnerId)
    if (!learner) {
      return 'not-found'
    }
    if (learner.email === null || learner.id === sessionUserId) {
      return 'allowed'
    }
    return sessionUserId === null ? 'unauthenticated' : 'forbidden'
  }

  /** Compte une soumission ; une premiere reussite est datee et le reste. */
  async recordAttempt(learnerId: string, exerciseId: number, passed: boolean): Promise<void> {
    const at = new Date()
    const where = { userId_exerciseId: { userId: learnerId, exerciseId } }
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.exerciseProgress.upsert({
        where,
        create: {
          userId: learnerId,
          exerciseId,
          attempts: 1,
          firstPassedAt: passed ? at : null,
          lastAttemptAt: at,
        },
        update: { attempts: { increment: 1 }, lastAttemptAt: at },
      })
      if (passed && row.firstPassedAt === null) {
        await tx.exerciseProgress.update({ where, data: { firstPassedAt: at } })
      }
    })
  }

  /** Null si la lecon n'est pas en ligne. Une lecon deja terminee garde sa premiere date. */
  async completeLesson(
    learnerId: string,
    trackSlug: string,
    chapterSlug: string,
    lessonSlug: string,
  ): Promise<{ readonly completedAt: Date } | null> {
    const lesson = await this.prisma.lesson.findFirst({
      where: {
        slug: lessonSlug,
        status: PUBLISHED,
        chapter: {
          slug: chapterSlug,
          status: PUBLISHED,
          track: { slug: trackSlug, status: PUBLISHED },
        },
      },
      select: { id: true },
    })
    if (!lesson) {
      return null
    }
    // update vide : une lecon deja terminee garde sa premiere date.
    const row = await this.prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: learnerId, lessonId: lesson.id } },
      create: { userId: learnerId, lessonId: lesson.id, completedAt: new Date() },
      update: {},
    })
    return { completedAt: row.completedAt }
  }

  /**
   * Connexion depuis un navigateur ou l'apprenant avait commence sans compte :
   * sa progression et ses positionnements passent au compte, puis l'anonyme est supprime.
   * Tentatives additionnees, premieres reussites et fins de lecture gardees a la date la
   * plus ancienne. Sans effet si `anonymousId` est inconnu, deja inscrit, ou le compte lui-meme.
   */
  async mergeAnonymous(anonymousId: string, userId: string): Promise<void> {
    if (anonymousId === userId) {
      return
    }
    const anonymous = await this.findUser(anonymousId)
    if (!anonymous || anonymous.email !== null) {
      return
    }
    // Une seule transaction : une connexion interrompue ne laisse pas une fusion a moitie faite.
    await this.prisma.$transaction(async (tx) => {
      await mergeProgress(tx, anonymousId, userId)
      await tx.placement.updateMany({ where: { userId: anonymousId }, data: { userId } })
      // email: null dans le filtre : un compte inscrit n'est jamais supprime ici.
      await tx.user.deleteMany({ where: { id: anonymousId, email: null } })
    })
  }

  async getProgress(learnerId: string): Promise<LearnerProgress | null> {
    if (!(await this.exists(learnerId))) {
      return null
    }
    const links = await this.linkExercises()
    const rows = await this.prisma.exerciseProgress.findMany({
      where: { userId: learnerId },
      orderBy: { exerciseId: 'asc' },
    })
    // L'id departage deux resultats enregistres dans la meme milliseconde.
    const latest = await this.prisma.placement.findFirst({
      where: { userId: learnerId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    })
    const placement = latest && toPlacement(latest)
    const exercises = rows.flatMap((p) => {
      const link = links.get(p.exerciseId)
      // Exercice retire du catalogue depuis la tentative : plus rien a afficher.
      return link
        ? [
            {
              ...link,
              attempts: p.attempts,
              passed: p.firstPassedAt !== null,
              firstPassedAt: p.firstPassedAt,
              lastAttemptAt: p.lastAttemptAt,
            },
          ]
        : []
    })
    const lessonLinks = await this.linkLessons()
    const completions = await this.prisma.lessonProgress.findMany({
      where: { userId: learnerId },
      orderBy: { lessonId: 'asc' },
    })
    const lessons = completions.flatMap((row) => {
      const link = lessonLinks.get(row.lessonId)
      // Lecon retiree du site depuis : plus rien a afficher.
      return link ? [{ ...link, completedAt: row.completedAt }] : []
    })
    return {
      placement: await this.toPlacementView(placement),
      passedCount: exercises.filter((e) => e.passed).length,
      exercises,
      lessons,
      certificates: await this.certificates.listForLearner(learnerId),
      ...(await this.learningPath.describe(placement, rows)),
    }
  }

  private findUser(id: string) {
    // Un id mal forme ne designe personne.
    return isUuid(id)
      ? this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true } })
      : Promise.resolve(null)
  }

  private async toPlacementView(placement: Placement | null): Promise<PlacementView | null> {
    if (!placement) {
      return null
    }
    const track = await this.prisma.track.findFirst({
      where: { id: placement.trackId, status: PUBLISHED },
    })
    return {
      score: placement.score,
      level: placement.level,
      // Parcours depublie depuis le questionnaire : le niveau reste utile sans lui.
      track: track ? toTrackLink(track) : null,
      createdAt: placement.createdAt,
    }
  }

  private async linkExercises(): Promise<ReadonlyMap<number, ExerciseLink>> {
    const links = new Map<number, ExerciseLink>()
    for (const track of await this.prisma.track.findMany(publishedCatalog('exercises'))) {
      for (const chapter of track.chapters) {
        for (const exercise of chapter.exercises) {
          links.set(exercise.id, {
            track: track.slug,
            chapter: chapter.slug,
            exercise: exercise.slug,
            title: exercise.title,
          })
        }
      }
    }
    return links
  }

  private async linkLessons(): Promise<ReadonlyMap<number, LessonLink>> {
    const links = new Map<number, LessonLink>()
    for (const track of await this.prisma.track.findMany(publishedCatalog('lessons'))) {
      for (const chapter of track.chapters) {
        for (const lesson of chapter.lessons) {
          links.set(lesson.id, {
            track: track.slug,
            chapter: chapter.slug,
            lesson: lesson.slug,
            title: lesson.title,
          })
        }
      }
    }
    return links
  }
}

/** Ajoute la progression de `fromUserId` a celle de `intoUserId`. */
async function mergeProgress(
  tx: Prisma.TransactionClient,
  fromUserId: string,
  intoUserId: string,
): Promise<void> {
  const exercises = await tx.exerciseProgress.findMany({ where: { userId: fromUserId } })
  for (const from of exercises) {
    const where = { userId_exerciseId: { userId: intoUserId, exerciseId: from.exerciseId } }
    const into = await tx.exerciseProgress.findUnique({ where })
    if (into === null) {
      await tx.exerciseProgress.create({
        data: { ...from, userId: intoUserId },
      })
    } else {
      await tx.exerciseProgress.update({ where, data: mergeExerciseProgress(into, from) })
    }
  }

  const lessons = await tx.lessonProgress.findMany({ where: { userId: fromUserId } })
  for (const from of lessons) {
    const where = { userId_lessonId: { userId: intoUserId, lessonId: from.lessonId } }
    const into = await tx.lessonProgress.findUnique({ where })
    if (into === null) {
      await tx.lessonProgress.create({ data: { ...from, userId: intoUserId } })
    } else {
      const completedAt = earliest(into.completedAt, from.completedAt) ?? into.completedAt
      await tx.lessonProgress.update({ where, data: { completedAt } })
    }
  }
}
