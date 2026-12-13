const CHECK_TOASTS = {
  passed: { title: 'Solution de l’IA vérifiée : relisez avant de publier.', color: 'success' },
  failed: { title: 'La solution de l’IA échoue à ses cas de test : à corriger.', color: 'warning' },
  unchecked: { title: 'Moteur injoignable : vérifiez la solution plus tard.', color: 'warning' },
} as const

const PROPOSAL_TOASTS = {
  passed: {
    title: 'Formulaire rempli par l’IA : sa solution passe ses cas de test. Relisez puis créez.',
    color: 'success',
  },
  failed: {
    title: 'Formulaire rempli par l’IA, mais sa solution échoue à ses cas de test : à corriger.',
    color: 'warning',
  },
  unchecked: {
    title: 'Formulaire rempli par l’IA. Moteur injoignable : solution non vérifiée.',
    color: 'warning',
  },
} as const

/** Brouillon redige par l'IA a partir d'un titre ; null et message d'erreur en cas d'echec. */
export function useExerciseGeneration(chapterId: number) {
  const store = useContentStore()
  const toast = useToast()
  const generating = ref(false)

  async function generate(title: string): Promise<Exercise | null> {
    generating.value = true
    try {
      const result = await store.generateExercise(chapterId, title.trim())
      if (!result.ok) {
        toast.add({ title: result.message, color: 'error' })
        return null
      }
      const check = result.data.solutionCheck
      toast.add(CHECK_TOASTS[check === null ? 'unchecked' : check.passed ? 'passed' : 'failed'])
      return result.data.exercise
    } finally {
      generating.value = false
    }
  }

  /** Formulaire rempli par l'IA, rien d'enregistre ; null et message d'erreur en cas d'echec. */
  async function propose(title: string): Promise<ExerciseInput | null> {
    generating.value = true
    try {
      const result = await store.proposeExercise(chapterId, title.trim())
      if (!result.ok) {
        toast.add({ title: result.message, color: 'error' })
        return null
      }
      const check = result.data.solutionCheck
      toast.add(PROPOSAL_TOASTS[check === null ? 'unchecked' : check.passed ? 'passed' : 'failed'])
      return proposalToExerciseInput(result.data, title)
    } finally {
      generating.value = false
    }
  }

  /**
   * Exercice existant : seuls l'enonce et la solution sont repris, ecrits pour sa fonction ;
   * le reste ne bouge pas.
   */
  async function proposeStatement(
    title: string,
    functionName: string,
  ): Promise<Pick<ExerciseInput, 'statement' | 'solutionCode'> | null> {
    generating.value = true
    try {
      const result = await store.proposeExercise(chapterId, title.trim(), functionName)
      if (!result.ok) {
        toast.add({ title: result.message, color: 'error' })
        return null
      }
      toast.add({
        title:
          'Énoncé et solution rédigés par l’IA : relisez, enregistrez, puis vérifiez la solution.',
        color: 'success',
      })
      const { instructions, solutionCode } = result.data.exercise
      return { statement: instructions, solutionCode }
    } finally {
      generating.value = false
    }
  }

  return { generate, propose, proposeStatement, generating }
}
