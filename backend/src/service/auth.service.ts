import { createHash, randomBytes } from 'node:crypto'

import type { UserRole } from '@scalar/shared/enums'
import { z } from 'zod'

import {
  MESSAGES,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../constants.ts'
import type { User } from '../entity/user.entity.ts'
import type { RefreshTokenRepository } from '../repository/refresh-token.repository.ts'
import type { UserRepository } from '../repository/user.repository.ts'
import type { PasswordHasher } from './password-hasher.service.ts'
import type { AccessTokenService } from './access-token.service.ts'
import type { TotpSetup } from './totp.ts'
import { createTotpSecret, isValidTotpCode, totpSetup } from './totp.ts'

export interface Credentials {
  readonly email: string
  readonly password: string
  /** Code de l'application d'authentification, demande a la connexion quand la 2FA est active. */
  readonly code?: string
}

export interface PublicUser {
  readonly id: string
  readonly email: string
  readonly role: UserRole
  readonly twoFactorEnabled: boolean
  readonly createdAt: Date
}

export interface IssuedTokens {
  readonly user: PublicUser
  /** Jeton d'acces (JWT), court. */
  readonly token: string
  /** Jeton de rafraichissement, opaque : il redonne un jeton d'acces sans mot de passe. */
  readonly refreshToken: string
}

/** Un nouveau jeton d'acces, obtenu avec le jeton de rafraichissement. */
export interface RefreshedAccess {
  readonly user: PublicUser
  readonly token: string
}

export type RegisterOutcome =
  | { readonly status: 'registered'; readonly issued: IssuedTokens }
  | { readonly status: 'email-taken' }
  | { readonly status: 'learner-not-found' }
  | { readonly status: 'learner-already-registered' }

export type LoginOutcome =
  | { readonly status: 'logged-in'; readonly issued: IssuedTokens }
  | { readonly status: 'invalid-credentials' }
  /** Mot de passe juste, mais la 2FA est active et le code manque. */
  | { readonly status: 'code-required' }
  | { readonly status: 'invalid-code' }

export type EnableTotpOutcome = 'enabled' | 'not-started' | 'already-enabled' | 'invalid-code'
export type DisableTotpOutcome = 'disabled' | 'not-enabled' | 'invalid-code'

const totpCodeSchema = z
  .string(MESSAGES.invalidTotpCode)
  .trim()
  .regex(/^[0-9]{6}$/, MESSAGES.invalidTotpCode)

const credentialsSchema = z.object({
  email: z
    .string(MESSAGES.invalidEmail)
    .trim()
    .toLowerCase()
    .pipe(z.email(MESSAGES.invalidEmail).max(254)),
  password: z
    .string(MESSAGES.invalidPassword)
    .min(PASSWORD_MIN_LENGTH, MESSAGES.invalidPassword)
    .max(PASSWORD_MAX_LENGTH, MESSAGES.invalidPassword)
    // Contrôle seul, sans trim : un mot de passe normal garde ses espaces.
    .refine((password) => password.trim() !== '', MESSAGES.blankPassword),
})

const loginSchema = z.object({
  email: z
    .string(MESSAGES.invalidEmail)
    .trim()
    .toLowerCase()
    .min(1, MESSAGES.invalidEmail)
    .max(254, MESSAGES.invalidEmail),
  password: z
    .string(MESSAGES.invalidPassword)
    .min(1, MESSAGES.invalidPassword)
    .max(PASSWORD_MAX_LENGTH, MESSAGES.invalidPassword),
  code: totpCodeSchema.optional(),
})

type ParsedCredentials = { ok: true; credentials: Credentials } | { ok: false; error: string }

function parseWith(schema: z.ZodType<Credentials>, body: unknown): ParsedCredentials {
  const parsed = schema.safeParse(body ?? {})
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? MESSAGES.invalidRequest }
  }
  return { ok: true, credentials: parsed.data }
}

