import { PrismaClient } from '@prisma/client'
import { execSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll } from 'vitest'

import { CONTENT_TABLES } from '../../../backend/src/constants.ts'
import type { Content } from '../../../backend/src/database/seed.ts'
import { CONTENT, insertContent } from '../../../backend/src/database/seed.ts'

const backendDir = fileURLToPath(new URL('../../../backend/', import.meta.url))

// La CLI Prisma coûte plusieurs secondes même sans rien à appliquer : on ne la lance que s'il manque une migration.
// Une migration déjà appliquée puis modifiée n'est donc pas signalée ici (`migrate deploy` la signalerait).
async function isMigrated(prisma: PrismaClient): Promise<boolean> {
  const expected = readdirSync(`${backendDir}prisma/migrations`, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  try {
    const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM _prisma_migrations
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`
    const applied = new Set(rows.map((row) => row.migration_name))
    return expected.every((name) => applied.has(name))
  } catch {
    return false
  }
}

export async function migrateTestDatabase(prisma: PrismaClient, url: string): Promise<void> {
  if (!(await isMigrated(prisma))) {
    execSync('npx prisma migrate deploy', {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'ignore',
    })
  }
}

const NO_CONTENT: Content = {
  tracks: [],
  chapters: [],
  lessons: [],
  exercises: [],
  testCases: [],
  questionnaireQuestions: [],
  questionnaireOptions: [],
  questionnaireTestCases: [],
}

/**
 * Vide toute la base (contenu, comptes et tout ce qui en depend, parametres), puis y met
 * `content` tel quel, ids compris et sans le verifier. Par defaut, le contenu du depot.
 */
export async function resetDatabase(
  prisma: PrismaClient,
  content: Partial<Content> = CONTENT,
): Promise<void> {
  const tables = [...CONTENT_TABLES, 'users', 'settings'].join(', ')
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`)
    await insertContent(tx, { ...NO_CONTENT, ...content })
  })
}

/**
 * Client de la base de test, migree avant le premier test du fichier et fermee apres le
 * dernier. Vide la base : jamais DATABASE_URL, toujours DATABASE_URL_TEST.
 */
export function useTestDatabase(): PrismaClient {
  const url = process.env.DATABASE_URL_TEST
  if (!url) {
    throw new Error('DATABASE_URL_TEST est obligatoire pour les tests sur la base.')
  }
  const prisma = new PrismaClient({ datasourceUrl: url })
  beforeAll(() => migrateTestDatabase(prisma, url), 60_000)
  afterAll(() => prisma.$disconnect())
  return prisma
}
