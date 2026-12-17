import type { PrismaClient, Subscription } from '@prisma/client'
import type { ChapterLevel, UserRole } from '@scalar/shared/enums'

import { CHAPTER_ORDER, PUBLISHED } from '../constants.ts'
import { isUuid } from './utils/uuid.ts'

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
  private readonly prisma: PrismaClient
  private readonly premiumLevels: readonly ChapterLevel[]
  private readonly now: () => Date

  constructor(
    prisma: PrismaClient,
    premiumLevels: readonly ChapterLevel[],
    now: () => Date = () => new Date(),
  ) {
    this.prisma = prisma
    this.premiumLevels = premiumLevels
    this.now = now
  }

  async isPremium(userId: string | null): Promise<boolean> {
    if (userId === null || !isUuid(userId)) {
      return false
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, subscription: true },
    })
    if (!user) {
      return false
    }
    return opensPremium(user.role, user.subscription, this.now())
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

  /** Faux pour un chapitre introuvable : son 404 vient ensuite, du controleur. */
  async isChapterLocked(
    trackSlug: string,
    chapterSlug: string,
    userId: string | null,
  ): Promise<boolean> {
    const chapter = await this.prisma.chapter.findFirst({
      where: {
        slug: chapterSlug,
        status: PUBLISHED,
        track: { slug: trackSlug, status: PUBLISHED },
      },
      select: { level: true },
    })
    if (!chapter || this.isFreeChapter(chapter.level)) {
      return false
    }
    return !(await this.isPremium(userId))
  }

  /** Faux pour un parcours introuvable. */
  async isFreeTrackSlug(trackSlug: string): Promise<boolean> {
    const track = await this.prisma.track.findFirst({
      where: { slug: trackSlug, status: PUBLISHED },
      include: { chapters: { where: { status: PUBLISHED }, orderBy: CHAPTER_ORDER } },
    })
    return track !== null && this.isFreeTrack(track.chapters.map((chapter) => chapter.level))
  }
}
