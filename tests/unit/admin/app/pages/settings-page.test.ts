import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SettingsPage from '../../../../../admin/app/pages/parametres.vue'
import { settingsInputSchema } from '../../../../../admin/app/utils/schemas'

const apiMock = vi.hoisted(() => vi.fn())

mockNuxtImport('useApi', () => () => apiMock)

const SETTINGS = {
  aiProvider: 'openrouter',
  aiModel: 'meta/muse-ember-1.1:free',
  executionRateLimit: 30,
  learnerCreationRateLimit: 10,
  authAttemptsLimit: 10,
  authIpAttemptsLimit: 30,
  authAccountAttemptsLimit: 20,
}

const VIEW = {
  settings: SETTINGS,
  defaults: SETTINGS,
  services: { openrouter: true, anthropic: false, stripe: true, glitchtip: false },
}

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockImplementation(async (path: string) => {
    if (path === '/admin/settings') return { ok: true, data: VIEW }
    if (path === '/admin/settings/free-models') {
      return {
        ok: true,
        data: [
          {
            id: 'meta/muse-ember-1.1:free',
            name: 'Muse Ember',
            contextLength: 1,
            structuredOutputs: true,
          },
        ],
      }
    }
    return { ok: false, status: 404, message: 'Introuvable.' }
  })
})

describe('page Paramètres', () => {
  it('lit les paramètres et la liste des modèles gratuits', async () => {
    const wrapper = await mountSuspended(SettingsPage, { route: '/parametres' })
    await flushPromises()

    expect(apiMock).toHaveBeenCalledWith('/admin/settings')
    expect(apiMock).toHaveBeenCalledWith('/admin/settings/free-models')
    expect(wrapper.text()).toContain('Génération d’exercices par IA')
    expect(wrapper.text()).toContain('Exécutions de code par minute')
  })

  it('dit quels services sont configurés, sans jamais montrer de clé', async () => {
    const wrapper = await mountSuspended(SettingsPage, { route: '/parametres' })
    const rows = wrapper.findAll('li').map((row) => row.text())

    expect(rows.find((r) => r.includes('Stripe'))).toContain('Configuré')
    expect(rows.find((r) => r.includes('GlitchTip'))).toContain('Absent')
    expect(rows.find((r) => r.includes('GlitchTip'))).toContain('GLITCHTIP_DSN')
  })

  it('ne signale aucune modification à l’ouverture', async () => {
    const wrapper = await mountSuspended(SettingsPage, { route: '/parametres' })

    expect(wrapper.text()).not.toContain('Modifications non enregistrées')
  })
})

describe('settingsInputSchema', () => {
  it('accepte des paramètres valides', () => {
    expect(settingsInputSchema.safeParse(SETTINGS).success).toBe(true)
  })

  it('refuse un modèle vide, une limite nulle ou décimale, un fournisseur inconnu', () => {
    for (const input of [
      { ...SETTINGS, aiModel: '  ' },
      { ...SETTINGS, executionRateLimit: 0 },
      { ...SETTINGS, authAttemptsLimit: 2.5 },
      { ...SETTINGS, aiProvider: 'openai' },
    ]) {
      expect(settingsInputSchema.safeParse(input).success, JSON.stringify(input)).toBe(false)
    }
  })
})