export const parseCredentials = (body: unknown): ParsedCredentials =>
  parseWith(credentialsSchema, body)

export const parseLoginCredentials = (body: unknown): ParsedCredentials =>
  parseWith(loginSchema, body)

export function parseTotpCode(
  body: unknown,
): { ok: true; code: string } | { ok: false; error: string } {
  const parsed = z.object({ code: totpCodeSchema }).safeParse(body ?? {})
  if (!parsed.success) {
    return { ok: false, error: MESSAGES.invalidTotpCode }
  }
  return { ok: true, code: parsed.data.code }
}

const normalizeEmail = (email: string): string => email.trim().toLowerCase()

// 32 octets aleatoires : impossible a deviner, donc inutile de le signer.
const createRefreshToken = (): string => randomBytes(32).toString('base64url')

// Seule l'empreinte va en base : une fuite de la table ne donne aucun jeton utilisable.
const hashRefreshToken = (token: string): string => createHash('sha256').update(token).digest('hex')

// Seul appel sur un compte inscrit : email n'y est jamais nul.
const toPublicUser = ({ id, email, role, totpEnabled, createdAt }: User): PublicUser => ({
  id,
  email: email ?? '',
  role,
  twoFactorEnabled: totpEnabled,
  createdAt,
})

export class AuthService {
  private readonly users: UserRepository
  private readonly hasher: PasswordHasher
  private readonly tokens: AccessTokenService
  private readonly refreshTokens: RefreshTokenRepository
  private readonly now: () => Date
  private decoyHash: Promise<string> | null = null

  constructor(
    users: UserRepository,
    hasher: PasswordHasher,
    tokens: AccessTokenService,
    refreshTokens: RefreshTokenRepository,
    now: () => Date = () => new Date(),
  ) {
    this.users = users
    this.hasher = hasher
    this.tokens = tokens
    this.refreshTokens = refreshTokens
    this.now = now
  }

  /** Avec `learnerId`, reprend cet apprenant anonyme : sa progression devient celle du compte. */
  async register({ email, password }: Credentials, learnerId?: string): Promise<RegisterOutcome> {
    const account = async () => ({
      email: normalizeEmail(email),
      passwordHash: await this.hasher.hash(password),
    })
    if (learnerId === undefined) {
      const user = await this.users.create(await account())
      return user
        ? { status: 'registered', issued: await this.issueTokens(user) }
        : { status: 'email-taken' }
    }
    const learner = await this.users.findById(learnerId)
    if (!learner) {
      return { status: 'learner-not-found' }
    }
    if (learner.email !== null) {
      return { status: 'learner-already-registered' }
    }
    const claim = await this.users.claimAnonymous(learnerId, await account())
    switch (claim.status) {
      case 'claimed':
        return { status: 'registered', issued: await this.issueTokens(claim.user) }
      case 'email-taken':
        return claim
      default:
        // Inscrit entre la lecture et la reprise, par une requete concurrente.
        return { status: 'learner-already-registered' }
    }
  }

  /** `invalid-credentials` si l'email ou le mot de passe est faux, sans dire lequel. */
  async login({ email, password, code }: Credentials): Promise<LoginOutcome> {
    const user = await this.users.findByEmail(normalizeEmail(email))
    // Pas de hash : email inconnu (un anonyme n'a jamais d'email, donc jamais trouve ici).
    if (!user?.passwordHash) {
      // Meme cout qu'un vrai essai : sinon le temps de reponse revele quels emails ont un compte.
      this.decoyHash ??= this.hasher.hash('mot de passe leurre')
      await this.hasher.verify(await this.decoyHash, password)
      return { status: 'invalid-credentials' }
    }
    const passwordIsValid = await this.hasher.verify(user.passwordHash, password)
    if (!passwordIsValid) {
      return { status: 'invalid-credentials' }
    }
    // Le code n'est demande qu'apres un mot de passe juste : sinon on revelerait quels comptes ont la 2FA.
    if (user.totpEnabled && user.totpSecret !== null) {
      if (code === undefined) {
        return { status: 'code-required' }
      }
      if (!isValidTotpCode(user.totpSecret, code)) {
        return { status: 'invalid-code' }
      }
    }
    return { status: 'logged-in', issued: await this.issueTokens(user) }
  }

