import { beforeEach, describe, expect, it } from 'vitest'

import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import {
  contentWithPremiumConditions,
  subscription,
} from '../../../../fixtures/backend/premium.fixtures.ts'
import type { NewSubscription } from '../../../../../backend/src/models/subscription.model.ts'
import { PremiumService } from '../../../../../backend/src/services/premium.service.ts'

const NOW = new Date('2026-11-22T12:00:00Z')
const TOMORROW = new Date('2026-11-23T12:00:00Z')
const YESTERDAY = new Date('2026-11-21T12:00:00Z')

const prisma = useTestDatabase()
const service = new PremiumService(prisma, ['advanced', 'ecosystem'], () => NOW)

beforeEach(async () => {
  await resetDatabase(prisma, contentWithPremiumConditions())
})

// Un seul abonnement par compte : le suivant remplace le precedent, comme le webhook Stripe.
const save = (data: NewSubscription) =>
  prisma.subscription.upsert({ where: { userId: data.userId }, create: data, update: data })

async function setup() {
  const ada = await prisma.user.create({ data: { email: 'ada@example.com', passwordHash: 'x' } })
  return { subscriptions: { save }, service, ada }
}

describe('PremiumService.isPremium', () => {
  it('refuse sans compte, pour un inconnu ou un apprenant anonyme', async () => {
    const { service } = await setup()
    const anonymous = await prisma.user.create({ data: {} })

    expect(await service.isPremium(null)).toBe(false)
    expect(await service.isPremium('00000000-0000-4000-8000-000000000000')).toBe(false)
    expect(await service.isPremium('pas-un-uuid')).toBe(false)
    expect(await service.isPremium(anonymous.id)).toBe(false)
  })

  it('refuse un compte sans abonnement', async () => {
    const { service, ada } = await setup()

    expect(await service.isPremium(ada.id)).toBe(false)
  })

  it('accepte un abonnement actif dont la période n’est pas finie', async () => {
    const { subscriptions, service, ada } = await setup()
    await subscriptions.save(subscription(ada.id, { currentPeriodEnd: TOMORROW }))

    expect(await service.isPremium(ada.id)).toBe(true)
  })

  it('refuse un abonnement actif dont la période est finie', async () => {
    const { subscriptions, service, ada } = await setup()
    await subscriptions.save(subscription(ada.id, { currentPeriodEnd: YESTERDAY }))

    expect(await service.isPremium(ada.id)).toBe(false)
  })

  it('refuse un abonnement en échec de paiement ou résilié, même en cours de période', async () => {
    const { subscriptions, service, ada } = await setup()

    for (const status of ['past_due', 'canceled'] as const) {
      await subscriptions.save(subscription(ada.id, { status, currentPeriodEnd: TOMORROW }))
      expect(await service.isPremium(ada.id), status).toBe(false)
    }
  })

  it('accepte un admin sans abonnement', async () => {
    const { service } = await setup()
    const admin = await prisma.user.create({
      data: { email: 'admin@example.com', passwordHash: 'x', role: 'admin' },
    })

    expect(await service.isPremium(admin.id)).toBe(true)
  })
})

describe('PremiumService.isFreeChapter', () => {
  it('ouvre débutant et intermédiaire, réserve avancé et écosystème au Premium', async () => {
    const { service } = await setup()

    expect(service.isFreeChapter('beginner')).toBe(true)
    expect(service.isFreeChapter('intermediate')).toBe(true)
    expect(service.isFreeChapter('advanced')).toBe(false)
    expect(service.isFreeChapter('ecosystem')).toBe(false)
  })
})

describe('PremiumService.isFreeTrack', () => {
  it('gratuit seulement sans aucun chapitre Premium', async () => {
    const { service } = await setup()

    expect(service.isFreeTrack(['beginner', 'intermediate'])).toBe(true)
    expect(service.isFreeTrack(['beginner', 'ecosystem'])).toBe(false)
    expect(service.isFreeTrack([])).toBe(true)
  })
})

describe('PremiumService.isChapterLocked', () => {
  it('ouvre un chapitre gratuit à tous, un chapitre Premium aux seuls abonnés', async () => {
    const { subscriptions, ada } = await setup()

    expect(await service.isChapterLocked('javascript', 'variables', null)).toBe(false)
    expect(await service.isChapterLocked('javascript', 'conditions', null)).toBe(true)
    expect(await service.isChapterLocked('javascript', 'conditions', ada.id)).toBe(true)

    await subscriptions.save(subscription(ada.id))
    expect(await service.isChapterLocked('javascript', 'conditions', ada.id)).toBe(false)
  })

  it('ne verrouille pas un chapitre introuvable : le 404 vient ensuite', async () => {
    expect(await service.isChapterLocked('javascript', 'inconnu', null)).toBe(false)
    expect(await service.isChapterLocked('inconnu', 'conditions', null)).toBe(false)
  })
})

describe('PremiumService.isFreeTrackSlug', () => {
  it('gratuit sans chapitre Premium publié, jamais pour un parcours introuvable', async () => {
    expect(await service.isFreeTrackSlug('conception')).toBe(true)
    expect(await service.isFreeTrackSlug('javascript')).toBe(false)
    expect(await service.isFreeTrackSlug('inconnu')).toBe(false)
  })
})
