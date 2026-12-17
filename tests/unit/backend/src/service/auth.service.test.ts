import { createHash } from 'node:crypto'

import { Secret, TOTP } from 'otpauth'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fakeHasher, TEST_JWT_SECRET } from '../../../../fixtures/backend/auth.fixtures.ts'
import { MESSAGES, REFRESH_TOKEN_TTL_SECONDS } from '../../../../../backend/src/constants.ts'
import { InMemoryRefreshTokenRepository } from '../../../../../backend/src/repository/refresh-token.repository.ts'
import { InMemoryUserRepository } from '../../../../../backend/src/repository/user.repository.ts'
import type {
  LoginOutcome,
  RegisterOutcome,
  Session,
} from '../../../../../backend/src/service/auth.service.ts'
import {
  AuthService,
  parseCredentials,
  parseLoginCredentials,
} from '../../../../../backend/src/service/auth.service.ts'
import type { PasswordHasher } from '../../../../../backend/src/service/password-hasher.service.ts'
import { AccessTokenService } from '../../../../../backend/src/service/access-token.service.ts'

const ADA = { email: 'ada@example.org', password: 'correct horse' }

const sessionOf = (outcome: RegisterOutcome): Session => {
  if (outcome.status !== 'registered') {
    throw new Error(`inscription refusée : ${outcome.status}`)
  }
  return outcome.session
}

const loggedIn = (outcome: LoginOutcome): Session => {
  if (outcome.status !== 'logged-in') {
    throw new Error(`connexion refusée : ${outcome.status}`)
  }
  return outcome.session
}

// Le code qu'afficherait l'application d'authentification en ce moment.
const currentCode = (secret: string): string =>
  new TOTP({ secret: Secret.fromBase32(secret) }).generate()

describe('parseCredentials', () => {
  it('normalise l’email : espaces retirés, minuscules', () => {
    expect(parseCredentials({ email: '  Ada@Example.ORG ', password: 'correct horse' })).toEqual({
      ok: true,
      credentials: ADA,
    })
  })

  it.each([
    ['sans corps', undefined, MESSAGES.invalidEmail],
    ['email absent', { password: 'correct horse' }, MESSAGES.invalidEmail],
    ['email invalide', { email: 'ada', password: 'correct horse' }, MESSAGES.invalidEmail],
    ['email non texte', { email: 42, password: 'correct horse' }, MESSAGES.invalidEmail],
    ['mot de passe absent', { email: ADA.email }, MESSAGES.invalidPassword],
    ['mot de passe court', { email: ADA.email, password: '1234567' }, MESSAGES.invalidPassword],
    [
      'mot de passe trop long',
      { email: ADA.email, password: 'x'.repeat(129) },
      MESSAGES.invalidPassword,
    ],
    [
      'mot de passe de 8 espaces',
      { email: ADA.email, password: ' '.repeat(8) },
      MESSAGES.blankPassword,
    ],
    [
      'mot de passe de blancs',
      { email: ADA.email, password: ' \t \n    ' },
      MESSAGES.blankPassword,
    ],
  ])('refuse : %s', (_cas, body, error) => {
    expect(parseCredentials(body)).toEqual({ ok: false, error })
  })

  it('accepte un mot de passe de 8 à 128 caractères', () => {
    expect(parseCredentials({ email: ADA.email, password: 'x'.repeat(8) }).ok).toBe(true)
    expect(parseCredentials({ email: ADA.email, password: 'x'.repeat(128) }).ok).toBe(true)
  })

  it('garde les espaces d’un mot de passe qui n’est pas vide : rien n’est tronqué', () => {
    expect(parseCredentials({ email: ADA.email, password: '  pass word  ' })).toEqual({
      ok: true,
      credentials: { email: ADA.email, password: '  pass word  ' },
    })
  })
})

describe('parseLoginCredentials', () => {
  it('accepte un mot de passe court : la longueur minimale ne vaut qu’à l’inscription', () => {
    expect(parseLoginCredentials({ email: ' Test@Test.FR ', password: 'test' })).toEqual({
      ok: true,
      credentials: { email: 'test@test.fr', password: 'test' },
    })
  })

  it('accepte un identifiant qui n’est pas un email', () => {
    expect(parseLoginCredentials({ email: ' Test ', password: 'test' })).toEqual({
      ok: true,
      credentials: { email: 'test', password: 'test' },
    })
  })

  it.each([
    ['identifiant absent', { password: 'test' }, MESSAGES.invalidEmail],
    ['identifiant vide', { email: '   ', password: 'test' }, MESSAGES.invalidEmail],
    ['mot de passe absent', { email: ADA.email }, MESSAGES.invalidPassword],
    ['mot de passe vide', { email: ADA.email, password: '' }, MESSAGES.invalidPassword],
    [
      'mot de passe trop long',
      { email: ADA.email, password: 'x'.repeat(129) },
      MESSAGES.invalidPassword,
    ],
  ])('refuse : %s', (_cas, body, error) => {
    expect(parseLoginCredentials(body)).toEqual({ ok: false, error })
  })
})

