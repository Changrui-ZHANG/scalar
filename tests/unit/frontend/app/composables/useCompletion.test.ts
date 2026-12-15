import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TrackView } from '@scalar/shared/api'
import type { Episode } from '~/types/episode'
import * as analytics from '~/services/analytics'
import { useProgressStore } from '~/stores/progress'
import { chapterKey, exerciseKey, lessonKey } from '~/utils/track'
import { useCompletion } from '../../../../../frontend/app/composables/useCompletion'

const MOCK_TRACK: TrackView = {
  track: {
    slug: 'javascript',
    name: 'JavaScript',
    summary: 'Le langage du Web',
    programmingLanguage: 'javascript',
    prerequisite: null,
  },
  chapters: [
    {
      slug: 'intro',
      title: 'Introduction',
      summary: 'Les bases',
      level: 'beginner',
      number: 1,
      free: true,
      lessons: [
        {
          slug: 'first-lesson',
          title: 'Première leçon',
          summary: 'Intro',
          headings: [],
        },
      ],
      exercises: [
        {
          slug: 'first-exercise',
          title: 'Premier exercice',
          instructions: 'Ecris du code',
        },
      ],
    },
  ],
}

describe('composables/useCompletion', () => {
  let trackEventSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    trackEventSpy = vi.spyOn(analytics, 'trackEvent').mockImplementation(() => {})
    trackEventSpy.mockClear()
  })

  it('termine le chapitre et le signale quand la leçon en est le dernier épisode', () => {
    const store = useProgressStore()
    // Pre-complete the exercise so the lesson is the last item in the chapter
    store.complete('javascript', [exerciseKey('intro', 'first-exercise')])

    const { complete } = useCompletion(MOCK_TRACK)
    const episode: Episode = {
      kind: 'lesson',
      key: lessonKey('intro', 'first-lesson'),
      trackSlug: 'javascript',
      chapter: {
        slug: 'intro',
        title: 'Introduction',
        number: 1,
        level: 'beginner',
      },
      slug: 'first-lesson',
      title: 'Première leçon',
      excerpt: 'Intro',
      indexInChapter: 1,
      chapterEpisodeCount: 2,
      path: '/parcours/javascript/intro/lecon/first-lesson',
    }

    complete(episode)

    expect(store.completedFor('javascript').has(chapterKey('intro'))).toBe(true)
    expect(trackEventSpy).toHaveBeenCalledOnce()
    expect(trackEventSpy).toHaveBeenCalledWith('chapitre-termine', {
      parcours: 'javascript',
      chapitre: 'intro',
    })
  })

  it('ne signale rien quand la leçon était déjà terminée', () => {
    const store = useProgressStore()
    store.complete('javascript', [lessonKey('intro', 'first-lesson')])

    const { complete } = useCompletion(MOCK_TRACK)
    const episode: Episode = {
      kind: 'lesson',
      key: lessonKey('intro', 'first-lesson'),
      trackSlug: 'javascript',
      chapter: {
        slug: 'intro',
        title: 'Introduction',
        number: 1,
        level: 'beginner',
      },
      slug: 'first-lesson',
      title: 'Première leçon',
      excerpt: 'Intro',
      indexInChapter: 1,
      chapterEpisodeCount: 2,
      path: '/parcours/javascript/intro/lecon/first-lesson',
    }

    complete(episode)
    expect(trackEventSpy).not.toHaveBeenCalled()
  })
})