  /**
   * Premiere etape de la 2FA : un nouveau secret, enregistre mais pas encore actif,
   * et le QR code a scanner. Null si la 2FA est deja active.
   */
  async startTotpSetup(userId: string): Promise<TotpSetup | null> {
    const user = await this.users.findById(userId)
    if (!user || user.email === null || user.totpEnabled) {
      return null
    }
    const secret = createTotpSecret()
    await this.users.updateTotp(user.id, secret, false)
    return totpSetup(secret, user.email)
  }

  /** Seconde etape : un code juste prouve que l'application a bien enregistre le secret. */
  async enableTotp(userId: string, code: string): Promise<EnableTotpOutcome> {
    const user = await this.users.findById(userId)
    if (!user) {
      return 'not-started'
    }
    if (user.totpEnabled) {
      return 'already-enabled'
    }
    if (user.totpSecret === null) {
      return 'not-started'
    }
    if (!isValidTotpCode(user.totpSecret, code)) {
      return 'invalid-code'
    }
    await this.users.updateTotp(user.id, user.totpSecret, true)
    return 'enabled'
  }

  /** Retire la 2FA ; il faut un code juste, pour qu'une session volee ne suffise pas. */
  async disableTotp(userId: string, code: string): Promise<DisableTotpOutcome> {
    const user = await this.users.findById(userId)
    if (!user || !user.totpEnabled || user.totpSecret === null) {
      return 'not-enabled'
    }
    if (!isValidTotpCode(user.totpSecret, code)) {
      return 'invalid-code'
    }
    await this.users.updateTotp(user.id, null, false)
    return 'disabled'
  }

  /** Null si le jeton d'acces est invalide, expire, ou revoque depuis son emission. */
  async authenticate(token: string): Promise<PublicUser | null> {
    const claims = await this.tokens.verify(token)
    if (!claims) {
      return null
    }
    const user = await this.users.findById(claims.userId)
    // Version differente : une deconnexion a eu lieu depuis l'emission du jeton.
    if (!user || user.email === null || user.tokenVersion !== claims.tokenVersion) {
      return null
    }
    return toPublicUser(user)
  }

  /**
   * Un nouveau jeton d'acces pour un jeton de rafraichissement valide, sinon null.
   * Le jeton de rafraichissement n'est pas remplace a chaque usage : des requetes SSR
   * paralleles qui rafraichissent en meme temps ne se deconnectent pas l'une l'autre.
   */
  async refresh(refreshToken: string): Promise<RefreshedAccess | null> {
    const userId = await this.refreshTokens.findUserId(hashRefreshToken(refreshToken), this.now())
    if (userId === null) {
      return null
    }
    const user = await this.users.findById(userId)
    if (!user || user.email === null) {
      return null
    }
    return { user: toPublicUser(user), token: await this.tokens.sign(user.id, user.tokenVersion) }
  }

  /** Revoque tous les jetons de l'utilisateur (acces et rafraichissement), sur tous ses appareils. */
  async logout(userId: string): Promise<void> {
    await this.users.incrementTokenVersion(userId)
    await this.refreshTokens.deleteForUser(userId)
  }

  private async issueTokens(user: User): Promise<IssuedTokens> {
    const now = this.now()
    const refreshToken = createRefreshToken()
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000)
    // A chaque connexion, on en profite pour retirer les jetons expires.
    await this.refreshTokens.deleteExpired(now)
    await this.refreshTokens.create(user.id, hashRefreshToken(refreshToken), expiresAt)
    return {
      user: toPublicUser(user),
      token: await this.tokens.sign(user.id, user.tokenVersion),
      refreshToken,
    }
  }
}
