import { beforeEach, describe, expect, it } from 'vitest'

import { fakeHasher } from '../../../../fixtures/backend/auth.fixtures.ts'
import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { PAST, subscription } from '../../../../fixtures/backend/premium.fixtures.ts'
import { CONTENT } from '../../../../../backend/src/database/seed.ts'
import type { NewSubscription } from '../../../../../backend/src/models/subscription.model.ts'
import {
  ADMIN_USERS_LIMIT,
  AdminUsersService,
} from '../../../../../backend/src/services/admin-users.service.ts'

const prisma = useTestDatabase()
const service = new AdminUsersService(prisma, fakeHasher)

beforeEach(async () => {
  await resetDatabase(prisma)
})

const register = (email: string) => prisma.user.create({ data: { email, passwordHash: 'x' } })
const registerAdmin = (email: string) =>
  prisma.user.create({ data: { email, passwordHash: 'x', role: 'admin' } })
const anonymous = () => prisma.user.create({ data: {} })
const subscribe = (data: NewSubscription) => prisma.subscription.create({ data })

describe('AdminUsersService.listUsers', () => {
  it('liste les comptes inscrits, du plus récent au plus ancien, sans les anonymes', async () => {
    await anonymous()
    const ada = await register('ada@example.com')
    await new Promise((resolve) => setTimeout(resolve, 5))
    const eve = await register('eve@example.com')

    const { total, users: rows } = await service.listUsers({})

    expect(total).toBe(2)
    expect(rows.map((u) => u.id)).toEqual([eve.id, ada.id])
    expect(rows[0]).toEqual({
      id: eve.id,
      email: 'eve@example.com',
      role: 'learner',
      createdAt: eve.createdAt,
      premium: false,
      subscription: null,
    })
  })

  it('décrit l’abonnement de chaque compte et dit s’il ouvre le Premium', async () => {
    const ada = await register('ada@example.com')
    const eve = await register('eve@example.com')
    await subscribe(subscription(ada.id, { plan: 'yearly' }))
    await subscribe(subscription(eve.id, { currentPeriodEnd: PAST }))

    const rows = (await service.listUsers({})).users
    const byEmail = new Map(rows.map((u) => [u.email, u]))

    expect(byEmail.get('ada@example.com')).toMatchObject({
      premium: true,
      subscription: {
        status: 'active',
        plan: 'yearly',
        currentPeriodEnd: subscription(ada.id).currentPeriodEnd,
      },
    })
    expect(byEmail.get('eve@example.com')?.premium).toBe(false)
  })

  it('compte un admin comme Premium, sans abonnement', async () => {
    await registerAdmin('admin@example.com')

    expect((await service.listUsers({})).users[0]).toMatchObject({ role: 'admin', premium: true })
  })

  it('liste les admins parmi les comptes inscrits', async () => {
    const ada = await register('ada@example.com')
    await new Promise((resolve) => setTimeout(resolve, 5))
    const admin = await registerAdmin('admin@example.com')

    expect((await service.listUsers({})).users.map((u) => u.id)).toEqual([admin.id, ada.id])
  })

  it('prend % et _ à la lettre dans la recherche par email', async () => {
    await register('ada.lovelace@example.com')
    await register('eve_100%@example.org')

    expect((await service.listUsers({ email: '_100%' })).users.map((u) => u.email)).toEqual([
      'eve_100%@example.org',
    ])
    expect((await service.listUsers({ email: '%' })).total).toBe(1)
  })

  it('cherche par morceau d’email, sans tenir compte de la casse', async () => {
    await register('ada.lovelace@example.com')
    await register('eve@example.org')

    expect((await service.listUsers({ email: 'LOVE' })).users.map((u) => u.email)).toEqual([
      'ada.lovelace@example.com',
    ])
    expect((await service.listUsers({ email: '  ' })).total).toBe(2)
  })

  it('filtre par état de l’abonnement, ou sans abonnement', async () => {
    const ada = await register('ada@example.com')
    const bob = await register('bob@example.com')
    const eve = await register('eve@example.com')
    await register('zoe@example.com')
    await subscribe(subscription(ada.id))
    await subscribe(subscription(bob.id, { status: 'past_due' }))
    await subscribe(subscription(eve.id, { status: 'canceled' }))

    const emails = async (filter: Parameters<typeof service.listUsers>[0]) =>
      (await service.listUsers(filter)).users.map((u) => u.email)

    expect(await emails({ subscription: 'active' })).toEqual(['ada@example.com'])
    expect(await emails({ subscription: 'past_due' })).toEqual(['bob@example.com'])
    expect(await emails({ subscription: 'canceled' })).toEqual(['eve@example.com'])
    expect(await emails({ subscription: 'none' })).toEqual(['zoe@example.com'])
    expect(await emails({ subscription: 'active', email: 'eve' })).toEqual([])
  })

  it(`renvoie ${ADMIN_USERS_LIMIT} comptes au plus, avec le total`, async () => {
    for (let i = 0; i < ADMIN_USERS_LIMIT + 3; i += 1) {
      await register(`u${i}@example.com`)
    }

    const { total, users: rows } = await service.listUsers({})

    expect(total).toBe(ADMIN_USERS_LIMIT + 3)
    expect(rows).toHaveLength(ADMIN_USERS_LIMIT)
  })
})

