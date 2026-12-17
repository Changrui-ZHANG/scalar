// Toute recherche part du parcours : un element n'est servi que si ses parents sont publies.

import type { Chapter, Exercise, Lesson, PrismaClient, Track } from '@prisma/client'
import type { ChapterLevel, ProgrammingLanguage } from '@scalar/shared/enums'
import { parseMarkdown } from '@scalar/shared/markdown'

import { CHAPTER_ORDER, ORDER_BY_POSITION, PUBLISHED } from '../constants.ts'

export interface TrackLink {
  readonly slug: string
  readonly name: string
}

export interface TrackSummary extends TrackLink {
  readonly summary: string
  readonly programmingLanguage: ProgrammingLanguage | null
  readonly prerequisite: TrackLink | null
}

/** Intertitre `##` d'une lecon : `id` est l'ancre de la page de la lecon. */
export interface TrackLessonHeading {
  readonly id: string
  readonly text: string
}

export interface TrackChapter {
  readonly slug: string
  readonly title: string
  readonly summary: string
  readonly level: ChapterLevel
  /** Rang continu dans le parcours, a partir de 1 : jamais la valeur de `position`. */
  readonly number: number
  readonly lessons: readonly {
    readonly slug: string
    readonly title: string
    readonly summary: string
    readonly headings: readonly TrackLessonHeading[]
  }[]
  readonly exercises: readonly {
    readonly slug: string
    readonly title: string
    readonly instructions: string
  }[]
}

export interface TrackView {
  readonly track: TrackSummary
  readonly chapters: readonly TrackChapter[]
}

export const toTrackLink = (track: Track): TrackLink => ({ slug: track.slug, name: track.name })

/** Resume d'un parcours ; `allTracks` sert a retrouver son prerequis publie. */
function toTrackSummary(track: Track, allTracks: readonly Track[]): TrackSummary {
  let prerequisite: TrackLink | null = null
  for (const other of allTracks) {
    if (other.id === track.prerequisiteTrackId) {
      prerequisite = toTrackLink(other)
    }
  }
  return {
    ...toTrackLink(track),
    summary: track.summary,
    programmingLanguage: track.programmingLanguage,
    prerequisite,
  }
}

/** Intertitres `##` du cours, avec la meme ancre que sur la page de la lecon (parseMarkdown). */
function listHeadings(body: string): TrackLessonHeading[] {
  const headings: TrackLessonHeading[] = []
  for (const block of parseMarkdown(body)) {
    if (block.type === 'heading') {
      headings.push({ id: block.id, text: block.text })
    }
  }
  return headings
}

export const rank = <T extends { id: number }>(items: readonly T[], item: T): number =>
  items.findIndex((i) => i.id === item.id) + 1

type ChapterWithContent = Chapter & {
  readonly lessons: readonly Lesson[]
  readonly exercises: readonly Exercise[]
}

export class TrackService {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async listTracks(): Promise<readonly TrackSummary[]> {
    const tracks = await this.prisma.track.findMany({
      where: { status: PUBLISHED },
      orderBy: ORDER_BY_POSITION,
    })
    return tracks.map((t) => toTrackSummary(t, tracks))
  }

  async getTrack(trackSlug: string): Promise<TrackView | null> {
    const track = await this.prisma.track.findFirst({
      where: { slug: trackSlug, status: PUBLISHED },
    })
    if (!track) {
      return null
    }
    const chapters = await this.prisma.chapter.findMany({
      where: { trackId: track.id, status: PUBLISHED },
      orderBy: CHAPTER_ORDER,
      include: {
        lessons: { where: { status: PUBLISHED }, orderBy: ORDER_BY_POSITION },
        exercises: { where: { status: PUBLISHED }, orderBy: ORDER_BY_POSITION },
      },
    })
    // Le prerequis n'est cite que s'il est lui-meme publie.
    const publishedTracks = await this.prisma.track.findMany({ where: { status: PUBLISHED } })
    return {
      track: toTrackSummary(track, publishedTracks),
      chapters: chapters.map((c, i) => toTrackChapter(track, c, i + 1)),
    }
  }
}

function toTrackChapter(track: Track, chapter: ChapterWithContent, number: number): TrackChapter {
  // Un parcours sans langage n'a que des lecons.
  const exercises = track.programmingLanguage === null ? [] : chapter.exercises
  return {
    slug: chapter.slug,
    title: chapter.title,
    summary: chapter.summary,
    level: chapter.level,
    number,
    lessons: chapter.lessons.map((l) => ({
      slug: l.slug,
      title: l.title,
      summary: l.summary,
      headings: listHeadings(l.body),
    })),
    exercises: exercises.map((e) => ({
      slug: e.slug,
      title: e.title,
      instructions: e.instructions,
    })),
  }
}
