import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import TrackPremiumLock from '../../../../../frontend/app/components/track/TrackPremiumLock.vue'
import { useAuthStore } from '../../../../../frontend/app/stores/auth'
import type { Episode } from '../../../../../frontend/app/types/episode'

const episode = {
  kind: 'lesson',
  key: 'prototypes/prototypes',
  trackSlug: 'javascript',
  chapter: { slug: 'prototypes', title: 'Prototypes', number: 10, level: 'advanced' },
  slug: 'prototypes',
  title: 'Prototypes',
  excerpt: '',
  indexInChapter: 1,
  chapterEpisodeCount: 1,
  path: '/parcours/javascript/prototypes/lecon/prototypes',
} as Episode

function setAccount(signedIn: boolean) {
  const auth = useAuthStore()
  auth.account = signedIn
    ? { id: 'a1', email: 'ada@example.com', role: 'learner', twoFactorEnabled: false }
    : null
  auth.loaded = true
}

describe('TrackPremiumLock', () => {
  afterEach(() => {
    useAuthStore().account = null
  })

  it('nomme le chapitre et son niveau, et propose l’offre Premium', async () => {
    setAccount(false)
    const lock = await mountSuspended(TrackPremiumLock, { props: { episode } })

    expect(lock.text()).toContain('« Prototypes » est un chapitre de niveau avancé')
    expect(lock.find('a[href="/premium"]').exists()).toBe(true)
  })

  it('propose de se connecter à un visiteur, et le retour au parcours à un compte gratuit', async () => {
    setAccount(false)
    const visitor = await mountSuspended(TrackPremiumLock, { props: { episode } })
    expect(visitor.find('a[href^="/connexion?redirect="]').exists()).toBe(true)

    setAccount(true)
    const member = await mountSuspended(TrackPremiumLock, { props: { episode } })
    expect(member.find('a[href^="/connexion"]').exists()).toBe(false)
    expect(member.find('a[href="/parcours/javascript"]').exists()).toBe(true)
  })
})
