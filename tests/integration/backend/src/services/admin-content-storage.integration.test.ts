// Ce que la base fait respecter sous l'admin : positions, unicite des slugs, cles etrangeres,
// remplacement des cas de test, verdict perime. Contenu du depot, plus ce que chaque test cree.

import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { beforeEach, describe, expect, it } from 'vitest'

import { fakeHasher } from '../../../../fixtures/backend/auth.fixtures.ts'
import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { CONTENT } from '../../../../../backend/src/database/seed.ts'
import type { AdminOutcome } from '../../../../../backend/src/services/admin-content.service.ts'
import { AdminContentService } from '../../../../../backend/src/services/admin-content.service.ts'
import { ensureConfiguredAdmin } from '../../../../../backend/src/services/configured-admin.service.ts'
import type { ExecutionResult } from '../../../../../backend/src/services/execution.service.ts'

const prisma = useTestDatabase()

const TRACK = CONTENT.tracks[0]!
const CHAPTER_WITH_CONTENT = CONTENT.chapters.find(
  (c) => c.trackId === TRACK.id && CONTENT.lessons.some((l) => l.chapterId === c.id),
)!
const UNKNOWN = 999_999
const NEW_TRACK = { slug: 'python', name: 'Python', summary: 'Le serpent.' }
const NEW_CHAPTER = {
  slug: 'listes',
  level: 'advanced',
  title: 'Listes',
  summary: 'Des listes.',
} as const

// Verdict fixe : seul l'enregistrement compte ici, pas l'execution.
const failing = async (): Promise<ExecutionResult> => ({
  status: 'RE',
  label: '',
  run: { stdout: '', stderr: 'boom', output: 'boom', code: 1, signal: null, status: 'RE' },
})

const service = new AdminContentService(prisma, () => new Date(), failing)

const saved = <T>(outcome: AdminOutcome<T>): T => {
  if (outcome.status !== 'saved') {
    throw new Error(outcome.status)
  }
  return outcome.item
}

beforeEach(async () => {
  await resetDatabase(prisma)
})

describe('contenu admin sur la base', () => {
  it('liste tous les parcours, triés par position', async () => {
    const tracks = await service.listTracks()

    expect(tracks.map((t) => t.slug)).toEqual(
      CONTENT.tracks.toSorted((a, b) => a.position - b.position).map((t) => t.slug),
    )
  })

  it('crée un parcours en brouillon après les autres', async () => {
    const track = saved(await service.createTrack(NEW_TRACK))

    expect(track).toMatchObject({ ...NEW_TRACK, status: 'draft', firstPublishedAt: null })
    expect(track.position).toBe(Math.max(...CONTENT.tracks.map((t) => t.position)) + 1)
    expect(await service.findTrack(track.id)).toEqual(track)
  })

  it('refuse un slug déjà pris et un prérequis inconnu', async () => {
    expect(await service.createTrack({ ...NEW_TRACK, slug: TRACK.slug })).toEqual({
      status: 'slug-taken',
    })
    expect(await service.createTrack({ ...NEW_TRACK, prerequisiteTrackId: UNKNOWN })).toEqual({
      status: 'prerequisite-not-found',
    })
    expect(await service.updateTrack(TRACK.id, { prerequisiteTrackId: UNKNOWN })).toEqual({
      status: 'prerequisite-not-found',
    })
  })

  it('modifie un parcours, et ne trouve pas un parcours inconnu', async () => {
    const changes = { name: 'JavaScript moderne', status: 'archived' } as const

    expect(await service.updateTrack(TRACK.id, changes)).toMatchObject({ item: changes })
    expect(await service.updateTrack(UNKNOWN, changes)).toEqual({ status: 'not-found' })
  })

  it('ne supprime pas un parcours qui a des chapitres, supprime un parcours vide', async () => {
    const used = saved(await service.createTrack(NEW_TRACK))
    saved(await service.createChapter(used.id, NEW_CHAPTER))
    const empty = saved(await service.createTrack({ ...NEW_TRACK, slug: 'vide' }))

    expect(await service.deleteTrack(used.id)).toEqual({ status: 'in-use' })
    expect(await service.deleteTrack(empty.id)).toEqual({ status: 'deleted' })
    expect(await service.deleteTrack(empty.id)).toEqual({ status: 'not-found' })
  })

  it('ne supprime pas un parcours prérequis d’un autre : son lien passe à null', async () => {
    const base = saved(await service.createTrack(NEW_TRACK))
    const next = saved(
      await service.createTrack({ ...NEW_TRACK, slug: 'suite', prerequisiteTrackId: base.id }),
    )

    expect(await service.deleteTrack(base.id)).toEqual({ status: 'deleted' })
    expect((await service.findTrack(next.id))?.prerequisiteTrackId).toBeNull()
  })

  it('place un chapitre à la fin de son niveau, et l’y replace quand il en change', async () => {
    const lastOf = async (level: string) =>
      Math.max(
        0,
        ...((await service.listChapters(TRACK.id)) ?? [])
          .filter((c) => c.level === level)
          .map((c) => c.position),
      )
    const advanced = await lastOf('advanced')
    const created = saved(await service.createChapter(TRACK.id, NEW_CHAPTER))
    expect(created).toMatchObject({ position: advanced + 1, status: 'draft' })

    const ecosystem = await lastOf('ecosystem')
    const moved = saved(await service.updateChapter(TRACK.id, created.id, { level: 'ecosystem' }))
    expect(moved).toMatchObject({ level: 'ecosystem', position: ecosystem + 1 })

    const renamed = saved(await service.updateChapter(TRACK.id, created.id, { title: 'Tableaux' }))
    expect(renamed.position).toBe(moved.position)
  })

  it('refuse un slug de chapitre déjà pris dans le parcours, et un parcours inconnu', async () => {
    expect(
      await service.createChapter(TRACK.id, { ...NEW_CHAPTER, slug: CHAPTER_WITH_CONTENT.slug }),
    ).toEqual({ status: 'slug-taken' })
    expect(await service.createChapter(UNKNOWN, NEW_CHAPTER)).toEqual({ status: 'not-found' })
  })

  it('ne touche jamais un chapitre par un autre parcours que le sien', async () => {
    const other = CONTENT.tracks[1]!

    expect(await service.findChapter(other.id, CHAPTER_WITH_CONTENT.id)).toBeNull()
    expect(await service.updateChapter(other.id, CHAPTER_WITH_CONTENT.id, { title: 'X' })).toEqual({
      status: 'not-found',
    })
    expect(await service.deleteChapter(other.id, CHAPTER_WITH_CONTENT.id)).toEqual({
      status: 'not-found',
    })
  })
})

