import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { spawnSync } from 'node:child_process'

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { AUTH_DEPENDENCIES } from '../../../../fixtures/backend/auth.fixtures.ts'
import { allChaptersFree } from '../../../../fixtures/backend/premium.fixtures.ts'
import { buildApp } from '../../../../../backend/src/app.ts'
import { config } from '../../../../../backend/src/config.ts'
import { MESSAGES } from '../../../../../backend/src/constants.ts'
import { InMemoryAdminContentRepository } from '../../../../../backend/src/repository/admin-content.repository.ts'
import { InMemoryCertificateRepository } from '../../../../../backend/src/repository/certificate.repository.ts'
import { InMemoryExerciseRepository } from '../../../../../backend/src/repository/exercise.repository.ts'
import { InMemoryLessonRepository } from '../../../../../backend/src/repository/lesson.repository.ts'
import { InMemoryPlacementRepository } from '../../../../../backend/src/repository/placement.repository.ts'
import { InMemoryProgressRepository } from '../../../../../backend/src/repository/progress.repository.ts'
import { InMemoryQuestionnaireRepository } from '../../../../../backend/src/repository/questionnaire.repository.ts'
import { InMemoryTrackRepository } from '../../../../../backend/src/repository/track.repository.ts'
import { InMemoryUserRepository } from '../../../../../backend/src/repository/user.repository.ts'
import { AiUnavailableError } from '../../../../../backend/src/service/ai-unavailable.error.ts'
import type { ExerciseGenerator } from '../../../../../backend/src/service/exercise-generator.ts'

interface Envelope {
  readonly success: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- charge utile polymorphe selon la route
  readonly data: any
  readonly error: string | null
}

const users = new InMemoryUserRepository()
let server: Server
let base: string
let adminCookie: string
let learnerCookie: string
let nextGeneration: ExerciseGenerator['generate'] = async () => null

async function register(email: string): Promise<string> {
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'correct horse' }),
  })
  // « nom=valeur » seulement : les attributs du cookie ne se renvoient pas.
  return res.headers.getSetCookie()[0]!.split(';')[0]!
}

