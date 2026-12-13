import Anthropic from '@anthropic-ai/sdk'

import type { Settings } from '../entity/settings.entity.ts'
import { ClaudeExerciseGenerator } from './claude-exercise-generator.ts'
import type { ExerciseGenerator } from './exercise-generator.ts'
import { FakeExerciseGenerator } from './fake-exercise-generator.ts'
import { OpenRouterExerciseGenerator } from './openrouter-exercise-generator.ts'

/** Clés lues dans l'environnement : jamais en base, jamais modifiables depuis le backoffice. */
export interface AiKeys {
  readonly openrouter?: string | undefined
  readonly anthropic?: string | undefined
}

/**
 * Le générateur du fournisseur choisi dans les Paramètres, s'il a sa clé.
 * Sans clé : le faux hors production, null en production (la génération répond alors 503),
 * car le faux y créerait des exercices d'exemple en silence.
 */
export function createExerciseGenerator(
  settings: Pick<Settings, 'aiProvider' | 'aiModel'>,
  keys: AiKeys,
  nodeEnv: string,
): ExerciseGenerator | null {
  if (settings.aiProvider === 'openrouter' && keys.openrouter) {
    return new OpenRouterExerciseGenerator(keys.openrouter, settings.aiModel)
  }
  if (settings.aiProvider === 'anthropic' && keys.anthropic) {
    return new ClaudeExerciseGenerator(new Anthropic({ apiKey: keys.anthropic }), settings.aiModel)
  }
  if (nodeEnv === 'production') {
    return null
  }
  return new FakeExerciseGenerator()
}