describe('exercices admin sur la base', () => {
  const EXERCISE = CONTENT.exercises[0]!
  const NEW_EXERCISE = {
    slug: 'double',
    title: 'Double',
    instructions: 'Renvoie le double.',
    functionName: 'double',
    starterCode: 'function double(n) {}',
    solutionCode: 'function double(n) { return n * 2 }',
    hints: ['Multiplie.'],
    testCases: [
      { arguments: [2], expectedResult: 4, isHidden: false, description: null },
      { arguments: [{ a: [1] }], expectedResult: null, isHidden: true, description: 'objet' },
    ],
  }

  it('crée à la fin du chapitre, cas compris, et relit un résultat attendu null', async () => {
    const siblings = (await service.listExercises(EXERCISE.chapterId)) ?? []
    const created = saved(await service.createExercise(EXERCISE.chapterId, NEW_EXERCISE))

    expect(created).toMatchObject({
      position: Math.max(...siblings.map((e) => e.position)) + 1,
      status: 'draft',
      solutionCheckStatus: 'not_checked',
      hints: ['Multiplie.'],
    })
    expect(created.testCases).toMatchObject([
      { position: 1, arguments: [2], expectedResult: 4, isHidden: false },
      {
        position: 2,
        arguments: [{ a: [1] }],
        expectedResult: null,
        isHidden: true,
        description: 'objet',
      },
    ])
    expect(await service.findExercise(created.id)).toEqual(created)
  })

  it('liste les exercices d’un chapitre avec leurs cas, triés', async () => {
    const listed = (await service.listExercises(EXERCISE.chapterId)) ?? []

    expect(listed.map((e) => e.position)).toEqual(
      listed.map((e) => e.position).toSorted((a, b) => a - b),
    )
    expect(listed.find((e) => e.id === EXERCISE.id)?.testCases.length).toBe(
      CONTENT.testCases.filter((t) => t.exerciseId === EXERCISE.id).length,
    )
  })

  it('refuse un slug déjà pris dans le chapitre, et un chapitre inconnu', async () => {
    expect(
      await service.createExercise(EXERCISE.chapterId, { ...NEW_EXERCISE, slug: EXERCISE.slug }),
    ).toEqual({ status: 'slug-taken' })
    expect(await service.createExercise(UNKNOWN, NEW_EXERCISE)).toEqual({ status: 'not-found' })
  })

  it('remplace toute la liste des cas, et la laisse si elle est absente', async () => {
    const created = saved(await service.createExercise(EXERCISE.chapterId, NEW_EXERCISE))

    const renamed = saved(await service.updateExercise(created.id, { title: 'Doubler' }))
    expect(renamed.testCases).toHaveLength(2)

    const replaced = saved(
      await service.updateExercise(created.id, {
        testCases: [{ arguments: [5], expectedResult: 10, isHidden: false, description: null }],
      }),
    )
    expect(replaced.testCases).toMatchObject([{ position: 1, arguments: [5], expectedResult: 10 }])
    expect(await prisma.exerciseTestCase.count({ where: { exerciseId: created.id } })).toBe(1)
  })

  it('refuse un exercice inconnu et un slug déjà pris à la modification', async () => {
    const created = saved(await service.createExercise(EXERCISE.chapterId, NEW_EXERCISE))

    expect(await service.updateExercise(UNKNOWN, { title: 'X' })).toEqual({ status: 'not-found' })
    expect(await service.updateExercise(created.id, { slug: EXERCISE.slug })).toEqual({
      status: 'slug-taken',
    })
  })

  it('supprime un exercice et ses cas, puis ne le trouve plus', async () => {
    const created = saved(await service.createExercise(EXERCISE.chapterId, NEW_EXERCISE))

    expect(await service.deleteExercise(created.id)).toEqual({ status: 'deleted' })
    expect(await service.findExercise(created.id)).toBeNull()
    expect(await prisma.exerciseTestCase.count({ where: { exerciseId: created.id } })).toBe(0)
    expect(await service.deleteExercise(created.id)).toEqual({ status: 'not-found' })
  })

  it('ne supprime pas un chapitre qui a encore un exercice', async () => {
    const chapter = saved(await service.createChapter(TRACK.id, NEW_CHAPTER))
    const exercise = saved(await service.createExercise(chapter.id, NEW_EXERCISE))

    expect(await service.deleteChapter(TRACK.id, chapter.id)).toEqual({ status: 'in-use' })
    await service.deleteExercise(exercise.id)
    expect(await service.deleteChapter(TRACK.id, chapter.id)).toEqual({ status: 'deleted' })
  })

  it('enregistre le verdict, sauf si l’exercice a changé pendant la vérification', async () => {
    const at = new Date('2026-11-08T10:00:00Z')
    const checked = new AdminContentService(prisma, () => at, failing)

    expect(saved(await checked.checkSolution(EXERCISE.id)).exercise).toMatchObject({
      solutionCheckStatus: 'failed',
      solutionCheckedAt: at,
    })

    // Une modification arrive pendant l'execution : le verdict ne vaut plus pour cet exercice.
    const racing = new AdminContentService(
      prisma,
      () => at,
      async () => {
        await prisma.exercise.update({ where: { id: EXERCISE.id }, data: { title: 'Changé' } })
        return failing()
      },
    )
    await prisma.exercise.update({
      where: { id: EXERCISE.id },
      data: { solutionCheckStatus: 'not_checked', solutionCheckedAt: null },
    })
    expect(await racing.checkSolution(EXERCISE.id)).toEqual({ status: 'check-outdated' })
    expect((await service.findExercise(EXERCISE.id))?.solutionCheckStatus).toBe('not_checked')
  })
})