const call = (method: string, path: string, cookie?: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const admin = async (method: string, path: string, body?: unknown) => {
  const res = await call(method, `/admin${path}`, adminCookie, body)
  return { status: res.status, body: res.status === 204 ? null : ((await res.json()) as Envelope) }
}

beforeAll(async () => {
  const app = buildApp({
    tracks: new InMemoryTrackRepository(),
    lessons: new InMemoryLessonRepository(),
    exercises: new InMemoryExerciseRepository(),
    questionnaire: new InMemoryQuestionnaireRepository(),
    placements: new InMemoryPlacementRepository(),
    users,
    progress: new InMemoryProgressRepository(),
    certificates: new InMemoryCertificateRepository(),
    adminContent: new InMemoryAdminContentRepository(),
    contentSource: 'mock',
    executionRateLimit: 1_000,
    learnerCreationRateLimit: 1_000,
    ...allChaptersFree(),
    ...AUTH_DEPENDENCIES,
    isDatabaseUp: async () => false,
    exerciseGenerator: { generate: (brief) => nextGeneration(brief) },
  })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`
  adminCookie = await register('admin@example.org')
  await users.promoteToAdmin('admin@example.org')
  learnerCookie = await register('ada@example.org')
})

afterAll(
  () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    }),
)

describe('accès à /admin', () => {
  it.each([
    ['GET', '/admin/tracks'],
    ['POST', '/admin/tracks'],
    ['GET', '/admin/route-qui-n-existe-pas'],
  ])('%s %s : 401 sans session, 403 pour un apprenant', async (method, path) => {
    const anonymous = await call(method, path)
    expect(anonymous.status).toBe(401)
    expect(((await anonymous.json()) as Envelope).error).toBe(MESSAGES.unauthenticated)

    const learner = await call(method, path, learnerCookie)
    expect(learner.status).toBe(403)
    expect(((await learner.json()) as Envelope).error).toBe(MESSAGES.forbidden)
  })

  it('montre le rôle du compte connecté', async () => {
    const me = await call('GET', '/auth/me', adminCookie)

    expect(((await me.json()) as Envelope).data).toMatchObject({ role: 'admin' })
  })
})

describe('parcours', () => {
  it('liste les brouillons, que l’API publique ne sert pas', async () => {
    await admin('POST', '/tracks', { slug: 'brouillon', name: 'Brouillon', summary: 'Pas fini.' })

    const { status, body } = await admin('GET', '/tracks')
    const publicSlugs = ((await (await call('GET', '/tracks')).json()) as Envelope).data.map(
      (t: { slug: string }) => t.slug,
    )

    expect(status).toBe(200)
    expect(body!.data.map((t: { slug: string }) => t.slug)).toContain('brouillon')
    expect(publicSlugs).not.toContain('brouillon')
  })

  it('crée (201), lit, modifie puis supprime (204) un parcours', async () => {
    const created = await admin('POST', '/tracks', {
      slug: 'python',
      name: 'Python',
      summary: 'Le serpent.',
    })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ success: true, data: { slug: 'python', status: 'draft' } })
    const id = created.body!.data.id as number

    expect((await admin('GET', `/tracks/${id}`)).body!.data.name).toBe('Python')
    const updated = await admin('PATCH', `/tracks/${id}`, { name: 'Python 3' })
    expect(updated).toMatchObject({ status: 200, body: { data: { name: 'Python 3' } } })

    expect(await admin('DELETE', `/tracks/${id}`)).toEqual({ status: 204, body: null })
    expect((await admin('GET', `/tracks/${id}`)).status).toBe(404)
  })

  it.each([
    ['400 sur un champ invalide', 'POST', '/tracks', { slug: 'Mauvais Slug' }, 400],
    [
      '409 sur un slug déjà pris',
      'POST',
      '/tracks',
      { slug: 'javascript', name: 'JS', summary: 'x' },
      409,
    ],
    ['409 sur le slug d’un parcours publié', 'PATCH', '/tracks/1', { slug: 'js' }, 409],
    ['400 sur un prérequis inconnu', 'PATCH', '/tracks/1', { prerequisiteTrackId: 999 }, 400],
    ['409 sur la suppression d’un parcours publié', 'DELETE', '/tracks/1', undefined, 409],
    ['404 sur un id inconnu', 'PATCH', '/tracks/999', { name: 'X' }, 404],
    ['404 sur un id mal formé', 'GET', '/tracks/abc', undefined, 404],
    ['404 sur un id hors des entiers PostgreSQL', 'GET', '/tracks/99999999999', undefined, 404],
  ])('%s', async (_name, method, path, body, expected) => {
    const res = await admin(method, path, body)

    expect(res.status).toBe(expected)
    expect(res.body).toMatchObject({ success: false, data: null, error: expect.any(String) })
  })
})

describe('exercices', () => {
  const realFetch = globalThis.fetch
  const fakePiston = (engine: (code: string) => Promise<Response>) =>
    vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url, init) =>
        String(url).startsWith(config.PISTON_URL)
          ? engine(JSON.parse(String(init?.body)).files[0].content)
          : realFetch(url, init),
      )
  const runInNode = async (code: string): Promise<Response> => {
    const run = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8' })
    return Response.json({
      run: {
        stdout: run.stdout,
        stderr: run.stderr,
        output: run.stdout + run.stderr,
        code: run.status,
        signal: null,
        status: run.status === 0 ? null : 'RE',
      },
    })
  }
  const NEW_EXERCISE = {
    title: 'Double',
    instructions: 'Renvoie le double.',
    functionName: 'double',
    starterCode: 'function double(n) {}',
    solutionCode: 'function double(n) { return n * 2 }',
    testCases: [
      { arguments: [2], expectedResult: 4 },
      { arguments: [0], expectedResult: 0, isHidden: true },
    ],
  }
  let slugs = 0
  const createExercise = async (extra: object = {}) =>
    admin('POST', '/chapters/1/exercises', {
      ...NEW_EXERCISE,
      slug: `double-${(slugs += 1)}`,
      ...extra,
    })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['GET', '/admin/chapters/1/exercises'],
    ['PATCH', '/admin/exercises/1'],
    ['POST', '/admin/exercises/1/solution-check'],
    ['POST', '/admin/exercises/1/verifications'],
  ])('%s %s : 401 sans session, 403 pour un apprenant', async (method, path) => {
    expect((await call(method, path)).status).toBe(401)
    expect((await call(method, path, learnerCookie)).status).toBe(403)
  })

  it('montre à l’admin la solution et les cas cachés', async () => {
    const created = await createExercise()

    expect(created).toMatchObject({
      status: 201,
      body: {
        data: {
          status: 'draft',
          solutionCheckStatus: 'not_checked',
          solutionCode: NEW_EXERCISE.solutionCode,
          testCases: [{ position: 1 }, { position: 2, isHidden: true }],
        },
      },
    })
    const listed = await admin('GET', '/chapters/1/exercises')
    expect(listed.body!.data.map((e: { id: number }) => e.id)).toContain(created.body!.data.id)
    expect((await admin('GET', `/exercises/${created.body!.data.id}`)).status).toBe(200)
  })

  it('du brouillon à la publication : refus, vérification, publication', async () => {
    fakePiston(runInNode)
    const created = await createExercise()
    const path = `/exercises/${created.body!.data.id}`

    expect(await admin('PATCH', path, { status: 'published' })).toMatchObject({
      status: 409,
      body: { error: MESSAGES.solutionNotChecked },
    })

    const checked = await admin('POST', `${path}/solution-check`)
    expect(checked).toMatchObject({
      status: 200,
      body: { data: { passed: true, exercise: { solutionCheckStatus: 'passed' } } },
    })

    expect(await admin('PATCH', path, { status: 'published' })).toMatchObject({
      status: 200,
      body: { data: { status: 'published', firstPublishedAt: expect.any(String) } },
    })

    expect(await admin('PATCH', path, { solutionCode: 'function double() {}' })).toMatchObject({
      status: 409,
      body: { error: MESSAGES.exerciseLocked },
    })
    expect(await admin('DELETE', path)).toMatchObject({
      status: 409,
      body: { error: MESSAGES.publishedNotDeletable },
    })
  })

  it('une solution fausse : 200, verdict négatif, statut failed', async () => {
    fakePiston(runInNode)
    const created = await createExercise({ solutionCode: 'function double(n) { return n }' })

    expect(await admin('POST', `/exercises/${created.body!.data.id}/solution-check`)).toMatchObject(
      {
        status: 200,
        body: { data: { passed: false, exercise: { solutionCheckStatus: 'failed' } } },
      },
    )
  })

  it('moteur indisponible : 503, le statut ne bouge pas', async () => {
    fakePiston(async () => new Response('panne', { status: 500 }))
    const created = await createExercise()
    const path = `/exercises/${created.body!.data.id}`

    expect(await admin('POST', `${path}/solution-check`)).toMatchObject({
      status: 503,
      body: { error: MESSAGES.engineUnavailable },
    })
    expect((await admin('GET', path)).body!.data.solutionCheckStatus).toBe('not_checked')
  })

  it('un exercice sans cas de test ne se vérifie pas : 409', async () => {
    const created = await createExercise({ testCases: [] })

    expect(await admin('POST', `/exercises/${created.body!.data.id}/solution-check`)).toMatchObject(
      { status: 409, body: { error: MESSAGES.noTestCases } },
    )
  })

  it('essai comme un apprenant : verdict sur le code envoyé, rien d’enregistré', async () => {
    fakePiston(runInNode)
    const created = await createExercise()
    const path = `/exercises/${created.body!.data.id}`

    const tried = await admin('POST', `${path}/verifications`, {
      code: 'function double(n) { return 4 }',
    })

    expect(tried).toMatchObject({ status: 200, body: { data: { passed: false, total: 4 } } })
    expect(tried.body!.data.checks.at(-1).detail).toBe('Résultat incorrect sur un cas non affiché.')
    expect((await admin('GET', path)).body!.data.solutionCheckStatus).toBe('not_checked')
  })

  it('essai sans code : 400', async () => {
    const created = await createExercise()

    expect(
      await admin('POST', `/exercises/${created.body!.data.id}/verifications`, {}),
    ).toMatchObject({ status: 400, body: { error: expect.any(String) } })
  })

  it('supprime un brouillon : 204, puis 404', async () => {
    const created = await createExercise()
    const path = `/exercises/${created.body!.data.id}`

    expect(await admin('DELETE', path)).toEqual({ status: 204, body: null })
    expect((await admin('GET', path)).status).toBe(404)
  })

  it.each([
    ['404 sur un chapitre inconnu', 'GET', '/chapters/999/exercises', undefined, 404],
    [
      '404 sur un chapitre inconnu (création)',
      'POST',
      '/chapters/999/exercises',
      { ...NEW_EXERCISE, slug: 'double' },
      404,
    ],
    ['404 sur un exercice inconnu', 'GET', '/exercises/999', undefined, 404],
    ['404 sur un id mal formé', 'PATCH', '/exercises/abc', {}, 404],
    ['404 à la vérification d’un inconnu', 'POST', '/exercises/999/solution-check', undefined, 404],
    ['404 à l’essai d’un inconnu', 'POST', '/exercises/999/verifications', { code: 'x' }, 404],
    ['400 sur un champ invalide', 'POST', '/chapters/1/exercises', { slug: 'X' }, 400],
    ['400 sur un champ inconnu', 'PATCH', '/exercises/1', { titre: 'X' }, 400],
    ['409 sur le code d’un exercice publié', 'PATCH', '/exercises/1', { functionName: 'g' }, 409],
    ['409 sur la suppression d’un publié', 'DELETE', '/exercises/1', undefined, 409],
  ])('%s', async (_name, method, path, body, expected) => {
    const res = await admin(method, path, body)

    expect(res.status).toBe(expected)
    expect(res.body).toMatchObject({ success: false, data: null, error: expect.any(String) })
  })

  describe('génération par l’IA', () => {
    const GENERATED = {
      ...NEW_EXERCISE,
      slug: 'double-ia',
      hints: [],
      testCases: NEW_EXERCISE.testCases.map((t) => ({
        isHidden: false,
        description: null,
        ...t,
      })),
    }
    const GENERATE = '/chapters/1/exercises/generate'

    it('401 sans session, 403 pour un apprenant', async () => {
      expect((await call('POST', `/admin${GENERATE}`)).status).toBe(401)
      expect((await call('POST', `/admin${GENERATE}`, learnerCookie)).status).toBe(403)
    })

    it('201 : un brouillon généré, marqué IA, dont la solution est déjà vérifiée', async () => {
      nextGeneration = async () => GENERATED
      fakePiston(runInNode)

      const res = await admin('POST', GENERATE, { topic: 'doubler un nombre' })

      expect(res).toMatchObject({
        status: 201,
        body: {
          success: true,
          data: {
            exercise: {
              slug: 'double-ia',
              status: 'draft',
              generatedByAi: true,
              solutionCheckStatus: 'passed',
              testCases: [{ position: 1 }, { position: 2, isHidden: true }],
            },
            solutionCheck: { passed: true },
          },
        },
      })
      const id = res.body!.data.exercise.id
      expect((await admin('GET', `/exercises/${id}`)).body!.data.generatedByAi).toBe(true)
    })

    it('201 avec solutionCheck null si le moteur est en panne : le brouillon reste', async () => {
      nextGeneration = async () => ({ ...GENERATED, slug: 'double-ia-panne' })
      fakePiston(async () => new Response('panne', { status: 500 }))

      const res = await admin('POST', GENERATE, { topic: 'doubler un nombre' })

      expect(res).toMatchObject({
        status: 201,
        body: { data: { exercise: { solutionCheckStatus: 'not_checked' }, solutionCheck: null } },
      })
    })

    it('503 quand l’API IA est indisponible', async () => {
      nextGeneration = async () => {
        throw new AiUnavailableError(new Error('529 overloaded'))
      }

      expect(await admin('POST', GENERATE, { topic: 'x' })).toMatchObject({
        status: 503,
        body: { success: false, error: MESSAGES.aiUnavailable },
      })
    })

    it('502 quand la sortie de l’IA est inutilisable', async () => {
      nextGeneration = async () => null

      expect(await admin('POST', GENERATE, { topic: 'x' })).toMatchObject({
        status: 502,
        body: { success: false, error: MESSAGES.aiOutputInvalid },
      })
    })

    it('200 : une proposition rédigée et vérifiée, sans rien créer', async () => {
      nextGeneration = async () => ({ ...GENERATED, slug: 'double-propose' })
      fakePiston(runInNode)
      const before = (await admin('GET', '/chapters/1/exercises')).body!.data.length

      const res = await admin('POST', '/chapters/1/exercises/draft', { topic: 'doubler' })

      expect(res).toMatchObject({
        status: 200,
        body: {
          success: true,
          data: { exercise: { slug: 'double-propose' }, solutionCheck: { passed: true } },
        },
      })
      expect(res.body!.data.exercise.id).toBeUndefined()
      expect((await admin('GET', '/chapters/1/exercises')).body!.data).toHaveLength(before)
    })

    it('garde la marque IA quand l’admin crée l’exercice proposé', async () => {
      const res = await admin('POST', '/chapters/1/exercises', {
        ...GENERATED,
        slug: 'double-cree',
        generatedByAi: true,
      })

      expect(res.body!.data.generatedByAi).toBe(true)
    })

    it.each([
      ['400 sans sujet', '/chapters/1/exercises/generate', {}, 400],
      ['400 sans sujet (proposition)', '/chapters/1/exercises/draft', {}, 400],
      ['404 sur un chapitre inconnu', '/chapters/999/exercises/generate', { topic: 'x' }, 404],
      ['404 sur un id mal formé', '/chapters/abc/exercises/generate', { topic: 'x' }, 404],
    ])('%s', async (_name, path, body, expected) => {
      expect((await admin('POST', path, body)).status).toBe(expected)
    })
  })
})

describe('leçons', () => {
  const NEW_LESSON = {
    title: 'Les tableaux',
    summary: 'Ranger plusieurs valeurs.',
    body: '## Tableaux\n\n```js\nconst notes = [12, 15]\n```',
  }
  let slugs = 0
  const createLesson = async (extra: object = {}) =>
    admin('POST', '/chapters/1/lessons', {
      ...NEW_LESSON,
      slug: `tableaux-${(slugs += 1)}`,
      ...extra,
    })

  it.each([
    ['GET', '/admin/chapters/1/lessons'],
    ['POST', '/admin/chapters/1/lessons'],
    ['GET', '/admin/lessons/1'],
    ['PATCH', '/admin/lessons/1'],
    ['DELETE', '/admin/lessons/1'],
  ])('%s %s : 401 sans session, 403 pour un apprenant', async (method, path) => {
    expect((await call(method, path)).status).toBe(401)
    expect((await call(method, path, learnerCookie)).status).toBe(403)
  })

  it('crée un brouillon (201) à la fin du chapitre, que la liste et la lecture montrent', async () => {
    const before = (await admin('GET', '/chapters/1/lessons')).body!.data as { position: number }[]

    const created = await createLesson()

    expect(created).toMatchObject({
      status: 201,
      body: {
        success: true,
        data: {
          ...NEW_LESSON,
          chapterId: 1,
          position: Math.max(0, ...before.map((l) => l.position)) + 1,
          status: 'draft',
          firstPublishedAt: null,
          lastReviewedAt: expect.any(String),
        },
      },
    })
    const id = created.body!.data.id as number
    const listed = await admin('GET', '/chapters/1/lessons')
    expect(listed.body!.data.map((l: { id: number }) => l.id)).toContain(id)
    expect((await admin('GET', `/lessons/${id}`)).body!.data.body).toBe(NEW_LESSON.body)
  })

  it('publie, corrige le cours en ligne, puis refuse slug et suppression', async () => {
    const created = await createLesson()
    const path = `/lessons/${created.body!.data.id}`

    expect(await admin('PATCH', path, { status: 'published' })).toMatchObject({
      status: 200,
      body: { data: { status: 'published', firstPublishedAt: expect.any(String) } },
    })
    expect(await admin('PATCH', path, { body: 'Cours corrigé.' })).toMatchObject({
      status: 200,
      body: { data: { status: 'published', body: 'Cours corrigé.' } },
    })
    expect(await admin('PATCH', path, { slug: 'autre-slug' })).toMatchObject({
      status: 409,
      body: { error: MESSAGES.slugLocked },
    })
    expect(await admin('DELETE', path)).toMatchObject({
      status: 409,
      body: { error: MESSAGES.publishedNotDeletable },
    })
  })

  it('supprime un brouillon : 204, puis 404', async () => {
    const created = await createLesson()
    const path = `/lessons/${created.body!.data.id}`

    expect(await admin('DELETE', path)).toEqual({ status: 204, body: null })
    expect(await admin('GET', path)).toMatchObject({
      status: 404,
      body: { error: MESSAGES.lessonNotFound },
    })
  })

  it.each([
    ['404 sur un chapitre inconnu', 'GET', '/chapters/999/lessons', undefined, 404],
    [
      '404 sur un chapitre inconnu (création)',
      'POST',
      '/chapters/999/lessons',
      { ...NEW_LESSON, slug: 'tableaux' },
      404,
    ],
    ['404 sur une leçon inconnue', 'GET', '/lessons/999', undefined, 404],
    ['404 sur une leçon inconnue (modification)', 'PATCH', '/lessons/999', { title: 'X' }, 404],
    ['404 sur une leçon inconnue (suppression)', 'DELETE', '/lessons/999', undefined, 404],
    ['404 sur un id mal formé', 'PATCH', '/lessons/abc', {}, 404],
    ['400 sur un champ invalide', 'POST', '/chapters/1/lessons', { slug: 'X' }, 400],
    ['400 sur un champ inconnu', 'PATCH', '/lessons/2', { titre: 'X' }, 400],
    [
      '409 sur un slug déjà pris dans le chapitre',
      'POST',
      '/chapters/1/lessons',
      { ...NEW_LESSON, slug: 'variables-et-types-primitifs' },
      409,
    ],
    ['409 sur la suppression d’une leçon publiée', 'DELETE', '/lessons/2', undefined, 409],
  ])('%s', async (_name, method, path, body, expected) => {
    const res = await admin(method, path, body)

    expect(res.status).toBe(expected)
    expect(res.body).toMatchObject({ success: false, data: null, error: expect.any(String) })
  })
})

describe('chapitres', () => {
  it('liste ceux d’un parcours, 404 pour un parcours inconnu', async () => {
    expect((await admin('GET', '/tracks/1/chapters')).body!.data.length).toBeGreaterThan(0)
    expect(await admin('GET', '/tracks/999/chapters')).toMatchObject({
      status: 404,
      body: { error: MESSAGES.trackNotFound },
    })
  })

  it('crée, déplace de niveau, publie puis refuse de supprimer un chapitre', async () => {
    const created = await admin('POST', '/tracks/1/chapters', {
      slug: 'nouveau-chapitre',
      level: 'beginner',
      title: 'Nouveau',
      summary: 'Un chapitre neuf.',
    })
    expect(created).toMatchObject({ status: 201, body: { data: { status: 'draft', trackId: 1 } } })
    const path = `/tracks/1/chapters/${created.body!.data.id}`

    const moved = await admin('PATCH', path, { level: 'ecosystem', status: 'published' })
    expect(moved.body!.data).toMatchObject({ level: 'ecosystem', status: 'published' })
    expect(moved.body!.data.firstPublishedAt).toEqual(expect.any(String))

    expect(await admin('DELETE', path)).toMatchObject({
      status: 409,
      body: { error: MESSAGES.publishedNotDeletable },
    })
  })

  it('404 pour un chapitre demandé sous un autre parcours que le sien', async () => {
    const [first] = (await admin('GET', '/tracks/1/chapters')).body!.data
    const otherTrack = (await admin('GET', '/tracks')).body!.data.find(
      (t: { id: number }) => t.id !== 1,
    )

    expect(await admin('GET', `/tracks/${otherTrack.id}/chapters/${first.id}`)).toMatchObject({
      status: 404,
      body: { error: MESSAGES.chapterNotFound },
    })
  })
})
