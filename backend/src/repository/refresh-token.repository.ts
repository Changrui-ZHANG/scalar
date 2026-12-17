/** Jetons de rafraichissement, connus seulement par leur empreinte SHA-256 : jamais le jeton lui-meme. */
export interface RefreshTokenRepository {
  create(userId: string, tokenHash: string, expiresAt: Date): Promise<void>
  /** Null si l'empreinte est inconnue ou si le jeton a expire a `now`. */
  findUserId(tokenHash: string, now: Date): Promise<string | null>
  /** Deconnexion : plus aucun appareil ne peut obtenir de jeton d'acces. */
  deleteForUser(userId: string): Promise<void>
  deleteExpired(now: Date): Promise<void>
}

interface StoredRefreshToken {
  readonly userId: string
  readonly expiresAt: Date
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  private tokens: ReadonlyMap<string, StoredRefreshToken> = new Map()

  async create(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.tokens = new Map(this.tokens).set(tokenHash, { userId, expiresAt })
  }

  async findUserId(tokenHash: string, now: Date): Promise<string | null> {
    const token = this.tokens.get(tokenHash)
    return token && token.expiresAt > now ? token.userId : null
  }

  async deleteForUser(userId: string): Promise<void> {
    this.keep((token) => token.userId !== userId)
  }

  async deleteExpired(now: Date): Promise<void> {
    this.keep((token) => token.expiresAt > now)
  }

  private keep(predicate: (token: StoredRefreshToken) => boolean): void {
    this.tokens = new Map([...this.tokens].filter(([, token]) => predicate(token)))
  }
}
