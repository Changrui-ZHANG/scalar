import { beforeEach, describe, expect, it } from 'vitest'

import { fakeHasher } from '../../../../fixtures/backend/auth.fixtures.ts'
import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { ensureConfiguredAdmin } from '../../../../../backend/src/services/configured-admin.service.ts'

const LOCAL = { email: 'test@test.fr', password: 'test', nodeEnv: 'development' }

const prisma = useTestDatabase()
const findByEmail = (email: string) => prisma.user.findUnique({ where: { email } })

describe('ensureConfiguredAdmin', () => {
  beforeEach(async () => {
    await resetDatabase(prisma, {})
  })

  it('crée le compte admin de l’environnement, mot de passe haché', async () => {
    await ensureConfiguredAdmin(prisma, fakeHasher, LOCAL)

    expect(await findByEmail('test@test.fr')).toMatchObject({
      role: 'admin',
      passwordHash: 'hash:test',
    })
  })

  it('écrit l’email en minuscules et promeut un compte existant', async () => {
    await prisma.user.create({ data: { email: 'test@test.fr', passwordHash: 'x' } })

    await ensureConfiguredAdmin(prisma, fakeHasher, { ...LOCAL, email: 'Test@Test.FR' })

    expect(await prisma.user.findMany()).toMatchObject([
      { email: 'test@test.fr', role: 'admin', passwordHash: 'hash:test' },
    ])
  })

  it('applique un mot de passe changé dans l’environnement au redémarrage', async () => {
    await ensureConfiguredAdmin(prisma, fakeHasher, LOCAL)

    await ensureConfiguredAdmin(prisma, fakeHasher, { ...LOCAL, password: 'autre' })

    expect((await findByEmail('test@test.fr'))?.passwordHash).toBe('hash:autre')
  })

  it.each([
    ['sans email', { ...LOCAL, email: undefined }],
    ['sans mot de passe', { ...LOCAL, password: undefined }],
    ['en production', { ...LOCAL, nodeEnv: 'production' }],
  ])('ne crée aucun compte %s', async (_cas, settings) => {
    await ensureConfiguredAdmin(prisma, fakeHasher, settings)

    expect(await findByEmail('test@test.fr')).toBeNull()
  })
})
