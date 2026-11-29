import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicExercise } from '@scalar/shared/api'
import ExerciseSolution from '../../../../../frontend/app/components/exercise/ExerciseSolution.vue'
import * as tracks from '../../../../../frontend/app/services/tracks'
import { useAuthStore } from '../../../../../frontend/app/stores/auth'

const exercise = {
  slug: 'echanger-valeurs',
  track: { slug: 'javascript', programmingLanguage: 'javascript' },
  chapter: { slug: 'variables' },
} as unknown as PublicExercise

function setAccount(signedIn: boolean) {
  const auth = useAuthStore()
  auth.account = signedIn ? { id: 'a1', email: 'ada@example.com', role: 'learner' } : null
  auth.loaded = true
}

describe('ExerciseSolution', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useAuthStore().account = null
  })

  it('propose l’offre Premium d’emblée sans compte, sans appeler le serveur', async () => {
    setAccount(false)
    const fetch = vi.spyOn(tracks, 'fetchSolution')
    const card = await mountSuspended(ExerciseSolution, { props: { exercise } })

    expect(card.find('a[href="/premium"]').exists()).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('affiche la correction d’un abonné, puis la masque', async () => {
    setAccount(true)
    vi.spyOn(tracks, 'fetchSolution').mockResolvedValueOnce('function swap(a, b) {}')
    const card = await mountSuspended(ExerciseSolution, { props: { exercise } })

    await card.find('button').trigger('click')
    await flushPromises()
    expect(card.text()).toContain('function swap(a, b) {}')

    await card.find('button').trigger('click')
    expect(card.text()).not.toContain('function swap')
  })

  it('remplace « Afficher » par l’offre quand le serveur refuse (403)', async () => {
    setAccount(true)
    vi.spyOn(tracks, 'fetchSolution').mockRejectedValueOnce({ statusCode: 403 })
    const card = await mountSuspended(ExerciseSolution, { props: { exercise } })

    await card.find('button').trigger('click')
    await flushPromises()
    expect(card.find('a[href="/premium"]').exists()).toBe(true)
  })
})
