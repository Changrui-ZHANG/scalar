import type { PrismaClient } from '@prisma/client'

import type { PasswordHasher } from './password-hasher.service.ts'

export interface ConfiguredAdmin {
  readonly email: string | undefined
  readonly password: string | undefined
  readonly nodeEnv: string
}

export async function ensureConfiguredAdmin(
  prisma: PrismaClient,
  hasher: PasswordHasher,
  { email, password, nodeEnv }: ConfiguredAdmin,
): Promise<void> {
  // Ce mot de passe local n'a aucune longueur minimale : jamais sur un serveur public.
  if (nodeEnv === 'production' || !email || !password) {
    return
  }
  const account = {
    passwordHash: await hasher.hash(password),
    role: 'admin' as const,
  }
  const lowerEmail = email.toLowerCase()
  await prisma.user.upsert({
    where: { email: lowerEmail },
    create: { email: lowerEmail, ...account },
    update: account,
  })
}
