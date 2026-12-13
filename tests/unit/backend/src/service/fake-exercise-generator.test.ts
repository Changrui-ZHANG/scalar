import { spawnSync } from 'node:child_process'

import { describe, expect, it } from 'vitest'

import { chapter, track } from '../../../../fixtures/backend/content.fixtures.ts'
import { InMemoryAdminContentRepository } from '../../../../../backend/src/repository/admin-content.repository.ts'
import { AdminContentService } from '../../../../../backend/src/service/admin-content.service.ts'
import { ClaudeExerciseGenerator } from '../../../../../backend/src/service/claude-exercise-generator.ts'
import type { ExecutionResult } from '../../../../../backend/src/service/execution.service.ts'
import { createExerciseGenerator } from '../../../../../backend/src/service/exercise-generator.factory.ts'
import type { ExerciseBrief } from '../../../../../backend/src/service/exercise-generator.ts'
import { ExerciseGenerationService } from '../../../../../backend/src/service/exercise-generation.service.ts'
import { FakeExerciseGenerator } from '../../../../../backend/src/service/fake-exercise-generator.ts'
import { OpenRouterExerciseGenerator } from '../../../../../backend/src/service/openrouter-exercise-generator.ts'

const BRIEF: ExerciseBrief = {
  topic: 'Somme des nombres pairs',
  level: 'beginner',
  language: 'javascript',
  chapterTitle: 'Les boucles',
  chapterSummary: 'for, while',
  takenSlugs: [],
}

async function runInNode(code: string): Promise<ExecutionResult> {
  const run = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' })
  return {
    status: run.status === 0 ? 'OK' : 'RE',
    label: '',
    run: {
      stdout: run.stdout,
      stderr: run.stderr,
      output: run.stdout + run.stderr,
      code: run.status,
      signal: null,
      status: null,
    },
  }
}

describe('FakeExerciseGenerator', () => {
  const generator = new FakeExerciseGenerator()

  it('reprend le titre demandé et en tire le slug', async () => {
    expect(await generator.generate(BRIEF)).toMatchObject({
      title: 'Somme des nombres pairs',
      slug: 'somme-des-nombres-pairs',
    })
  })

  it('annonce dans la consigne un exemple hors ligne, sans IA', async () => {
    const exercise = await generator.generate(BRIEF)

    expect(exercise!.instructions).toMatch(/exemple/i)
    expect(exercise!.instructions).toContain('OPENROUTER_API_KEY')
  })

  it('donne un slug valide même pour un titre sans lettre, ou très long', async () => {
    expect((await generator.generate({ ...BRIEF, topic: '???' }))!.slug).toBe('exercice-exemple')
    const long = await generator.generate({ ...BRIEF, topic: 'mot '.repeat(100) })
    expect(long!.slug.length).toBeLessThanOrEqual(60)
    expect(long!.title.length).toBeLessThanOrEqual(120)
  })

  it('écrit du TypeScript pour un parcours TypeScript', async () => {
    const exercise = await generator.generate({ ...BRIEF, language: 'typescript' })

    expect(exercise!.solutionCode).toContain(': number[]')
  })

  it.each(['javascript', 'typescript'] as const)(
    'en %s, donne un brouillon accepté dont la solution passe ses cas',
    async (language) => {
      const repository = new InMemoryAdminContentRepository(
        [track(1, language, 1, { programmingLanguage: language })],
        [chapter(10, 1, 'boucles', 'beginner', 1)],
        [],
        [],
        [],
      )
      const service = new ExerciseGenerationService(
        repository,
        new AdminContentService(repository, () => new Date(), runInNode),
        async () => generator,
      )

      const outcome = await service.generate(10, { topic: 'Somme des nombres pairs' })

      expect(outcome).toMatchObject({
        status: 'saved',
        item: { exercise: { generatedByAi: true }, solutionCheck: { passed: true } },
      })
    },
  )
})

describe('createExerciseGenerator', () => {
  const openrouter = { aiProvider: 'openrouter', aiModel: 'openrouter/free' } as const
  const anthropic = { aiProvider: 'anthropic', aiModel: 'claude-opus-5-5' } as const
  const keys = { openrouter: 'sk-or-test', anthropic: 'sk-ant-test' }

  it('suit le fournisseur choisi dans les Paramètres', () => {
    expect(createExerciseGenerator(openrouter, keys, 'production')).toBeInstanceOf(
      OpenRouterExerciseGenerator,
    )
    expect(createExerciseGenerator(anthropic, keys, 'production')).toBeInstanceOf(
      ClaudeExerciseGenerator,
    )
  })

  it('sans la clé du fournisseur choisi, hors production : le faux générateur, gratuit et hors ligne', () => {
    expect(
      createExerciseGenerator(openrouter, { anthropic: 'sk-ant-test' }, 'development'),
    ).toBeInstanceOf(FakeExerciseGenerator)
  })

  it('sans la clé du fournisseur choisi, en production : aucun générateur, la route répond 503', () => {
    expect(
      createExerciseGenerator(anthropic, { openrouter: 'sk-or-test' }, 'production'),
    ).toBeNull()
  })
})
