import { beforeEach, describe, expect, it } from 'vitest'

import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { CONTENT } from '../../../../../backend/src/database/seed.ts'
import {
  CertificateService,
  generateCertificateCode,
} from '../../../../../backend/src/services/certificate.service.ts'

const JAVASCRIPT = CONTENT.tracks.find((t) => t.slug === 'javascript')!
const javascriptExercises = CONTENT.exercises.filter((e) =>
  CONTENT.chapters.some((c) => c.id === e.chapterId && c.trackId === JAVASCRIPT.id),
)
const request = { track: 'javascript', holderName: 'Ada Lovelace' }

const prisma = useTestDatabase()

beforeEach(async () => {
  await resetDatabase(prisma)
})

async function attempt(userId: string, exerciseId: number, passed: boolean): Promise<void> {
  const at = new Date()
  await prisma.exerciseProgress.create({
    data: { userId, exerciseId, attempts: 1, firstPassedAt: passed ? at : null, lastAttemptAt: at },
  })
}

async function open() {
  const service = new CertificateService(prisma)
  const { id } = await prisma.user.create({ data: {} })
  const pass = (exerciseIds: readonly number[]) =>
    Promise.all(exerciseIds.map((e) => attempt(id, e, true)))
  return { service, id, pass }
}

describe('generateCertificateCode', () => {
  it('produit des codes lisibles, sans caractère ambigu, tous différents', () => {
    const codes = Array.from({ length: 1_000 }, generateCertificateCode)

    for (const code of codes) {
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/)
    }
    expect(new Set(codes).size).toBe(codes.length)
  })
})

describe('CertificateService', () => {
  it('délivre le certificat quand tous les exercices du parcours sont réussis', async () => {
    const { service, id, pass } = await open()
    await pass(javascriptExercises.map((e) => e.id))

    const outcome = await service.issue(id, request)

    expect(outcome).toEqual({
      status: 'issued',
      certificate: {
        code: expect.any(String),
        holderName: 'Ada Lovelace',
        track: { slug: 'javascript', name: 'JavaScript' },
        issuedAt: expect.any(Date),
      },
    })
  })

  it('refuse tant qu’un exercice manque, même réussi ailleurs ou seulement tenté', async () => {
    const { service, id, pass } = await open()
    const [last, ...others] = javascriptExercises
    await pass(others.map((e) => e.id))
    await attempt(id, last!.id, false)

    expect(await service.issue(id, request)).toEqual({ status: 'not-completed' })
  })

  it('refuse un parcours sans exercice', async () => {
    const { service, id } = await open()

    expect(await service.issue(id, { ...request, track: 'conception' })).toEqual({
      status: 'not-completed',
    })
  })

  it('redemandé, renvoie le même certificat sans changer le nom figé', async () => {
    const { service, id, pass } = await open()
    await pass(javascriptExercises.map((e) => e.id))
    const first = await service.issue(id, request)

    const again = await service.issue(id, { ...request, holderName: 'Autre nom' })

    expect(again).toEqual({
      status: 'existing',
      certificate: first.status === 'issued' ? first.certificate : null,
    })
  })

  it('répond « introuvable » pour un apprenant ou un parcours inconnu', async () => {
    const { service, id } = await open()

    expect(await service.issue('00000000-0000-4000-8000-000000000000', request)).toEqual({
      status: 'learner-not-found',
    })
    expect(await service.issue(id, { ...request, track: 'python' })).toEqual({
      status: 'track-not-found',
    })
  })

  it('vérifie un certificat par son code, sans tenir compte de la casse', async () => {
    const { service, id, pass } = await open()
    await pass(javascriptExercises.map((e) => e.id))
    const issued = await service.issue(id, request)
    const code = issued.status === 'issued' ? issued.certificate.code : ''

    expect(await service.verify(code.toLowerCase())).toMatchObject({
      code,
      holderName: 'Ada Lovelace',
    })
    expect(await service.verify('AAAAA-AAAAA')).toBeNull()
    expect(await service.listForLearner(id)).toEqual([expect.objectContaining({ code })])
  })

  it('garde un certificat valable quand son parcours a été dépublié depuis', async () => {
    const { service, id, pass } = await open()
    await pass(javascriptExercises.map((e) => e.id))
    const issued = await service.issue(id, request)
    const code = issued.status === 'issued' ? issued.certificate.code : ''
    await prisma.track.update({ where: { id: JAVASCRIPT.id }, data: { status: 'draft' } })

    expect(await service.verify(code)).toMatchObject({ code, track: null })
  })

  it('liste les certificats du plus ancien au plus récent, puis par délivrance', async () => {
    const { service, id } = await open()
    const day = (n: number) => new Date(`2026-11-0${n}T10:00:00Z`)
    const [first, second, third] = CONTENT.tracks
    for (const [code, track, issuedAt] of [
      ['CCCCC-CCCCC', third!, day(2)],
      ['BBBBB-BBBBB', second!, day(1)],
      ['AAAAA-AAAAA', first!, day(1)],
    ] as const) {
      await prisma.certificate.create({
        data: { code, userId: id, trackId: track.id, holderName: 'Ada', issuedAt },
      })
    }

    expect((await service.listForLearner(id)).map((c) => c.code)).toEqual([
      'BBBBB-BBBBB',
      'AAAAA-AAAAA',
      'CCCCC-CCCCC',
    ])
  })

  it('la base refuse un code déjà attribué à un autre certificat', async () => {
    const { id } = await open()
    const [first, second] = CONTENT.tracks
    const issue = (trackId: number) =>
      prisma.certificate.create({
        data: { code: 'ABC12-ABC12', userId: id, trackId, holderName: 'Ada', issuedAt: new Date() },
      })
    await issue(first!.id)

    await expect(issue(second!.id)).rejects.toThrow()
  })
})
