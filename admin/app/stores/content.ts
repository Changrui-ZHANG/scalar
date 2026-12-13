/** Contenu du backoffice : chaque page recharge depuis l'API ce qu'elle affiche. */

function required<T>(result: ApiResult<T>): T {
  if (!result.ok) {
    throw createError({
      statusCode: result.status ?? 503,
      statusMessage: result.message,
      fatal: true,
    })
  }
  return result.data
}

const orNull = <T>(result: ApiResult<T>): T | null =>
  !result.ok && result.status === 404 ? null : required(result)

export const useContentStore = defineStore('content', () => {
  const api = useApi()
  const tracks = ref<readonly Track[]>([])
  const chapters = ref<readonly Chapter[]>([])
  const lessons = ref<readonly Lesson[]>([])
  const exercises = ref<readonly Exercise[]>([])

  async function loadTracks(): Promise<void> {
    tracks.value = required(await api<Track[]>('/admin/tracks'))
  }

  async function loadChapters(trackId: number): Promise<void> {
    chapters.value = required(await api<Chapter[]>(`/admin/tracks/${trackId}/chapters`))
  }

  async function loadLessons(chapterId: number): Promise<void> {
    lessons.value = required(await api<Lesson[]>(`/admin/chapters/${chapterId}/lessons`))
  }

  async function loadExercises(chapterId: number): Promise<void> {
    exercises.value = required(await api<Exercise[]>(`/admin/chapters/${chapterId}/exercises`))
  }

  /** Chapitres, lecons et exercices du parcours, brouillons compris, dans l'ordre de l'API. */
  async function loadOutline(trackId: number): Promise<readonly OutlineChapter[]> {
    const list = required(await api<Chapter[]>(`/admin/tracks/${trackId}/chapters`))
    return Promise.all(
      list.map(async (chapter) => {
        const [lessonsOf, exercisesOf] = await Promise.all([
          api<Lesson[]>(`/admin/chapters/${chapter.id}/lessons`),
          api<Exercise[]>(`/admin/chapters/${chapter.id}/exercises`),
        ])
        return { chapter, lessons: required(lessonsOf), exercises: required(exercisesOf) }
      }),
    )
  }

  const tryExercise = (id: number, code: string): Promise<ApiResult<Verification>> =>
    api<Verification>(`/admin/exercises/${id}/verifications`, { method: 'POST', body: { code } })

  const findTrack = async (id: number): Promise<Track | null> =>
    orNull(await api<Track>(`/admin/tracks/${id}`))

  const findChapter = async (trackId: number, id: number): Promise<Chapter | null> =>
    orNull(await api<Chapter>(`/admin/tracks/${trackId}/chapters/${id}`))

  const findLesson = async (id: number): Promise<Lesson | null> =>
    orNull(await api<Lesson>(`/admin/lessons/${id}`))

  const findExercise = async (id: number): Promise<Exercise | null> =>
    orNull(await api<Exercise>(`/admin/exercises/${id}`))

  // L'API cree toujours en brouillon et refuse un `status` a la creation.
  async function createTrack({ status: _, ...fields }: TrackInput): Promise<SaveResult<Track>> {
    return toSaveResult(await api<Track>('/admin/tracks', { method: 'POST', body: fields }))
  }

  async function updateTrack(id: number, input: TrackInput): Promise<SaveResult<Track>> {
    return toSaveResult(await api<Track>(`/admin/tracks/${id}`, { method: 'PATCH', body: input }))
  }

  async function createChapter(
    trackId: number,
    { status: _, ...fields }: ChapterInput,
  ): Promise<SaveResult<Chapter>> {
    return toSaveResult(
      await api<Chapter>(`/admin/tracks/${trackId}/chapters`, { method: 'POST', body: fields }),
    )
  }

  async function updateChapter(
    trackId: number,
    id: number,
    input: ChapterInput,
  ): Promise<SaveResult<Chapter>> {
    return toSaveResult(
      await api<Chapter>(`/admin/tracks/${trackId}/chapters/${id}`, {
        method: 'PATCH',
        body: input,
      }),
    )
  }

  async function createLesson(
    chapterId: number,
    { status: _, ...fields }: LessonInput,
  ): Promise<SaveResult<Lesson>> {
    return toSaveResult(
      await api<Lesson>(`/admin/chapters/${chapterId}/lessons`, { method: 'POST', body: fields }),
    )
  }

  async function updateLesson(id: number, input: LessonInput): Promise<SaveResult<Lesson>> {
    return toSaveResult(await api<Lesson>(`/admin/lessons/${id}`, { method: 'PATCH', body: input }))
  }

  async function createExercise(
    chapterId: number,
    input: ExerciseInput,
  ): Promise<SaveResult<Exercise>> {
    const { status: _, ...fields } = toExerciseData(input)
    return toSaveResult(
      await api<Exercise>(`/admin/chapters/${chapterId}/exercises`, {
        method: 'POST',
        body: fields,
      }),
    )
  }

  async function updateExercise(
    id: number,
    { generatedByAi: _, ...input }: ExerciseInput,
  ): Promise<SaveResult<Exercise>> {
    return toSaveResult(
      await api<Exercise>(`/admin/exercises/${id}`, {
        method: 'PATCH',
        body: toExerciseData(input),
      }),
    )
  }

  async function setExerciseStatus(
    id: number,
    status: ContentStatus,
  ): Promise<SaveResult<Exercise>> {
    return toSaveResult(
      await api<Exercise>(`/admin/exercises/${id}`, { method: 'PATCH', body: { status } }),
    )
  }

  const checkSolution = (id: number): Promise<ApiResult<SolutionCheck>> =>
    api<SolutionCheck>(`/admin/exercises/${id}/solution-check`, { method: 'POST' })

  const generateExercise = (chapterId: number, topic: string): Promise<ApiResult<GeneratedDraft>> =>
    api<GeneratedDraft>(`/admin/chapters/${chapterId}/exercises/generate`, {
      method: 'POST',
      body: { topic },
    })

  /** `functionName` : celui d'un exercice existant, que la proposition doit reprendre. */
  const proposeExercise = (
    chapterId: number,
    topic: string,
    functionName?: string,
  ): Promise<ApiResult<ExerciseProposal>> =>
    api<ExerciseProposal>(`/admin/chapters/${chapterId}/exercises/draft`, {
      method: 'POST',
      body: functionName ? { topic, functionName } : { topic },
    })

  return {
    tracks,
    chapters,
    lessons,
    exercises,
    loadTracks,
    loadChapters,
    loadLessons,
    loadExercises,
    loadOutline,
    tryExercise,
    findTrack,
    findChapter,
    findLesson,
    findExercise,
    createTrack,
    updateTrack,
    createChapter,
    updateChapter,
    createLesson,
    updateLesson,
    createExercise,
    updateExercise,
    setExerciseStatus,
    checkSolution,
    generateExercise,
    proposeExercise,
  }
})

// Sans cela, une modification du store en developpement laisse l'ancienne
// version en place jusqu'au prochain rechargement complet de la page.
if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useContentStore, import.meta.hot))
}
