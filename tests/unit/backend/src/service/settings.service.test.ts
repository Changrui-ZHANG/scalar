import { describe, expect, it, vi } from 'vitest'

import type { Settings } from '../../../../../backend/src/entity/settings.entity.ts'
import { InMemorySettingsRepository } from '../../../../../backend/src/repository/settings.repository.ts'
import type { SettingsRepository } from '../../../../../backend/src/repository/settings.repository.ts'
import { AiUnavailableError } from '../../../../../backend/src/service/ai-unavailable.error.ts'
import { SettingsService } from '../../../../../backend/src/service/settings.service.ts'

const DEFAULTS: Settings = {
  aiProvider: 'openrouter',
  aiModel: 'openrouter/free',
  executionRateLimit: 30,
  learnerCreationRateLimit: 10,
  authAttemptsLimit: 10,
  authIpAttemptsLimit: 30,
  authAccountAttemptsLimit: 20,
}
const STATUS = { openrouter: true, anthropic: false, stripe: false, glitchtip: true }

const serviceWith = (
  repository: SettingsRepository = new InMemorySettingsRepository(),
  fetchFn?: typeof fetch,
) => new SettingsService(repository, DEFAULTS, STATUS, fetchFn)

describe('SettingsService', () => {
  it('applique les valeurs par défaut tant que rien n’est enregistré, puis les valeurs enregistrées', async () => {
    const service = serviceWith()
    expect(await service.current()).toEqual(DEFAULTS)

    const result = await service.update({
      ...DEFAULTS,
      aiProvider: 'anthropic',
      aiModel: ' claude-opus-5-5 ',
    })

    expect(result).toEqual({
      ok: true,
      settings: { ...DEFAULTS, aiProvider: 'anthropic', aiModel: 'claude-opus-5-5' },
    })
    expect((await service.current()).aiProvider).toBe('anthropic')
  })

  it('refuse un fournisseur inconnu, une limite nulle ou un champ en trop', async () => {
    const service = serviceWith()
    for (const body of [
      { ...DEFAULTS, aiProvider: 'openai' },
      { ...DEFAULTS, authAttemptsLimit: 0 },
      { ...DEFAULTS, apiKey: 'sk-secret' },
    ]) {
      expect((await service.update(body)).ok, JSON.stringify(body)).toBe(false)
    }
    expect(await service.current()).toEqual(DEFAULTS)
  })

  it('garde les valeurs par défaut si la base est injoignable : le site continue de répondre', async () => {
    const broken: SettingsRepository = {
      find: async () => {
        throw new Error('base injoignable')
      },
      save: async (s) => s,
    }
    expect(await serviceWith(broken).current()).toEqual(DEFAULTS)
  })

  it('liste les modèles gratuits qui savent répondre en JSON, ceux à schéma imposé d’abord', async () => {
    const model = (id: string, prompt: string, parameters: string[], outputs = ['text']) => ({
      id,
      name: id,
      context_length: 1000,
      pricing: { prompt, completion: prompt },
      architecture: { output_modalities: outputs },
      supported_parameters: parameters,
    })
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              model('b/json:free', '0', ['response_format']),
              model('a/schema:free', '0', ['response_format', 'structured_outputs']),
              model('c/payant', '0.000001', ['response_format', 'structured_outputs']),
              model('d/sans-json:free', '0', ['tools']),
              model('e/musique', '0', ['response_format'], ['audio']),
            ],
          }),
        ),
    )

    const models = await serviceWith(undefined, fetchFn).freeModels()

    expect(models.map((m) => m.id)).toEqual(['a/schema:free', 'b/json:free'])
    expect(models[0]).toEqual({
      id: 'a/schema:free',
      name: 'a/schema:free',
      contextLength: 1000,
      structuredOutputs: true,
    })
  })

  it('signale OpenRouter indisponible si sa liste ne répond pas', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('', { status: 503 }))
    await expect(serviceWith(undefined, fetchFn).freeModels()).rejects.toBeInstanceOf(
      AiUnavailableError,
    )
  })
})
