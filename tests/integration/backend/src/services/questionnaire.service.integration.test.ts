import { beforeEach, describe, expect, it } from 'vitest'

import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import {
  QUESTIONNAIRE_OPTIONS,
  QUESTIONNAIRE_QUESTIONS,
} from '../../../../../backend/src/content/questionnaire.ts'
import { CONTENT, seedDatabase } from '../../../../../backend/src/database/seed.ts'
import { CertificateService } from '../../../../../backend/src/services/certificate.service.ts'
import { LearnerService } from '../../../../../backend/src/services/learner.service.ts'
import { LearningPathService } from '../../../../../backend/src/services/learning-path.service.ts'
import { PremiumService } from '../../../../../backend/src/services/premium.service.ts'
import type { ResultsInput } from '../../../../../backend/src/services/questionnaire.service.ts'
import { QuestionnaireService } from '../../../../../backend/src/services/questionnaire.service.ts'

const prisma = useTestDatabase()
const service = new QuestionnaireService(prisma)

beforeEach(async () => {
  await resetDatabase(prisma)
})

const newUser = async (email: string | null = null): Promise<string> =>
  (await prisma.user.create({ data: email ? { email, passwordHash: 'x' } : {} })).id

const byKind = (kind: string) => QUESTIONNAIRE_QUESTIONS.filter((q) => q.kind === kind)
const optionsOf = (questionId: number) =>
  QUESTIONNAIRE_OPTIONS.filter((o) => o.questionId === questionId)
const bestChoices = () =>
  [...byKind('experience'), ...byKind('knowledge')].map((q) => ({
    questionId: q.id,
    optionId: optionsOf(q.id).reduce((a, b) => (b.score > a.score ? b : a)).id,
  }))
const language = byKind('language')[0]!
const languageChoice = (slug: string) => ({
  questionId: language.id,
  optionId: optionsOf(language.id).find((o) => o.trackSlug === slug)!.id,
})
const allChoices = (slug = 'javascript') => [...bestChoices(), languageChoice(slug)]
const [knowledge] = byKind('knowledge')
const [code] = byKind('code')
const submit = (input: Partial<ResultsInput>) =>
  service.submitResults({ choices: allChoices(), submissions: [], ...input })

describe('QuestionnaireService.getQuestionnaire', () => {
  it('sert les questions sans score, sans solution ni cas cachés', async () => {
    const questions = await service.getQuestionnaire()

    expect(questions.map((q) => q.id)).toEqual(QUESTIONNAIRE_QUESTIONS.map((q) => q.id))
    expect(JSON.stringify(questions)).not.toMatch(/score|solution|isHidden/i)
    const knowledgeView = questions.find((q) => q.id === knowledge!.id)!
    expect(knowledgeView.options).toEqual(
      optionsOf(knowledge!.id).map((o) => ({ id: o.id, label: o.label })),
    )
    const codeView = questions.find((q) => q.id === code!.id)!
    expect(codeView).toMatchObject({ functionName: 'ajouter', options: [] })
    expect(codeView.testCases).toHaveLength(3)
  })
})

describe('QuestionnaireService.submitResults', () => {
  it('sans exercice soumis : débutant, premier chapitre débutant du parcours JavaScript', async () => {
    const outcome = await submit({})

    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.result).toMatchObject({
      level: 'beginner',
      practical: 0,
      track: { slug: 'javascript', name: 'JavaScript' },
      startChapter: { slug: 'syntaxe-et-nommage' },
    })
    expect(outcome.ok && outcome.result.exercises).toEqual(
      byKind('code').map((q) => expect.objectContaining({ questionId: q.id, passed: false })),
    )
  })

  it('enregistre le résultat, anonyme, avec les sous-scores entre 0 et 1', async () => {
    const outcome = await submit({})
    const result = outcome.ok ? outcome.result : null
    const javascript = CONTENT.tracks.find((t) => t.slug === 'javascript')

    expect(result?.placementId).toEqual(expect.any(Number))
    expect(await prisma.placement.findUnique({ where: { id: result!.placementId! } })).toEqual({
      id: result!.placementId,
      score: result!.score,
      level: result!.level,
      trackId: javascript!.id,
      declared: result!.declared / 100,
      knowledge: result!.knowledge / 100,
      practical: result!.practical / 100,
      userId: null,
      createdAt: expect.any(Date),
    })
  })

  it('rattache le résultat à l’apprenant donné', async () => {
    const learnerId = await newUser()
    const outcome = await service.submitResults(
      { choices: allChoices(), submissions: [] },
      learnerId,
    )
    const placementId = outcome.ok ? outcome.result.placementId : null

    expect(placementId).toEqual(expect.any(Number))
    expect((await prisma.placement.findUnique({ where: { id: placementId! } }))?.userId).toBe(
      learnerId,
    )
  })

  it('un exercice laissé vide compte comme non soumis, sans appeler le moteur', async () => {
    const outcome = await submit({
      submissions: [{ questionId: code!.id, code: '   ', programmingLanguage: 'javascript' }],
    })

    expect(outcome.ok && outcome.result.exercises[0]).toEqual({
      questionId: code!.id,
      title: code!.title,
      passedCases: 0,
      totalCases: 4,
      passed: false,
    })
  })

  it('un exercice resté au code de départ compte comme non soumis, sans appeler le moteur', async () => {
    const outcome = await submit({
      submissions: [
        {
          questionId: code!.id,
          code: `\n${code!.starterCode!}  `,
          programmingLanguage: 'javascript',
        },
      ],
    })

    expect(outcome.ok && outcome.result.exercises[0]).toEqual({
      questionId: code!.id,
      title: code!.title,
      passedCases: 0,
      totalCases: 4,
      passed: false,
    })
  })

  it('renvoie un débutant qui choisit TypeScript vers JavaScript', async () => {
    const outcome = await submit({ choices: allChoices('typescript') })

    expect(outcome.ok && outcome.result.track?.slug).toBe('javascript')
  })

  it.each([
    [
      'une option d’une autre question',
      () => ({ choices: [{ questionId: knowledge!.id, optionId: optionsOf(1)[0]!.id }] }),
      /n’appartient pas/,
    ],
    [
      'un choix pour un exercice',
      () => ({ choices: [{ questionId: code!.id, optionId: 1 }] }),
      /n’attend pas de choix/,
    ],
    [
      'une question inconnue',
      () => ({ choices: [{ questionId: 999, optionId: 1 }] }),
      /n’attend pas de choix/,
    ],
    [
      'du code pour une question à choix',
      () => ({
        choices: [],
        submissions: [
          { questionId: knowledge!.id, code: 'x', programmingLanguage: 'javascript' as const },
        ],
      }),
      /n’attend pas de code/,
    ],
    [
      'deux réponses à la même question',
      () => ({ choices: [languageChoice('javascript'), languageChoice('typescript')] }),
      /plusieurs réponses/,
    ],
    ['un questionnaire vide', () => ({ choices: [] }), /n’a pas de réponse/],
    [
      'une question à choix sans réponse',
      () => ({ choices: bestChoices() }),
      new RegExp(`La question ${language.id} n’a pas de réponse`),
    ],
  ])('refuse %s', async (_cas, input, message) => {
    const outcome = await submit(input())

    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toMatch(message)
  })
})

