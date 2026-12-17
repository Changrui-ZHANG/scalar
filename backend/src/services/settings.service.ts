import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'

import type { AiProvider, Settings } from '../models/index.ts'
import { AI_PROVIDERS } from '../models/index.ts'
import { logger } from '../logger.ts'
import { AiUnavailableError } from './ai-unavailable.error.ts'
import { OPENROUTER_API_URL } from './openrouter-exercise-generator.ts'

/** Services configurés dans l'environnement : on dit seulement s'ils le sont, jamais leurs clés. */
export interface ServicesStatus {
  readonly openrouter: boolean
  readonly anthropic: boolean
  readonly stripe: boolean
  readonly glitchtip: boolean
}

export interface FreeModel {
  readonly id: string
  readonly name: string
  readonly contextLength: number
  /** Le modèle respecte un schéma JSON imposé : ses exercices sont plus souvent valides. */
  readonly structuredOutputs: boolean
}

// La table n'a qu'une ligne (contrôle CHECK en base).
const SETTINGS_ID = 1

const limit = z.coerce
  .number('Nombre attendu.')
  .int('Nombre entier attendu.')
  .min(1, 'Au moins 1.')
  .max(10_000, '10 000 au plus.')

const settingsSchema = z.strictObject({
  aiProvider: z.enum(AI_PROVIDERS, 'Fournisseur inconnu : openrouter ou anthropic.'),
  aiModel: z.string().trim().min(1, 'Modèle obligatoire.').max(200, '200 caractères au plus.'),
  executionRateLimit: limit,
  learnerCreationRateLimit: limit,
  authAttemptsLimit: limit,
  authIpAttemptsLimit: limit,
  authAccountAttemptsLimit: limit,
})

export type SettingsUpdate =
  | { readonly ok: true; readonly settings: Settings }
  | { readonly ok: false; readonly message: string }

// Ce qui nous sert de la liste des modèles d'OpenRouter.
const modelsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      context_length: z.number().nullable().optional(),
      pricing: z.object({ prompt: z.string(), completion: z.string() }),
      architecture: z.object({ output_modalities: z.array(z.string()).optional() }).optional(),
      supported_parameters: z.array(z.string()).nullable().optional(),
    }),
  ),
})

export class SettingsService {
  private readonly prisma: PrismaClient
  private readonly defaults: Settings
  private readonly servicesStatus: ServicesStatus
  private readonly fetchFn: typeof fetch

  constructor(
    prisma: PrismaClient,
    defaults: Settings,
    servicesStatus: ServicesStatus,
    fetchFn: typeof fetch = fetch,
  ) {
    this.prisma = prisma
    this.defaults = defaults
    this.servicesStatus = servicesStatus
    this.fetchFn = fetchFn
  }

  /** Valeurs de l'environnement, appliquées tant qu'aucun admin n'a enregistré. */
  defaultSettings(): Settings {
    return this.defaults
  }

  /**
   * Relu en base à chaque appel : les deux copies du backend voient aussitôt un changement.
   * Base injoignable : les valeurs par défaut, pour que le site continue de répondre.
   */
  async current(): Promise<Settings> {
    try {
      const saved = await this.prisma.settings.findUnique({ where: { id: SETTINGS_ID } })
      if (!saved) {
        return this.defaults
      }
      const { id: _id, updatedAt: _updatedAt, ...settings } = saved
      // Le contrôle CHECK de la base garantit l'un des deux fournisseurs.
      return { ...settings, aiProvider: saved.aiProvider as AiProvider }
    } catch (error: unknown) {
      logger.error({ err: error }, 'Lecture des paramètres impossible : valeurs par défaut')
      return this.defaults
    }
  }

  async update(body: unknown): Promise<SettingsUpdate> {
    const parsed = settingsSchema.safeParse(body ?? {})
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const field = issue?.path.join('.') ?? ''
      return { ok: false, message: `${field} : ${issue?.message ?? 'valeur invalide.'}` }
    }
    await this.prisma.settings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...parsed.data },
      update: parsed.data,
    })
    return { ok: true, settings: parsed.data }
  }

  status(): ServicesStatus {
    return this.servicesStatus
  }

  /** Modèles gratuits d'OpenRouter qui savent répondre en JSON, ceux à schéma imposé d'abord. */
  async freeModels(): Promise<readonly FreeModel[]> {
    let body: unknown
    try {
      // Liste publique : pas besoin de la clé.
      const response = await this.fetchFn(`${OPENROUTER_API_URL}/models`, {
        signal: AbortSignal.timeout(15_000),
      })
      if (!response.ok) {
        throw new Error(`OpenRouter a répondu ${response.status}`)
      }
      body = await response.json()
    } catch (error: unknown) {
      throw new AiUnavailableError(error)
    }
    const parsed = modelsSchema.safeParse(body)
    if (!parsed.success) {
      throw new AiUnavailableError('Liste des modèles OpenRouter illisible')
    }

    const models: FreeModel[] = []
    for (const model of parsed.data.data) {
      const isFree = model.pricing.prompt === '0' && model.pricing.completion === '0'
      const outputs = model.architecture?.output_modalities ?? ['text']
      const parameters = model.supported_parameters ?? []
      // Un modèle qui ne sait pas répondre en JSON ne peut pas rendre un exercice.
      if (isFree && outputs.includes('text') && parameters.includes('response_format')) {
        models.push({
          id: model.id,
          name: model.name,
          contextLength: model.context_length ?? 0,
          structuredOutputs: parameters.includes('structured_outputs'),
        })
      }
    }
    models.sort((a, b) => {
      if (a.structuredOutputs !== b.structuredOutputs) {
        return a.structuredOutputs ? -1 : 1
      }
      return a.name.localeCompare(b.name)
    })
    return models
  }
}
