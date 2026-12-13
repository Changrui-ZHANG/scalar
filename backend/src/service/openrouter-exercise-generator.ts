import { z } from 'zod'

import { AiUnavailableError } from './ai-unavailable.error.ts'
import type { ExerciseBrief, ExerciseGenerator, GeneratedExercise } from './exercise-generator.ts'
import { exerciseOutput, SYSTEM_PROMPT, toExercise, userPrompt } from './exercise-prompt.ts'

export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1'

// Les modèles gratuits sont parfois lents : au-delà, l'admin relance plutôt que d'attendre.
const TIMEOUT_MS = 120_000

/** Ce qui nous sert de la réponse d'OpenRouter (format de l'API d'OpenAI). */
const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable() }),
      }),
    )
    .min(1),
})

// Un modèle sans sortie structurée entoure parfois son JSON de ```json … ```.
function withoutCodeFence(text: string): string {
  const trimmed = text.trim()
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed)
  return match ? match[1]! : trimmed
}

function parseOutput(content: string): GeneratedExercise | null {
  let json: unknown
  try {
    json = JSON.parse(withoutCodeFence(content))
  } catch {
    return null
  }
  const parsed = exerciseOutput.safeParse(json)
  if (!parsed.success) {
    return null
  }
  return toExercise(parsed.data)
}

/** Passe par OpenRouter, qui donne accès à de nombreux modèles, dont des gratuits. */
export class OpenRouterExerciseGenerator implements ExerciseGenerator {
  private readonly apiKey: string
  private readonly model: string
  private readonly fetchFn: typeof fetch

  constructor(apiKey: string, model: string, fetchFn: typeof fetch = fetch) {
    this.apiKey = apiKey
    this.model = model
    this.fetchFn = fetchFn
  }

  async generate(brief: ExerciseBrief): Promise<GeneratedExercise | null> {
    let response: Response
    try {
      response = await this.fetchFn(`${OPENROUTER_API_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          // Nom affiché dans le tableau de bord d'OpenRouter.
          'X-Title': 'Scalar',
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt(brief) },
          ],
          // Le modèle doit répondre par un objet JSON de cette forme.
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'exercise', strict: true, schema: z.toJSONSchema(exerciseOutput) },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (error: unknown) {
      // Réseau coupé ou délai dépassé.
      throw new AiUnavailableError(error)
    }

    // 401 (clé refusée), 402 (crédits), 429 (quota des modèles gratuits), 5xx : l'IA est indisponible.
    if (!response.ok) {
      throw new AiUnavailableError(`OpenRouter a répondu ${response.status}`)
    }

    const body: unknown = await response.json().catch(() => null)
    // Le fournisseur du modèle peut échouer après coup : OpenRouter répond alors 200 avec « error ».
    if (body !== null && typeof body === 'object' && 'error' in body) {
      throw new AiUnavailableError('Le fournisseur du modèle a échoué')
    }
    const completion = completionSchema.safeParse(body)
    if (!completion.success) {
      return null
    }
    const content = completion.data.choices[0]!.message.content
    if (!content) {
      return null
    }
    return parseOutput(content)
  }
}