describe('QuestionnaireService.verify', () => {
  it('ne corrige que les questions de code', async () => {
    expect(await service.verify(knowledge!.id, 'function f() {}')).toBeNull()
    expect(await service.verify(999, 'function f() {}')).toBeNull()
  })

  it('refuse une syntaxe TypeScript non prise en charge sans appeler le moteur', async () => {
    const verification = await service.verify(code!.id, 'enum A { X }', 'typescript')

    expect(verification).toMatchObject({ ok: false, error: expect.stringMatching(/enum/) })
  })
})

describe('positionnement le plus récent d’un apprenant (LearnerService.getProgress)', () => {
  const premium = new PremiumService(prisma, [])
  const learners = new LearnerService(
    prisma,
    new CertificateService(prisma),
    new LearningPathService(prisma, premium),
  )
  const TRACK = CONTENT.tracks[0]!
  const AT = new Date('2026-11-06T10:00:00Z')
  const result = {
    score: 74,
    level: 'intermediate',
    trackId: TRACK.id,
    declared: 1 / 3,
    knowledge: 1,
    practical: 0.9,
    createdAt: AT,
  } as const

  it('donne le plus récent, sans ceux des autres apprenants', async () => {
    const ada = await newUser()
    const bob = await newUser()
    expect((await learners.getProgress(ada))?.placement).toBeNull()

    await prisma.placement.create({ data: { ...result, userId: ada } })
    await prisma.placement.create({
      data: { ...result, score: 90, createdAt: new Date(+AT + 1), userId: ada },
    })
    await prisma.placement.create({
      data: { ...result, createdAt: new Date(+AT + 2), userId: bob },
    })

    expect((await learners.getProgress(ada))?.placement).toEqual({
      score: 90,
      level: 'intermediate',
      track: { slug: TRACK.slug, name: TRACK.name },
      createdAt: new Date(+AT + 1),
    })
  })

  it('départage deux résultats de la même milliseconde par leur id', async () => {
    const ada = await newUser()
    await prisma.placement.create({ data: { ...result, userId: ada } })
    await prisma.placement.create({ data: { ...result, score: 12, userId: ada } })

    expect((await learners.getProgress(ada))?.placement?.score).toBe(12)
  })
})

describe('table placement', () => {
  const result = {
    score: 74,
    level: 'intermediate',
    trackId: CONTENT.tracks[0]!.id,
    declared: 1 / 3,
    knowledge: 1,
    practical: 0.9,
    createdAt: new Date('2026-11-06T10:00:00Z'),
  } as const

  it.each([
    ['un score au-delà de 100', { score: 101 }],
    ['un score négatif', { score: -1 }],
    ['un sous-score au-delà de 1', { practical: 1.5 }],
    ['un sous-score négatif', { declared: -0.1 }],
    ['le niveau ecosystem', { level: 'ecosystem' as const }],
  ])('la base refuse %s', async (_cas, invalid) => {
    await expect(prisma.placement.create({ data: { ...result, ...invalid } })).rejects.toThrow()
  })

  it('la base refuse un parcours inconnu', async () => {
    await expect(
      prisma.placement.create({ data: { ...result, trackId: 999_999 } }),
    ).rejects.toThrow()
  })

  it('supprimer un compte supprime ses résultats, pas ceux des anonymes', async () => {
    const userId = await newUser('ada@example.org')
    const mine = await prisma.placement.create({ data: { ...result, userId } })
    const anonymous = await prisma.placement.create({ data: result })

    await prisma.user.delete({ where: { id: userId } })

    expect(await prisma.placement.findUnique({ where: { id: mine.id } })).toBeNull()
    expect(await prisma.placement.findUnique({ where: { id: anonymous.id } })).not.toBeNull()
  })

  it('réinjecter le contenu vide les résultats', async () => {
    await prisma.placement.create({ data: result })

    await seedDatabase(prisma)

    expect(await prisma.placement.count()).toBe(0)
  })
})
