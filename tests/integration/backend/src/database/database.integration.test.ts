import { beforeEach, describe, expect, it } from 'vitest'

import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { CONTENT, isContentEmpty, seedDatabase } from '../../../../../backend/src/database/seed.ts'
import { QuestionnaireService } from '../../../../../backend/src/services/questionnaire.service.ts'

const prisma = useTestDatabase()

const QUESTIONNAIRE_CODE = CONTENT.questionnaireQuestions.find((q) => q.kind === 'code')!

beforeEach(async () => {
  await resetDatabase(prisma)
})

describe('contraintes de la base', () => {
  it('la base refuse un parcours qui est son propre prérequis', async () => {
    const track = await prisma.track.findUniqueOrThrow({ where: { slug: 'javascript' } })
    await expect(
      prisma.track.update({ where: { id: track.id }, data: { prerequisiteTrackId: track.id } }),
    ).rejects.toThrow()
  })

  it('la base refuse des arguments qui ne forment pas un tableau', async () => {
    const exercise = await prisma.exercise.findFirstOrThrow({ where: { slug: 'fizzbuzz' } })
    await expect(
      prisma.exerciseTestCase.create({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test de refus d'arguments invalides
        data: { exerciseId: exercise.id, position: 99, arguments: 1 as any, expectedResult: 1 },
      }),
    ).rejects.toThrow()
  })

  it('la base refuse une question de code sans solution', async () => {
    await expect(
      prisma.questionnaireQuestion.update({
        where: { id: QUESTIONNAIRE_CODE.id },
        data: { solutionCode: null },
      }),
    ).rejects.toThrow()
  })

  it('la base refuse un score d’option hors de 0 à 1', async () => {
    const option = await prisma.questionnaireOption.findFirstOrThrow()
    await expect(
      prisma.questionnaireOption.update({ where: { id: option.id }, data: { score: 1.5 } }),
    ).rejects.toThrow()
  })

  it('la base accepte d’échanger deux positions dans une transaction', async () => {
    const track = await prisma.track.findUniqueOrThrow({ where: { slug: 'javascript' } })
    const [a, b] = await prisma.chapter.findMany({
      where: { trackId: track.id, level: 'beginner' },
      orderBy: { position: 'asc' },
      take: 2,
    })
    expect(a && b).toBeTruthy()
    await prisma.$transaction([
      prisma.chapter.update({ where: { id: a!.id }, data: { position: b!.position } }),
      prisma.chapter.update({ where: { id: b!.id }, data: { position: a!.position } }),
    ])
  })
})

describe('questionnaire publié seulement', () => {
  const service = new QuestionnaireService(prisma)

  it('une question dépubliée disparaît, avec ses options et ses cas', async () => {
    await prisma.questionnaireQuestion.update({
      where: { id: QUESTIONNAIRE_CODE.id },
      data: { status: 'draft' },
    })

    const questions = await service.getQuestionnaire()
    expect(questions.map((q) => q.id)).not.toContain(QUESTIONNAIRE_CODE.id)
    expect(await service.verify(QUESTIONNAIRE_CODE.id, 'function f() {}')).toBeNull()
  })

  it('une question inconnue ne se corrige pas', async () => {
    expect(await service.verify(999, 'function f() {}')).toBeNull()
  })
})

describe('seedDatabase', () => {
  it('un contenu refusé laisse la base intacte', async () => {
    await seedDatabase(prisma)
    const before = await prisma.exercise.count()
    const [first] = CONTENT.exercises
    const broken = { ...CONTENT, exercises: [{ ...first!, solutionCode: 'function (' }] }

    await expect(seedDatabase(prisma, broken)).rejects.toThrow(/Contenu refusé/)
    expect(await prisma.exercise.count()).toBe(before)
    expect(await isContentEmpty(prisma)).toBe(false)
  })
})
