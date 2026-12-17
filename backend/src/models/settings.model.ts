import type { Settings as SettingsRow } from '@prisma/client'

export const AI_PROVIDERS = ['openrouter', 'anthropic'] as const

export type AiProvider = (typeof AI_PROVIDERS)[number]

/** Réglages modifiables depuis l'onglet Paramètres du backoffice. Jamais de secret ici. */
export type Settings = Readonly<
  Omit<SettingsRow, 'id' | 'updatedAt' | 'aiProvider'> & { aiProvider: AiProvider }
>

/**
 * Modèle par défaut de chaque fournisseur. Pour OpenRouter, un modèle gratuit à sortie JSON
 * imposée, essayé le 2026-12-13 (3 exercices valides sur 3, ~10 s) ; le routeur
 * « openrouter/free » tombe parfois sur un trop petit modèle, aux cas de test illisibles.
 */
export const DEFAULT_AI_MODELS: Readonly<Record<AiProvider, string>> = {
  openrouter: 'meta/muse-ember-1.1:free',
  anthropic: 'claude-opus-5-5',
}
