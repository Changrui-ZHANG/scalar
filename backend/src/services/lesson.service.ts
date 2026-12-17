import type { PrismaClient } from '@prisma/client'

import { CHAPTER_ORDER, ORDER_BY_POSITION, PUBLISHED } from '../constants.ts'
import type { TrackLink } from './track.service.ts'
import { rank, toTrackLink } from './track.service.ts'

export interface LessonDetail {
  readonly slug: string
  readonly title: string
  readonly summary: string
  readonly body: string
  readonly lastReviewedAt: string | null
  readonly number: number
  readonly track: TrackLink
  readonly chapter: { readonly slug: string; readonly title: string; readonly number: number }
}

export class LessonService {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async getLesson(
    trackSlug: string,
    chapterSlug: string,
    lessonSlug: string,
  ): Promise<LessonDetail | null> {
    // Une lecon n'est servie que si son chapitre et son parcours sont publies eux aussi.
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
      include: { chapter: { include: { track: true } } },
    })
    if (!lesson) {
      return null
    }
    const { chapter } = lesson
    const chapters = await this.prisma.chapter.findMany({
      where: { trackId: chapter.trackId, status: PUBLISHED },
      orderBy: CHAPTER_ORDER,
    })
    const siblings = await this.prisma.lesson.findMany({
      where: { chapterId: chapter.id, status: PUBLISHED },
      orderBy: ORDER_BY_POSITION,
    })
    return {
      slug: lesson.slug,
      title: lesson.title,
      summary: lesson.summary,
      body: lesson.body,
      lastReviewedAt: lesson.lastReviewedAt?.toISOString() ?? null,
      number: rank(siblings, lesson),
      track: toTrackLink(chapter.track),
      chapter: { slug: chapter.slug, title: chapter.title, number: rank(chapters, chapter) },
    }
  }
}
