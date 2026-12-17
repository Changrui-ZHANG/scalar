import { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { migrateTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { PrismaRefreshTokenRepository } from '../../../../../backend/src/repository/prisma-refresh-token.repository.ts'
import type { RefreshTokenRepository } from '../../../../../backend/src/repository/refresh-token.repository.ts'
import { InMemoryRefreshTokenRepository } from '../../../../../backend/src/repository/refresh-token.repository.ts'

// Vide la base : jamais DATABASE_URL, toujours la base de test.
const url = process.env.DATABASE_URL_TEST
const prisma = new PrismaClient({ datasourceUrl: url })

const BACKENDS: ReadonlyArray<readonly [string, () => RefreshTokenRepository]> = url
  ? [
      ['mémoire', () => new InMemoryRefreshTokenRepository()],
      ['base', () => new PrismaRefreshTokenRepository(prisma)],
    ]
  : [['mémoire', () => new InMemoryRefreshTokenRepository()]]

// Les comptes n'existent qu'en base : en memoire, n'importe quel uuid convient.
const newUser = async (email: string): Promise<string> =>
  url ? (await prisma.user.create({ data: { email, passwordHash: 'x' } })).id : crypto.randomUUID()

const NOW = new Date('2026-12-17T12:00:00Z')
const LATER = new Date('2026-12-24T12:00:00Z')

beforeAll(async () => {
  if (url) {
    await migrateTestDatabase(prisma, url)
  }
}, 60_000)

beforeEach(async () => {
  if (url) {
    await prisma.$executeRawUnsafe('DELETE FROM refresh_tokens')
    await prisma.$executeRawUnsafe('DELETE FROM users')
  }
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe.each(BACKENDS)('dépôt des jetons de rafraîchissement (%s)', (_name, open) => {
  let refreshTokens: RefreshTokenRepository
  beforeEach(() => {
    refreshTokens = open()
  })

  it('retrouve le compte d’une empreinte valide, rien pour une empreinte inconnue', async () => {
    const userId = await newUser('ada@example.com')
    await refreshTokens.create(userId, 'empreinte-a', LATER)

    expect(await refreshTokens.findUserId('empreinte-a', NOW)).toBe(userId)
    expect(await refreshTokens.findUserId('empreinte-b', NOW)).toBeNull()
  })

  it('ignore puis supprime un jeton expiré', async () => {
    const userId = await newUser('ada@example.com')
    await refreshTokens.create(userId, 'empreinte-a', NOW)
    await refreshTokens.create(userId, 'empreinte-b', LATER)

    expect(await refreshTokens.findUserId('empreinte-a', NOW)).toBeNull()

    await refreshTokens.deleteExpired(NOW)
    // Meme en remontant le temps, le jeton expire n'existe plus.
    expect(await refreshTokens.findUserId('empreinte-a', new Date(0))).toBeNull()
    expect(await refreshTokens.findUserId('empreinte-b', NOW)).toBe(userId)
  })

  it('supprime tous les jetons d’un compte, et seulement les siens', async () => {
    const ada = await newUser('ada@example.com')
    const grace = await newUser('grace@example.com')
    await refreshTokens.create(ada, 'ada-1', LATER)
    await refreshTokens.create(ada, 'ada-2', LATER)
    await refreshTokens.create(grace, 'grace-1', LATER)

    await refreshTokens.deleteForUser(ada)

    expect(await refreshTokens.findUserId('ada-1', NOW)).toBeNull()
    expect(await refreshTokens.findUserId('ada-2', NOW)).toBeNull()
    expect(await refreshTokens.findUserId('grace-1', NOW)).toBe(grace)
  })
})

describe.runIf(url)('table des jetons de rafraîchissement', () => {
  it('refuse une empreinte en double et disparaît avec son compte', async () => {
    const userId = await newUser('ada@example.com')
    const refreshTokens = new PrismaRefreshTokenRepository(prisma)
    await refreshTokens.create(userId, 'empreinte-a', LATER)

    await expect(refreshTokens.create(userId, 'empreinte-a', LATER)).rejects.toThrow()

    await prisma.user.delete({ where: { id: userId } })
    expect(await prisma.refreshToken.count()).toBe(0)
  })
})