describe('leçons admin sur la base', () => {
  const LESSON = CONTENT.lessons[0]!
  const NEW_LESSON = {
    slug: 'tableaux',
    title: 'Les tableaux',
    summary: 'Ranger plusieurs valeurs.',
    body: '## Tableaux',
  }

  it('crée en brouillon à la fin du chapitre, puis la relit', async () => {
    const siblings = (await service.listLessons(LESSON.chapterId)) ?? []
    const created = saved(await service.createLesson(LESSON.chapterId, NEW_LESSON))

    expect(created).toMatchObject({
      ...NEW_LESSON,
      chapterId: LESSON.chapterId,
      position: Math.max(...siblings.map((l) => l.position)) + 1,
      status: 'draft',
      firstPublishedAt: null,
    })
    expect(await service.findLesson(created.id)).toEqual(created)
  })

  it('liste les leçons d’un chapitre triées, brouillons compris', async () => {
    const created = saved(await service.createLesson(LESSON.chapterId, NEW_LESSON))
    const listed = (await service.listLessons(LESSON.chapterId)) ?? []

    expect(listed.map((l) => l.position)).toEqual(
      listed.map((l) => l.position).toSorted((a, b) => a - b),
    )
    expect(listed.at(-1)).toEqual(created)
    expect(await service.listLessons(UNKNOWN)).toBeNull()
  })

  it('refuse un slug déjà pris dans le chapitre, et un chapitre inconnu', async () => {
    expect(
      await service.createLesson(LESSON.chapterId, { ...NEW_LESSON, slug: LESSON.slug }),
    ).toEqual({ status: 'slug-taken' })
    expect(await service.createLesson(UNKNOWN, NEW_LESSON)).toEqual({ status: 'not-found' })
  })

  it('modifie une leçon, refuse une inconnue et un slug déjà pris', async () => {
    const created = saved(await service.createLesson(LESSON.chapterId, NEW_LESSON))
    const changes = { title: 'Tableaux', body: 'Nouveau cours.', status: 'published' } as const

    // Avant publication : une fois publiee, son slug serait fige.
    expect(await service.updateLesson(created.id, { slug: LESSON.slug })).toEqual({
      status: 'slug-taken',
    })
    expect(saved(await service.updateLesson(created.id, changes))).toMatchObject(changes)
    expect(await service.updateLesson(UNKNOWN, { title: 'X' })).toEqual({ status: 'not-found' })
  })

  it('supprime une leçon, puis ne la trouve plus', async () => {
    const created = saved(await service.createLesson(LESSON.chapterId, NEW_LESSON))

    expect(await service.deleteLesson(created.id)).toEqual({ status: 'deleted' })
    expect(await service.findLesson(created.id)).toBeNull()
    expect(await service.deleteLesson(created.id)).toEqual({ status: 'not-found' })
  })

  it('ne supprime un chapitre qu’une fois sa dernière leçon supprimée', async () => {
    const chapter = saved(await service.createChapter(TRACK.id, NEW_CHAPTER))
    const created = saved(await service.createLesson(chapter.id, NEW_LESSON))

    expect(await service.deleteChapter(TRACK.id, chapter.id)).toEqual({ status: 'in-use' })
    await service.deleteLesson(created.id)
    expect(await service.deleteChapter(TRACK.id, chapter.id)).toEqual({ status: 'deleted' })
  })
})

