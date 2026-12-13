/**
 * Validation des formulaires du backoffice. Les cas de test sont saisis en
 * texte JSON : le schema verifie qu'ils se lisent, `toExerciseData` les relit.
 */
import { z } from 'zod'

import type { Exercise, ExerciseProposal, Lesson } from './content'

const slug = z
  .string()
  .trim()
  .max(64, '64 caractères au plus.')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Minuscules, chiffres et tirets uniquement : « boucles-for ».',
  )
const status = z.enum(['draft', 'published', 'archived'])
const required = (label: string, max: number) =>
  z.string().trim().min(1, `${label} obligatoire.`).max(max, `${max} caractères au plus.`)

// Sans trim : l'API compare le code au caractere pres. Le retoucher ici annulerait
// la verification et ferait refuser (409) l'edition d'un exercice publie.
const code = (label: string) =>
  z
    .string()
    .max(5000, '5000 caractères au plus.')
    .refine((text) => text.trim() !== '', `${label} obligatoire.`)

const toHints = (text: string): string[] =>
  text
    .split('\n')
    .map((h) => h.trim())
    .filter(Boolean)

function parsesAs(text: string, check: (value: unknown) => boolean): boolean {
  try {
    return check(JSON.parse(text))
  } catch {
    return false
  }
}

export const loginInputSchema = z.object({
  email: z.string().trim().min(1, 'Identifiant obligatoire.'),
  password: z.string().min(1, 'Mot de passe obligatoire.'),
})

export const trackInputSchema = z.object({
  name: required('Nom', 60),
  slug,
  summary: required('Résumé', 300),
  programmingLanguage: z.enum(['javascript', 'typescript']).nullable(),
  status,
})

export const chapterInputSchema = z.object({
  title: required('Titre', 100),
  slug,
  level: z.enum(['beginner', 'intermediate', 'advanced', 'ecosystem']),
  summary: required('Résumé', 500),
  status,
})

export const lessonInputSchema = z.object({
  title: required('Titre', 120),
  slug,
  summary: required('Résumé', 300),
  // Sans trim, comme le code : l'indentation d'un bloc en tete ou en fin de cours compte.
  body: z
    .string()
    .max(20_000, '20000 caractères au plus.')
    .refine((text) => text.trim() !== '', 'Cours obligatoire.'),
  status,
})

export const testCaseInputSchema = z.object({
  args: z
    .string()
    .refine((t) => parsesAs(t, Array.isArray), 'Un tableau JSON des arguments : [2, 3].'),
  expected: z
    .string()
    .refine((t) => parsesAs(t, () => true), 'Une valeur JSON : 5, "texte", [1, 2], null.'),
  label: z.string().trim().max(80, '80 caractères au plus.'),
  isHidden: z.boolean(),
})

export const exerciseInputSchema = z.object({
  title: required('Titre', 120),
  slug,
  statement: required('Énoncé', 5000),
  functionName: z
    .string()
    .trim()
    .max(60, '60 caractères au plus.')
    .regex(/^[A-Za-z_$][\w$]*$/, 'Un nom de fonction JavaScript : calculerAire.'),
  starterCode: code('Code de départ'),
  solutionCode: code('Solution'),
  /** Un indice par ligne. */
  hints: z
    .string()
    .refine((text) => toHints(text).length <= 3, '3 indices au plus.')
    .refine((text) => toHints(text).every((h) => h.length <= 500), '500 caractères par indice.'),
  testCases: z
    .array(testCaseInputSchema)
    .min(1, 'Au moins un cas de test.')
    .max(20, '20 cas de test au plus.'),
  status,
  /** Formulaire rempli par l'IA : l'exercice cree garde la marque. */
  generatedByAi: z.boolean().optional(),
})

const limit = z
  .number('Un nombre.')
  .int('Un nombre entier.')
  .min(1, 'Au moins 1.')
  .max(10_000, '10 000 au plus.')

export const settingsInputSchema = z.object({
  aiProvider: z.enum(['openrouter', 'anthropic']),
  aiModel: z.string().trim().min(1, 'Modèle obligatoire.').max(200, '200 caractères au plus.'),
  executionRateLimit: limit,
  learnerCreationRateLimit: limit,
  authAttemptsLimit: limit,
  authIpAttemptsLimit: limit,
  authAccountAttemptsLimit: limit,
})

// Mêmes règles qu'une inscription sur le site (8 à 128 caractères).
export const userInputSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Adresse email invalide.').max(254, '254 caractères au plus.')),
  password: z.string().min(8, '8 caractères au moins.').max(128, '128 caractères au plus.'),
})

export type LoginInput = z.infer<typeof loginInputSchema>
export type TrackInput = z.infer<typeof trackInputSchema>
export type ChapterInput = z.infer<typeof chapterInputSchema>
export type LessonInput = z.infer<typeof lessonInputSchema>
export type TestCaseInput = z.infer<typeof testCaseInputSchema>
export type ExerciseInput = z.infer<typeof exerciseInputSchema>
export type SettingsInput = z.infer<typeof settingsInputSchema>
export type UserInput = z.infer<typeof userInputSchema>

export const toLessonInput = (lesson: Lesson): LessonInput => ({
  title: lesson.title,
  slug: lesson.slug,
  summary: lesson.summary,
  body: lesson.body,
  status: lesson.status,
})

/** Formulaire -> corps de l'API : indices decoupes, cas de test relus en JSON. */
export const toExerciseData = ({ statement, ...input }: ExerciseInput) => ({
  ...input,
  instructions: statement,
  hints: toHints(input.hints),
  testCases: input.testCases.map((t) => ({
    arguments: JSON.parse(t.args) as unknown[],
    expectedResult: JSON.parse(t.expected) as unknown,
    description: t.label === '' ? null : t.label,
    isHidden: t.isHidden,
  })),
})

/** Proposition de l'IA -> formulaire de creation : le titre tape par l'admin reste. */
export const proposalToExerciseInput = (
  { exercise }: ExerciseProposal,
  title: string,
): ExerciseInput => ({
  ...toExerciseInput({ ...exercise, title, status: 'draft' }),
  generatedByAi: true,
})

/** Exercice de l'API -> formulaire d'edition : l'inverse de `toExerciseData`. */
export const toExerciseInput = (
  exercise: ExerciseProposal['exercise'] & Pick<Exercise, 'status'>,
): ExerciseInput => ({
  title: exercise.title,
  slug: exercise.slug,
  statement: exercise.instructions,
  functionName: exercise.functionName,
  starterCode: exercise.starterCode,
  solutionCode: exercise.solutionCode,
  hints: exercise.hints.join('\n'),
  testCases: exercise.testCases.map((t) => ({
    args: JSON.stringify(t.arguments),
    expected: JSON.stringify(t.expectedResult),
    label: t.description ?? '',
    isHidden: t.isHidden,
  })),
  status: exercise.status,
})
