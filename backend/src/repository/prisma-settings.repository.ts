import type { PrismaClient } from '@prisma/client'

import type { AiProvider, Settings } from '../entity/settings.entity.ts'
import type { SettingsRepository } from './settings.repository.ts'

// La table n'a qu'une ligne (contrôle CHECK en base).
const SETTINGS_ID = 1

export class PrismaSettingsRepository implements SettingsRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async find(): Promise<Settings | null> {
    const row = await this.prisma.settings.findUnique({ where: { id: SETTINGS_ID } })
    if (!row) {
      return null
    }
    return {
      // Le contrôle CHECK de la base garantit l'une des deux valeurs.
      aiProvider: row.aiProvider as AiProvider,
      aiModel: row.aiModel,
      executionRateLimit: row.executionRateLimit,
      learnerCreationRateLimit: row.learnerCreationRateLimit,
      authAttemptsLimit: row.authAttemptsLimit,
      authIpAttemptsLimit: row.authIpAttemptsLimit,
      authAccountAttemptsLimit: row.authAccountAttemptsLimit,
    }
  }

  async save(settings: Settings): Promise<Settings> {
    await this.prisma.settings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...settings },
      update: settings,
    })
    return settings
  }
}
