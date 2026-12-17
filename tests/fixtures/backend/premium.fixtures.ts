import type { Content } from '../../../backend/src/database/seed.ts'
import { CONTENT } from '../../../backend/src/database/seed.ts'
import type { NewSubscription } from '../../../backend/src/models/subscription.model.ts'

export const FUTURE = new Date('2099-01-01T00:00:00Z')
export const PAST = new Date('2000-01-01T00:00:00Z')

export function subscription(
  userId: string,
  extra: Partial<NewSubscription> = {},
): NewSubscription {
  return {
    userId,
    status: 'active',
    plan: 'monthly',
    currentPeriodEnd: FUTURE,
    stripeCustomerId: `cus_${userId}`,
    stripeSubscriptionId: `sub_${userId}`,
    ...extra,
  }
}

/** Dependances de `buildApp` pour les tests qui ne portent pas sur le verrou Premium. */
export function allChaptersFree() {
  return { premiumLevels: [] }
}

/**
 * Contenu du depot, avec « conditions » classe Avance : le contenu n'a d'exercices que dans
 * des chapitres Debutant, il faut donc un chapitre Premium qui en ait. A passer a `resetDatabase`.
 */
export function contentWithPremiumConditions(): Content {
  return {
    ...CONTENT,
    chapters: CONTENT.chapters.map((chapter) =>
      chapter.slug === 'conditions' ? { ...chapter, level: 'advanced' as const } : chapter,
    ),
  }
}