describe('compte admin', () => {
  const backendDir = fileURLToPath(new URL('../../../../../backend/', import.meta.url))
  const promote = (email: string) =>
    spawnSync(process.execPath, ['src/database/promote-admin.cli.ts', email], {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST },
      encoding: 'utf8',
    }).status
  const configure = (email: string, password: string) =>
    ensureConfiguredAdmin(prisma, fakeHasher, { email, password, nodeEnv: 'development' })

  it('promeut un compte inscrit, quelle que soit la casse de l’email', async () => {
    await prisma.user.create({ data: { email: 'ada@example.org', passwordHash: '$argon2id$hash' } })

    expect(promote('Ada@Example.org')).toBe(0)
    expect((await prisma.user.findUnique({ where: { email: 'ada@example.org' } }))?.role).toBe(
      'admin',
    )
  })

  it('ne promeut ni un email inconnu, ni donc un apprenant anonyme', async () => {
    const anonymous = await prisma.user.create({ data: {} })

    expect(promote('personne@example.org')).toBe(1)
    expect((await prisma.user.findUnique({ where: { id: anonymous.id } }))?.role).toBe('learner')
  })

  it('crée un compte admin, ou remet à niveau celui qui existe déjà', async () => {
    await configure('Test@Test.fr', 'premier')
    const created = await prisma.user.findUniqueOrThrow({ where: { email: 'test@test.fr' } })
    await configure('test@test.fr', 'second')
    const updated = await prisma.user.findUniqueOrThrow({ where: { email: 'test@test.fr' } })

    expect(created).toMatchObject({ email: 'test@test.fr', role: 'admin' })
    expect(updated).toMatchObject({ id: created.id, role: 'admin', passwordHash: 'hash:second' })
  })

  it('rend admin un compte apprenant existant, sans en créer un autre', async () => {
    const learner = await prisma.user.create({
      data: { email: 'ada@example.org', passwordHash: 'ancien' },
    })

    await configure('ada@example.org', 'nouveau')

    expect(await prisma.user.findMany()).toEqual([
      expect.objectContaining({ id: learner.id, role: 'admin', passwordHash: 'hash:nouveau' }),
    ])
  })

  it('refuse un admin sans compte (contrainte de la table users)', async () => {
    await expect(prisma.user.create({ data: { role: 'admin' } })).rejects.toThrow(
      /users_admin_has_account/,
    )
  })
})
