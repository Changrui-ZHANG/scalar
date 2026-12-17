import { describe, expect, it, vi } from 'vitest'

import { AiUnavailableError } from '../../../../../backend/src/services/ai-unavailable.error.ts'
import type { ExerciseBrief } from '../../../../../backend/src/services/exercise-generator.ts'
import { OpenRouterExerciseGenerator } from '../../../../../backend/src/services/openrouter-exercise-generator.ts'

const BRIEF: ExerciseBrief = {
  topic: 'Somme des nombres pairs',
  level: 'beginner',
  language: 'javascript',
  chapterTitle: 'Les boucles',
  chapterSummary: 'for, while',
  takenSlugs: [],
}

const OUTPUT = {
  slug: 'somme-pairs',
  title: 'Somme des pairs',
  instructions: 'Écris `sommePairs(nombres)`.',
  functionName: 'sommePairs',
  starterCode: 'function sommePairs(nombres) {}',
  solutionCode:
    'function sommePairs(n) { return n.filter((x) => x % 2 === 0).reduce((a, b) => a + b, 0) }',
  hints: ['Pense au reste de la division.'],
  testCases: [
    { argumentsJson: '[[1, 2, 4]]', expectedResultJson: '6', isHidden: false, description: null },
  ],
}

// Réponse au format de l'API d'OpenAI, avec `content` pour texte du modèle.
const completion = (content: string | null) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })

const generatorReturning = (response: Response | Error) => {
  const fetchFn = vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return {
    fetchFn,
    generator: new OpenRouterExerciseGenerator('sk-or-test', 'openrouter/free', fetchFn),
  }
}

describe('OpenRouterExerciseGenerator', () => {
  it('envoie le modèle choisi et le schéma JSON, puis relit l’exercice', async () => {
    const { fetchFn, generator } = generatorReturning(completion(JSON.stringify(OUTPUT)))

    const exercise = await generator.generate(BRIEF)

    expect(exercise).toMatchObject({
      slug: 'somme-pairs',
      testCases: [{ arguments: [[1, 2, 4]], expectedResult: 6, isHidden: false }],
    })
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
    const body = JSON.parse(String(init!.body))
    expect(body.model).toBe('openrouter/free')
    expect(body.response_format.type).toBe('json_schema')
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer sk-or-test')
  })

  it('accepte un JSON entouré de ```json, fréquent chez les modèles sans sortie structurée', async () => {
    const fenced = '```json\n' + JSON.stringify(OUTPUT) + '\n```'
    const { generator } = generatorReturning(completion(fenced))

    expect(await generator.generate(BRIEF)).toMatchObject({ slug: 'somme-pairs' })
  })

  it('renvoie null pour une réponse qui n’est pas un exercice', async () => {
    for (const content of ['Voici un exercice !', JSON.stringify({ slug: 'x' }), null]) {
      const { generator } = generatorReturning(completion(content))
      expect(await generator.generate(BRIEF)).toBeNull()
    }
  })

  it('signale l’IA indisponible : statut d’erreur, échec du fournisseur, réseau coupé', async () => {
    const failures = [
      new Response('{}', { status: 429 }),
      new Response(JSON.stringify({ error: { message: 'Provider returned error' } }), {
        status: 200,
      }),
      new TypeError('fetch failed'),
    ]
    for (const failure of failures) {
      const { generator } = generatorReturning(failure)
      await expect(generator.generate(BRIEF)).rejects.toBeInstanceOf(AiUnavailableError)
    }
  })
})
