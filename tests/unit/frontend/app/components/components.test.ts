import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import UiButton from '../../../../../frontend/app/components/ui/UiButton.vue'
import UiTag from '../../../../../frontend/app/components/ui/UiTag.vue'
import UiProgressBar from '../../../../../frontend/app/components/ui/UiProgressBar.vue'

describe('Composants UI fondamentaux', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('UiButton rend un bouton avec variant et état désactivé', async () => {
    const wrapper = await mountSuspended(UiButton, {
      props: {
        variant: 'primary',
        loading: false,
      },
      slots: {
        default: () => 'Cliquez-moi',
      },
    })
    expect(wrapper.text()).toContain('Cliquez-moi')
    expect(wrapper.classes()).toContain('bg-primary')

    const loadingWrapper = await mountSuspended(UiButton, {
      props: {
        loading: true,
        loadingLabel: 'Vérification…',
      },
      slots: {
        default: () => 'Valider',
      },
    })
    expect(loadingWrapper.text()).toContain('Vérification…')
    expect(loadingWrapper.attributes('disabled')).toBeDefined()
  })

  it('UiTag applique les styles selon la nuance sémantique', async () => {
    const primaryTag = await mountSuspended(UiTag, {
      props: { tone: 'primary' },
      slots: { default: () => 'Leçon' },
    })
    expect(primaryTag.classes()).toContain('text-primary')
    expect(primaryTag.text()).toContain('Leçon')

    const exerciseTag = await mountSuspended(UiTag, {
      props: { tone: 'exercise' },
      slots: { default: () => 'Exercice' },
    })
    expect(exerciseTag.classes()).toContain('text-exercise')

    const successTag = await mountSuspended(UiTag, {
      props: { tone: 'success' },
      slots: { default: () => 'Terminé' },
    })
    expect(successTag.classes()).toContain('text-success')
  })

  it('UiProgressBar reflète fidèlement la valeur entre 0 et 100', async () => {
    const bar = await mountSuspended(UiProgressBar, {
      props: {
        value: 75,
        label: 'Progression JavaScript',
      },
    })
    expect(bar.attributes('aria-valuenow')).toBe('75')
    expect(bar.attributes('aria-label')).toBe('Progression JavaScript')
  })
})