describe('AdminUsersService.metrics', () => {
  it('compte tout à zéro sur une base vide', async () => {
    expect(await service.metrics()).toEqual({
      learners: 0,
      registered: 0,
      premium: 0,
      attemptedExercises: 0,
      passedExercises: 0,
      certificates: 0,
      subscriptions: { active: 0, past_due: 0, canceled: 0 },
    })
  })

  it('compte apprenants, inscrits, Premium, exercices, certificats et abonnements', async () => {
    const learner = await anonymous()
    const ada = await register('ada@example.com')
    const bob = await register('bob@example.com')
    const eve = await register('eve@example.com')
    await registerAdmin('admin@example.com')
    await subscribe(subscription(ada.id))
    await subscribe(subscription(bob.id, { currentPeriodEnd: PAST }))
    await subscribe(subscription(eve.id, { status: 'past_due' }))
    const at = new Date()
    const [first, second] = CONTENT.exercises.map((e) => e.id)
    // Une ligne par apprenant et par exercice : tentatives comptees, premiere reussite datee.
    await prisma.exerciseProgress.createMany({
      data: [
        { userId: learner.id, exerciseId: first!, attempts: 1, lastAttemptAt: at },
        { userId: ada.id, exerciseId: first!, attempts: 1, firstPassedAt: at, lastAttemptAt: at },
        { userId: ada.id, exerciseId: second!, attempts: 2, firstPassedAt: at, lastAttemptAt: at },
      ],
    })
    await prisma.certificate.create({
      data: {
        code: 'AAAAA-AAAAA',
        userId: ada.id,
        trackId: CONTENT.tracks[0]!.id,
        holderName: 'Ada',
        issuedAt: at,
      },
    })

    expect(await service.metrics()).toEqual({
      // Les admins ne sont pas des apprenants ; un anonyme, si.
      learners: 4,
      registered: 3,
      // Celui de Bob est actif en base, mais sa période est finie.
      premium: 1,
      attemptedExercises: 3,
      passedExercises: 2,
      certificates: 1,
      subscriptions: { active: 2, past_due: 1, canceled: 0 },
    })
  })
})

describe('AdminUsersService.createUser', () => {
  it('crée un apprenant, email en minuscules et mot de passe haché', async () => {
    const outcome = await service.createUser({
      email: ' Neo@Example.com ',
      password: 'mot de passe',
    })

    expect(outcome).toMatchObject({
      status: 'created',
      account: { email: 'neo@example.com', role: 'learner' },
    })
    const stored = await prisma.user.findUnique({ where: { email: 'neo@example.com' } })
    expect(stored?.passwordHash).toBe('hash:mot de passe')
    expect(JSON.stringify(outcome)).not.toContain('hash:')
  })

  it('refuse un email pris, un email invalide et un mot de passe trop court', async () => {
    await register('ada@example.com')

    expect(
      await service.createUser({ email: 'ada@example.com', password: 'mot de passe' }),
    ).toEqual({
      status: 'email-taken',
    })
    expect(
      (await service.createUser({ email: 'pas-un-email', password: 'mot de passe' })).status,
    ).toBe('invalid')
    expect((await service.createUser({ email: 'neo@example.com', password: 'abc' })).status).toBe(
      'invalid',
    )
  })
})
