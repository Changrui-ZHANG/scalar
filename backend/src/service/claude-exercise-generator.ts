import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'

import { AiUnavailableError } from './ai-unavailable.error.ts'
import type { ExerciseBrief, ExerciseGenerator, GeneratedExercise } from './exercise-generator.ts'
import { exerciseOutput, SYSTEM_PROMPT, toExercise, userPrompt } from './exercise-prompt.ts'

export class ClaudeExerciseGenerator implements ExerciseGenerator {
  private readonly client: Anthropic
  private readonly model: string

  constructor(client: Anthropic, model: string) {
    this.client = client
    this.model = model
  }

  async generate(brief: ExerciseBrief): Promise<GeneratedExercise | null> {
    let response
    try {
      response = await this.client.beta.messages.parse({
        model: this.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        // Sur un refus du modele principal, l'API rejoue la demande sur un modele de repli.
        fallbacks: 'default',
        output_config: { effort: 'high', format: zodOutputFormat(exerciseOutput) },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt(brief) }],
      })
    } catch (error: unknown) {
      if (error instanceof Anthropic.APIError) {
        throw new AiUnavailableError(error)
      }
      throw error
    }
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      return null
    }
    return toExercise(response.parsed_output)
  }
}
