import type { JsonValue } from '@scalar/shared/api'
import { z } from 'zod'

import type { ExerciseBrief, GeneratedExercise } from './exercise-generator.ts'

// Consignes et forme de réponse communes aux deux fournisseurs (Claude, OpenRouter).

// Les cas en texte JSON : une sortie structuree ne sait pas decrire « n'importe quelle valeur JSON ».
export const exerciseOutput = z.object({
  slug: z.string(),
  title: z.string(),
  instructions: z.string(),
  functionName: z.string(),
  starterCode: z.string(),
  solutionCode: z.string(),
  hints: z.array(z.string()),
  testCases: z.array(
    z.object({
      argumentsJson: z.string(),
      expectedResultJson: z.string(),
      isHidden: z.boolean(),
      description: z.string().nullable(),
    }),
  ),
})

export const SYSTEM_PROMPT = `Tu rédiges des exercices de programmation pour Scalar, une plateforme francophone \
d'apprentissage du code. Un exercice demande d'écrire UNE fonction pure, sans entrée/sortie \
(ni console, ni réseau, ni fichier), que des cas de test appellent avec des arguments et dont ils \
comparent le résultat (égalité profonde).

Règles :
- instructions : consigne en Markdown, en français, au tutoiement, qui nomme la fonction, ses \
paramètres et ce qu'elle renvoie, avec un exemple. Ne donne jamais la solution.
- starterCode : la signature de la fonction avec un corps vide (un commentaire au plus).
- solutionCode : une solution correcte et lisible, qui passe TOUS les cas de test.
- testCases : de 3 à 8 cas, dont au moins un cas limite (vide, zéro, négatif…). argumentsJson est \
un tableau JSON des arguments, dans l'ordre ; expectedResultJson est la valeur JSON attendue. \
Marque isHidden à true pour un ou deux cas, pour que l'apprenant ne puisse pas recopier les réponses.
- hints : de 1 à 3 indices, du plus vague au plus précis, sans donner le code.
- slug : en minuscules, mots séparés par des tirets, sans accent, absent de la liste des slugs pris.
- functionName : un identifiant en camelCase.
Adapte la difficulté au niveau demandé et reste dans le thème du chapitre.`

export function userPrompt(brief: ExerciseBrief): string {
  return [
    `Sujet demandé : ${brief.topic}`,
    `Niveau : ${brief.level}`,
    `Langage : ${brief.language}`,
    `Chapitre : ${brief.chapterTitle} (${brief.chapterSummary})`,
    `Slugs déjà pris dans le chapitre : ${brief.takenSlugs.join(', ') || 'aucun'}`,
    ...(brief.functionName
      ? [
          `Nom de fonction imposé : ${brief.functionName} (functionName, consigne et code l'utilisent)`,
        ]
      : []),
  ].join('\n')
}

function parseJson(text: string): { ok: true; value: JsonValue } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as JsonValue }
  } catch {
    return { ok: false }
  }
}

export type ExerciseOutput = z.infer<typeof exerciseOutput>

/** Null si un cas de test n'est pas du JSON lisible. */
export function toExercise({ testCases, ...rest }: ExerciseOutput): GeneratedExercise | null {
  const cases = []
  for (const t of testCases) {
    const args = parseJson(t.argumentsJson)
    const expected = parseJson(t.expectedResultJson)
    if (!args.ok || !expected.ok || !Array.isArray(args.value)) {
      return null
    }
    cases.push({
      arguments: args.value,
      expectedResult: expected.value,
      isHidden: t.isHidden,
      description: t.description,
    })
  }
  return { ...rest, testCases: cases }
}
