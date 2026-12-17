import type { PrismaClient } from '@prisma/client'

import type { RefreshTokenRepository } from './refresh-token.repository.ts'

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async create(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.refreshToken.create({ data: { userId, tokenHash, expiresAt } })
  }

  async findUserId(tokenHash: string, now: Date): Promise<string | null> {
    const row = await this.prisma.refreshToken.findFirst({
      where: { tokenHash, expiresAt: { gt: now } },
      select: { userId: true },
    })
    return row?.userId ?? null
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { userId } })
  }

  async deleteExpired(now: Date): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lte: now } } })
  }
}
