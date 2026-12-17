import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { EXERCISES } from '../../../../../backend/src/content/exercises.ts'
import { CONTENT, seedDatabase } from '../../../../../backend/src/database/seed.ts'
import { CertificateService } from '../../../../../backend/src/services/certificate.service.ts'
import { LearnerService } from '../../../../../backend/src/services/learner.service.ts'
import { LearningPathService } from '../../../../../backend/src/services/learning-path.service.ts'
import { PremiumService } from '../../../../../backend/src/services/premium.service.ts'

const prisma = useTestDatabase()
const service = new LearnerService(
  prisma,
  new CertificateService(prisma),
  new LearningPathService(prisma, new PremiumService(prisma, ['advanced', 'ecosystem'])),
)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'
const [FIRST, SECOND] = CONTENT.exercises
const day = (n: number): Date => new Date(`2026-11-0${n}T10:00:00Z`)

// Deux lecons publiees, adressees par leurs slugs.
const LESSON = { track: 'javascript', chapter: 'dotenv', lesson: 'dotenv' } as const
const OTHER_LESSON = { track: 'javascript', chapter: 'boucles', lesson: 'boucles' } as const

const register = (email: string) =>
  prisma.user.create({ data: { email, passwordHash: 'hash' }, select: { id: true } })

const placement = (userId: string, trackId: number, extra: object = {}) =>
  prisma.placement.create({
    data: {
      score: 30,
      level: 'beginner',
      trackId,
      declared: 0,
      knowledge: 0,
      practical: 0,
      createdAt: new Date('2026-11-06T10:00:00Z'),
      userId,
      ...extra,
    },
  })

/** L'horloge figee a `at` pour un appel : le service date lui-meme ce qu'il enregistre. */
async function at<T>(date: Date, run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
  try {
    return await run()
  } finally {
    vi.useRealTimers()
  }
}

const complete = (learnerId: string, target: typeof LESSON | typeof OTHER_LESSON) =>
  service.completeLesson(learnerId, target.track, target.chapter, target.lesson)

const findProgress = (userId: string, exerciseId: number) =>
  prisma.exerciseProgress.findUnique({ where: { userId_exerciseId: { userId, exerciseId } } })

