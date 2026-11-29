import type { ChapterLevel, UserRole } from '@scalar/shared/enums'

import type { Subscription } from '../entity/subscription.entity.ts'
import type { SubscriptionRepository } from '../repository/subscription.repository.ts'
import type { UserRepository } from '../repository/user.repository.ts'

/** Un admin relit tout sans payer ; sinon, un abonnement `active` dont la periode court encore. */
export function opensPremium(
  role: UserRole,
  subscription: Subscription | null,
  now: Date,
): boolean {
  return (
    role === 'admin' ||
    (subscription !== null &&
      subscription.status === 'active' &&
      subscription.currentPeriodEnd > now)
  )
}

export class PremiumService {
  private readonly users: UserRepository
  private readonly subscriptions: SubscriptionRepository
  private readonly premiumLevels: readonly ChapterLevel[]
  private readonly now: () => Date

  constructor(
    users: UserRepository,
    subscriptions: SubscriptionRepository,
    premiumLevels: readonly ChapterLevel[],
    now: () => Date = () => new Date(),
  ) {
    this.users = users
    this.subscriptions = subscriptions
    this.premiumLevels = premiumLevels
    this.now = now
  }

  async isPremium(userId: string | null): Promise<boolean> {
    if (userId === null) {
      return false
    }
    const user = await this.users.findById(userId)
    if (!user) {
      return false
    }
    const subscription = user.role === 'admin' ? null : await this.subscriptions.findByUser(userId)
    return opensPremium(user.role, subscription, this.now())
  }

  /** Gratuit, sauf les niveaux reserves au Premium (avance et ecosysteme). */
  isFreeChapter(level: ChapterLevel): boolean {
    return !this.premiumLevels.includes(level)
  }

  /** Aucun chapitre Premium dans le parcours : son certificat aussi est gratuit. */
  isFreeTrack(levels: readonly ChapterLevel[]): boolean {
    for (const level of levels) {
      if (!this.isFreeChapter(level)) {
        return false
      }
    }
    return true
  }
}