describe('AuthService', () => {
  let users: InMemoryUserRepository
  let hasher: PasswordHasher
  let refreshTokens: InMemoryRefreshTokenRepository
  let clock: Date
  let auth: AuthService
  beforeEach(() => {
    users = new InMemoryUserRepository()
    hasher = { hash: vi.fn(fakeHasher.hash), verify: vi.fn(fakeHasher.verify) }
    refreshTokens = new InMemoryRefreshTokenRepository()
    clock = new Date('2026-11-07T10:00:00Z')
    auth = new AuthService(
      users,
      hasher,
      new AccessTokenService(TEST_JWT_SECRET, 900, () => clock),
      refreshTokens,
      () => clock,
    )
  })
  const later = (seconds: number) => {
    clock = new Date(clock.getTime() + seconds * 1000)
  }

  it('inscrit un apprenant, stocke le hash et ouvre une session', async () => {
    const session = sessionOf(await auth.register(ADA))

    expect(session.user).toEqual({
      id: expect.any(String),
      email: ADA.email,
      role: 'learner',
      twoFactorEnabled: false,
      createdAt: expect.any(Date),
    })
    expect((await users.findByEmail(ADA.email))?.passwordHash).toBe('hash:correct horse')
    expect(await auth.authenticate(session.token)).toEqual(session.user)
  })

  it('normalise l’email même sans passer par parseCredentials', async () => {
    const session = sessionOf(await auth.register({ ...ADA, email: '  Ada@Example.ORG ' }))

    expect(session.user.email).toBe(ADA.email)
    expect((await auth.register(ADA)).status).toBe('email-taken')
    expect(loggedIn(await auth.login({ ...ADA, email: ' ADA@example.org ' })).user).toEqual(
      session.user,
    )
  })

  it('ne renvoie jamais le hash du mot de passe', async () => {
    expect(JSON.stringify(await auth.register(ADA))).not.toContain('hash:')
  })

  describe('inscription depuis un apprenant anonyme', () => {
    it('garde son identifiant : sa progression devient celle du compte', async () => {
      const { id } = await users.createAnonymous()

      const session = sessionOf(await auth.register(ADA, id))

      expect(session.user.id).toBe(id)
      expect(await users.findById(id)).toMatchObject({
        email: ADA.email,
        passwordHash: 'hash:correct horse',
      })
    })

    it('refuse un identifiant inconnu, sans hacher le mot de passe', async () => {
      expect(await auth.register(ADA, '00000000-0000-4000-8000-000000000000')).toEqual({
        status: 'learner-not-found',
      })
      expect(hasher.hash).not.toHaveBeenCalled()
    })

    it('refuse un apprenant qui a déjà un compte', async () => {
      const { user } = sessionOf(await auth.register(ADA))

      expect(await auth.register({ ...ADA, email: 'autre@example.org' }, user.id)).toEqual({
        status: 'learner-already-registered',
      })
    })

    it('refuse un email déjà pris, et laisse l’apprenant anonyme', async () => {
      await auth.register(ADA)
      const { id } = await users.createAnonymous()

      expect(await auth.register(ADA, id)).toEqual({ status: 'email-taken' })
      expect((await users.findById(id))?.email).toBeNull()
    })
  })

  it('connecte avec le bon mot de passe', async () => {
    const { user } = sessionOf(await auth.register(ADA))

    expect(loggedIn(await auth.login(ADA)).user).toEqual(user)
  })

  it('refuse un mauvais mot de passe ou un email inconnu de la même façon', async () => {
    await auth.register(ADA)

    const invalid = { status: 'invalid-credentials' }
    expect(await auth.login({ ...ADA, password: 'mauvais mot de passe' })).toEqual(invalid)
    expect(await auth.login({ ...ADA, email: 'personne@example.org' })).toEqual(invalid)
  })

  it('vérifie quand même un hash pour un email inconnu, pour ne pas répondre plus vite', async () => {
    await auth.login({ ...ADA, email: 'personne@example.org' })
    await auth.login({ ...ADA, email: 'personne@example.org' })

    expect(hasher.verify).toHaveBeenCalledTimes(2)
    expect(hasher.hash).toHaveBeenCalledTimes(1)
  })

  it('refuse le jeton d’un compte qui n’existe plus', async () => {
    const other = new AuthService(
      new InMemoryUserRepository(),
      hasher,
      new AccessTokenService(TEST_JWT_SECRET, 900, () => clock),
      new InMemoryRefreshTokenRepository(),
    )
    const { token } = sessionOf(await other.register(ADA))

    expect(await auth.authenticate(token)).toBeNull()
  })

  it('refuse un jeton signé pour un apprenant resté anonyme', async () => {
    const { id } = await users.createAnonymous()
    const token = await new AccessTokenService(TEST_JWT_SECRET, 900, () => clock).sign(id, 0)

    expect(await auth.authenticate(token)).toBeNull()
  })

  it('la déconnexion révoque tous les jetons déjà émis', async () => {
    const first = sessionOf(await auth.register(ADA))
    const second = loggedIn(await auth.login(ADA))

    await auth.logout(first.user.id)

    expect(await auth.authenticate(first.token)).toBeNull()
    expect(await auth.authenticate(second.token)).toBeNull()
    expect(await auth.authenticate(loggedIn(await auth.login(ADA)).token)).not.toBeNull()
  })

  it('la déconnexion révoque aussi les jetons de rafraichissement', async () => {
    const { user, refreshToken } = sessionOf(await auth.register(ADA))

    await auth.logout(user.id)

    expect(await auth.refresh(refreshToken)).toBeNull()
  })

  describe('jeton de rafraichissement', () => {
    it('redonne un jeton d’accès une fois le premier expiré', async () => {
      const { user, token, refreshToken } = sessionOf(await auth.register(ADA))

      later(900)
      expect(await auth.authenticate(token)).toBeNull()

      const refreshed = await auth.refresh(refreshToken)
      expect(refreshed?.user).toEqual(user)
      expect(await auth.authenticate(refreshed!.token)).toEqual(user)
    })

    it('refuse un jeton inconnu', async () => {
      await auth.register(ADA)

      expect(await auth.refresh('pas-un-jeton')).toBeNull()
    })

    it('expire sept jours après la connexion, même utilisé entre-temps', async () => {
      const { refreshToken } = sessionOf(await auth.register(ADA))

      later(REFRESH_TOKEN_TTL_SECONDS - 1)
      expect(await auth.refresh(refreshToken)).not.toBeNull()

      later(1)
      expect(await auth.refresh(refreshToken)).toBeNull()
    })

    it('n’est stocké que par son empreinte SHA-256', async () => {
      const create = vi.spyOn(refreshTokens, 'create')

      const { user, refreshToken } = sessionOf(await auth.register(ADA))

      const sha256 = createHash('sha256').update(refreshToken).digest('hex')
      expect(create).toHaveBeenCalledWith(user.id, sha256, expect.any(Date))
      expect(JSON.stringify(create.mock.calls)).not.toContain(refreshToken)
    })
  })

  describe('double authentification', () => {
    // Inscrit Ada et active sa 2FA ; renvoie son secret.
    const withTotp = async (): Promise<string> => {
      const { user } = sessionOf(await auth.register(ADA))
      const setup = (await auth.startTotpSetup(user.id))!
      expect(await auth.enableTotp(user.id, currentCode(setup.secret))).toBe('enabled')
      return setup.secret
    }

    it('donne un secret et un QR code, sans activer la 2FA tant qu’aucun code n’est validé', async () => {
      const { user } = sessionOf(await auth.register(ADA))

      const setup = await auth.startTotpSetup(user.id)

      expect(setup?.uri).toContain('otpauth://totp/Scalar:')
      expect(setup?.qrCode).toMatch(/^data:image\/png;base64,/)
      expect(loggedIn(await auth.login(ADA)).user.twoFactorEnabled).toBe(false)
    })

    it('refuse l’activation avec un mauvais code, ou sans QR code demandé', async () => {
      const { user } = sessionOf(await auth.register(ADA))
      expect(await auth.enableTotp(user.id, '123456')).toBe('not-started')

      const setup = (await auth.startTotpSetup(user.id))!
      const wrongCode = currentCode(setup.secret) === '000000' ? '111111' : '000000'

      expect(await auth.enableTotp(user.id, wrongCode)).toBe('invalid-code')
    })

    it('une fois active, la connexion demande le code puis le vérifie', async () => {
      const secret = await withTotp()

      expect(await auth.login(ADA)).toEqual({ status: 'code-required' })
      expect(
        await auth.login({ ...ADA, code: '000000' === currentCode(secret) ? '111111' : '000000' }),
      ).toEqual({
        status: 'invalid-code',
      })
      const session = loggedIn(await auth.login({ ...ADA, code: currentCode(secret) }))
      expect(session.user.twoFactorEnabled).toBe(true)
    })

    it('ne demande pas le code si le mot de passe est faux', async () => {
      await withTotp()

      expect(await auth.login({ ...ADA, password: 'mauvais mot de passe' })).toEqual({
        status: 'invalid-credentials',
      })
    })

    it('refuse un second QR code quand la 2FA est déjà active', async () => {
      await withTotp()
      const user = (await users.findByEmail(ADA.email))!

      expect(await auth.startTotpSetup(user.id)).toBeNull()
    })

    it('se désactive avec un code juste, et la connexion redevient simple', async () => {
      const secret = await withTotp()
      const user = (await users.findByEmail(ADA.email))!

      expect(await auth.disableTotp(user.id, currentCode(secret))).toBe('disabled')
      expect(await auth.disableTotp(user.id, currentCode(secret))).toBe('not-enabled')
      expect(loggedIn(await auth.login(ADA)).user.twoFactorEnabled).toBe(false)
    })
  })
})
