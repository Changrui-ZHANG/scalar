import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { migrateTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import type { Settings } from '../../../../../backend/src/entity/settings.entity.ts'
import { PrismaSettingsRepository } from '../../../../../backend/src/repository/prisma-settings.repository.ts'
import type { SettingsRepository } from '../../../../../backend/src/repository/settings.repository.ts'
import { InMemorySettingsRepository } from '../../../../../backend/src/repository/settings.repository.ts'

// Vide la base : jamais DATABASE_URL, toujours la base de test.
const url = process.env.DATABASE_URL_TEST
const prisma = new PrismaClient({ datasourceUrl: url })

const BACKENDS: ReadonlyArray<readonly [string, () => SettingsRepository]> = url
  ? [
      ['mémoire', () => new InMemorySettingsRepository()],
      ['base', () => new PrismaSettingsRepository(prisma)],
    ]
  : [['mémoire', () => new InMemorySettingsRepository()]]

const SETTINGS: Settings = {
  aiProvider: 'openrouter',
  aiModel: 'openrouter/free',
  executionRateLimit: 30,
  learnerCreationRateLimit: 10,
  authAttemptsLimit: 10,
  authIpAttemptsLimit: 30,
  authAccountAttemptsLimit: 20,
}

beforeAll(async () => {
  if (url) {
    await migrateTestDatabase(prisma, url)
  }
}, 60_000)

beforeEach(async () => {
  if (url) {
    await prisma.$executeRawUnsafe('DELETE FROM settings')
  }
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe.each(BACKENDS)('dépôt des paramètres (%s)', (_name, open) => {
  it('ne trouve rien avant le premier enregistrement', async () => {
    expect(await open().find()).toBeNull()
  })

  it('enregistre, puis remplace la ligne unique', async () => {
    const settings = open()
    await settings.save(SETTINGS)
    await settings.save({ ...SETTINGS, aiProvider: 'anthropic', aiModel: 'claude-opus-5-5' })

    expect(await settings.find()).toEqual({
      ...SETTINGS,
      aiProvider: 'anthropic',
      aiModel: 'claude-opus-5-5',
    })
  })
})

describe.runIf(url)('table des paramètres', () => {
  it('refuse une seconde ligne et un fournisseur inconnu (contrôles CHECK)', async () => {
    const row = { ...SETTINGS, updatedAt: new Date() }
    await expect(prisma.settings.create({ data: { ...row, id: 2 } })).rejects.toThrow()
    await expect(
      prisma.settings.create({ data: { ...row, aiProvider: 'openai' } }),
    ).rejects.toThrow()
  })
})