beforeEach(async () => {
  await resetDatabase(prisma)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('LearnerService.createLearner', () => {
  it('crée un apprenant anonyme, sans email ni mot de passe, retrouvable par son id', async () => {
    const { id } = await service.createLearner()

    expect(id).toMatch(UUID)
    expect(await prisma.user.findUnique({ where: { id } })).toMatchObject({
      email: null,
      passwordHash: null,
      tokenVersion: 0,
      role: 'learner',
    })
    expect(await service.exists(id)).toBe(true)
  })
})

describe('LearnerService.getProgress', () => {
  it('ajoute le parcours conseillé et les badges à la progression', async () => {
    const { id } = await service.createLearner()
    await placement(id, 1)
    await service.recordAttempt(id, 1, true)

    const result = await service.getProgress(id)

    expect(result?.path?.track.slug).toBe('javascript')
    expect(result?.path?.nextExercise).toMatchObject({
      chapter: 'variables',
      exercise: 'aire-rectangle',
      free: true,
    })
    expect(result?.badges.map((b) => b.kind)).toEqual(['first_exercise'])
  })

  it('n’affiche plus un exercice retiré du catalogue depuis la tentative', async () => {
    const { id } = await service.createLearner()
    const [served, retired] = EXERCISES
    await service.recordAttempt(id, served!.id, true)
    await service.recordAttempt(id, retired!.id, true)
    await prisma.exercise.update({ where: { id: retired!.id }, data: { status: 'archived' } })

    const result = await service.getProgress(id)

    expect(result?.passedCount).toBe(1)
    expect(result?.exercises.map((e) => e.exercise)).toEqual([served!.slug])
  })

  it('garde le niveau d’un questionnaire dont le parcours a été retiré depuis', async () => {
    const { id } = await service.createLearner()
    const createdAt = new Date('2026-11-06T10:00:00Z')
    const retired = CONTENT.tracks.find((t) => t.slug === 'conception')!
    await placement(id, retired.id, {
      score: 74,
      level: 'intermediate',
      declared: 1,
      knowledge: 1,
      practical: 0.5,
      createdAt,
    })
    await prisma.track.update({ where: { id: retired.id }, data: { status: 'draft' } })

    expect((await service.getProgress(id))?.placement).toEqual({
      score: 74,
      level: 'intermediate',
      track: null,
      createdAt,
    })
  })

  it('donne le positionnement le plus récent ; l’id départage la même milliseconde', async () => {
    const { id } = await service.createLearner()
    await placement(id, 1, { score: 10, createdAt: day(1) })
    await placement(id, 1, { score: 20, createdAt: day(2) })
    await placement(id, 1, { score: 30, createdAt: day(2) })

    expect((await service.getProgress(id))?.placement?.score).toBe(30)
  })

  it('répond null pour un apprenant inconnu ou mal formé', async () => {
    expect(await service.getProgress(UNKNOWN_ID)).toBeNull()
    expect(await service.getProgress('pas-un-uuid')).toBeNull()
  })
})

describe('LearnerService.recordAttempt', () => {
  it('compte une première soumission ratée', async () => {
    const { id } = await service.createLearner()

    await at(day(1), () => service.recordAttempt(id, FIRST!.id, false))

    expect(await findProgress(id, FIRST!.id)).toEqual({
      userId: id,
      exerciseId: FIRST!.id,
      attempts: 1,
      firstPassedAt: null,
      lastAttemptAt: day(1),
    })
  })

  it('date la première réussite et la garde après un échec ou une autre réussite', async () => {
    const { id } = await service.createLearner()

    await at(day(1), () => service.recordAttempt(id, FIRST!.id, false))
    await at(day(2), () => service.recordAttempt(id, FIRST!.id, true))
    await at(day(3), () => service.recordAttempt(id, FIRST!.id, true))
    await at(day(4), () => service.recordAttempt(id, FIRST!.id, false))

    expect(await findProgress(id, FIRST!.id)).toEqual({
      userId: id,
      exerciseId: FIRST!.id,
      attempts: 4,
      firstPassedAt: day(2),
      lastAttemptAt: day(4),
    })
  })

  it('liste la progression d’un apprenant par exercice, sans celle des autres', async () => {
    const { id } = await service.createLearner()
    const { id: other } = await service.createLearner()
    await service.recordAttempt(id, SECOND!.id, true)
    await service.recordAttempt(other, FIRST!.id, true)
    await service.recordAttempt(id, FIRST!.id, false)

    const progress = await service.getProgress(id)

    const expected = [
      { id: FIRST!.id, row: [FIRST!.slug, false] },
      { id: SECOND!.id, row: [SECOND!.slug, true] },
    ]
    expect(progress?.exercises.map((e) => [e.exercise, e.passed])).toEqual(
      expected.toSorted((a, b) => a.id - b.id).map((e) => e.row),
    )
  })
})

describe('LearnerService.access', () => {
  it('ouvre un apprenant anonyme à qui connaît son identifiant, avec ou sans session', async () => {
    const { id } = await service.createLearner()
    const other = await register('autre@example.org')

    expect(await service.access(id, null)).toBe('allowed')
    expect(await service.access(id, other.id)).toBe('allowed')
  })

  it('n’ouvre un compte inscrit qu’à sa propre session', async () => {
    const ada = await register('ada@example.org')
    const other = await register('eve@example.org')

    expect(await service.access(ada.id, ada.id)).toBe('allowed')
    expect(await service.access(ada.id, null)).toBe('unauthenticated')
    expect(await service.access(ada.id, other.id)).toBe('forbidden')
  })

  it('signale un identifiant inconnu ou mal formé', async () => {
    expect(await service.access(UNKNOWN_ID, null)).toBe('not-found')
    expect(await service.access('pas-un-uuid', null)).toBe('not-found')
  })
})

describe('LearnerService : leçons terminées et fusion à la connexion', () => {
  it('enregistre une leçon terminée et garde sa première date', async () => {
    const { id } = await service.createLearner()

    const first = await at(day(1), () => complete(id, LESSON))
    const again = await at(day(3), () => complete(id, LESSON))
    const progress = await service.getProgress(id)
    const lesson = CONTENT.lessons.find((l) => l.slug === LESSON.lesson)!

    expect(first?.completedAt).toEqual(day(1))
    expect(again?.completedAt).toEqual(day(1))
    expect(progress?.lessons).toEqual([{ ...LESSON, title: lesson.title, completedAt: day(1) }])
  })

  it('renvoie null pour une leçon introuvable', async () => {
    const { id } = await service.createLearner()

    expect(await service.completeLesson(id, 'javascript', 'inconnu', 'rien')).toBeNull()
  })

  it('additionne les tentatives, garde les dates les plus anciennes et supprime l’anonyme', async () => {
    const { id: anonymous } = await service.createLearner()
    const user = await register('ada@example.org')
    await at(day(1), () => service.recordAttempt(user.id, FIRST!.id, false))
    await at(day(2), () => service.recordAttempt(anonymous, FIRST!.id, true))
    await at(day(3), () => service.recordAttempt(anonymous, SECOND!.id, true))
    await at(day(4), () => complete(user.id, LESSON))
    await at(day(2), () => complete(anonymous, LESSON))
    await at(day(5), () => complete(anonymous, OTHER_LESSON))
    const moved = await placement(anonymous, 1)

    await service.mergeAnonymous(anonymous, user.id)

    expect(await findProgress(user.id, FIRST!.id)).toEqual({
      userId: user.id,
      exerciseId: FIRST!.id,
      attempts: 2,
      firstPassedAt: day(2),
      lastAttemptAt: day(2),
    })
    expect((await findProgress(user.id, SECOND!.id))?.firstPassedAt).toEqual(day(3))
    const lessons = await prisma.lessonProgress.findMany({
      where: { userId: user.id },
      orderBy: { completedAt: 'asc' },
    })
    expect(lessons.map((l) => l.completedAt)).toEqual([day(2), day(5)])
    expect((await prisma.placement.findUnique({ where: { id: moved.id } }))?.userId).toBe(user.id)
    expect(await service.exists(anonymous)).toBe(false)
  })

  it('ne touche jamais à un compte inscrit', async () => {
    const other = await register('autre@example.org')
    const account = await register('ada@example.org')
    await service.recordAttempt(other.id, 1, true)

    await service.mergeAnonymous(other.id, account.id)

    expect(await service.exists(other.id)).toBe(true)
    expect(await findProgress(account.id, 1)).toBeNull()
  })

  it('ignore un anonyme inconnu, mal formé, ou le compte lui-même', async () => {
    const account = await register('ada@example.org')
    await service.recordAttempt(account.id, 1, true)

    await service.mergeAnonymous(UNKNOWN_ID, account.id)
    await service.mergeAnonymous('pas-un-uuid', account.id)
    await service.mergeAnonymous(account.id, account.id)

    expect((await findProgress(account.id, 1))?.attempts).toBe(1)
    expect(await service.exists(account.id)).toBe(true)
  })
})

describe('tables apprenant : contraintes de la base', () => {
  it('la base refuse un email qui n’est pas en minuscules', async () => {
    await expect(
      prisma.user.create({ data: { email: 'Ada@example.org', passwordHash: 'x' } }),
    ).rejects.toThrow()
  })

  it('la base refuse un email sans mot de passe, et l’inverse', async () => {
    await expect(prisma.user.create({ data: { email: 'ada@example.org' } })).rejects.toThrow()
    await expect(prisma.user.create({ data: { passwordHash: 'x' } })).rejects.toThrow()
  })

  it('la base refuse une version de jeton négative', async () => {
    await expect(
      prisma.user.create({
        data: { email: 'ada@example.org', passwordHash: 'x', tokenVersion: -1 },
      }),
    ).rejects.toThrow()
  })

  it('la base refuse une progression sans soumission', async () => {
    const user = await register('ada@example.org')
    await expect(
      prisma.exerciseProgress.create({
        data: { userId: user.id, exerciseId: FIRST!.id, attempts: 0, lastAttemptAt: day(1) },
      }),
    ).rejects.toThrow()
  })

  it('la base refuse un certificat sans nom', async () => {
    const user = await register('ada@example.org')
    await expect(
      prisma.certificate.create({
        data: { code: 'C', userId: user.id, trackId: 1, holderName: '  ', issuedAt: day(1) },
      }),
    ).rejects.toThrow()
  })

  it('supprimer un compte supprime sa progression et ses certificats', async () => {
    const user = await register('ada@example.org')
    await service.recordAttempt(user.id, FIRST!.id, true)
    await prisma.certificate.create({
      data: { code: 'C', trackId: 1, userId: user.id, holderName: 'Ada', issuedAt: day(1) },
    })

    await prisma.user.delete({ where: { id: user.id } })

    expect(await prisma.exerciseProgress.count()).toBe(0)
    expect(await prisma.certificate.count()).toBe(0)
  })

  it('réinjecter le contenu vide la progression et les certificats, pas les comptes', async () => {
    const user = await register('ada@example.org')
    await service.recordAttempt(user.id, FIRST!.id, true)
    await prisma.certificate.create({
      data: { code: 'C', trackId: 1, userId: user.id, holderName: 'Ada', issuedAt: day(1) },
    })

    await seedDatabase(prisma)

    expect(await service.exists(user.id)).toBe(true)
    expect(await prisma.exerciseProgress.count({ where: { userId: user.id } })).toBe(0)
    expect(await prisma.certificate.count({ where: { userId: user.id } })).toBe(0)
  })
})
