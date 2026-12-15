import { computed, onMounted } from 'vue'
import type { ComputedRef } from 'vue'
import type { LessonDetail, TrackView } from '@scalar/shared/api'
import type { Episode } from '~/types/episode'
import { fetchLesson } from '~/services/tracks'
import { useCompletion } from './useCompletion'
import { useTrackData } from './useTrackData'
import { listEpisodes } from '~/utils/track'
import { apiErrorStatus } from '~/utils/apiError'

export interface LessonPage {
  // Chapitre Premium sans abonnement (403) : la page montre le verrou, pas la leçon.
  readonly locked: boolean
  readonly lesson: ComputedRef<LessonDetail>
  readonly track: ComputedRef<TrackView>
  readonly episode: ComputedRef<Episode>
}

export async function useLessonPage(): Promise<LessonPage> {
  const route = useRoute()
  const trackSlug = String(route.params.track ?? route.params.parcours ?? '')
  const chapterSlug = String(route.params.chapter ?? route.params.chapitre ?? '')
  const lessonSlug = String(route.params.lesson ?? route.params.lecon ?? '')

  // Enregistré avant le premier await : ensuite, Vue n'a plus d'instance active.
  onMounted(() => openEpisode())

  const { data: trackData, error: trackError } = await useTrackData(trackSlug)

  const { data: lessonData, error: lessonError } = await useAsyncData<LessonDetail>(
    `lesson:${trackSlug}:${chapterSlug}:${lessonSlug}`,
    () => fetchLesson(trackSlug, chapterSlug, lessonSlug),
  )

  // 403 : chapitre Premium, affiché comme verrou dans la page.
  // Autre erreur de l'API (5xx…) : la page d'erreur reçoit son vrai statut.
  const locked = apiErrorStatus(lessonError.value) === 403
  const fetchError = trackError.value ?? (locked ? null : lessonError.value)
  if (fetchError) throw toPageError(fetchError)

  const track = computed<TrackView>(() => {
    if (!trackData.value) {
      throw createError({ statusCode: 404, statusMessage: 'Parcours introuvable', fatal: true })
    }
    return trackData.value
  })

  const lesson = computed<LessonDetail>(() => {
    if (!lessonData.value) {
      throw createError({ statusCode: 404, statusMessage: 'Leçon introuvable', fatal: true })
    }
    return lessonData.value
  })

  const episode = computed<Episode>(() => {
    const list = listEpisodes(track.value)
    const found = list.find(
      (e) => e.kind === 'lesson' && e.chapter.slug === chapterSlug && e.slug === lessonSlug,
    )
    if (!found) {
      throw createError({ statusCode: 404, statusMessage: 'Épisode introuvable', fatal: true })
    }
    return found
  })

  function openEpisode(): void {
    // Une leçon verrouillée n'est pas « ouverte » : elle ne devient pas l'épisode en cours.
    if (!locked && track.value && episode.value) {
      const completion = useCompletion(track.value)
      completion.open(episode.value)
    }
  }

  return {
    locked,
    lesson,
    track,
    episode,
  }
}
