import { createHash } from 'node:crypto'

import { Secret, TOTP } from 'otpauth'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fakeHasher, TEST_JWT_SECRET } from '../../../../fixtures/backend/auth.fixtures.ts'
import { resetDatabase, useTestDatabase } from '../../../../fixtures/backend/database.fixtures.ts'
import { REFRESH_TOKEN_TTL_SECONDS } from '../../../../../backend/src/constants.ts'
import type {
  LoginOutcome,
  RegisterOutcome,
  IssuedTokens,
} from '../../../../../backend/src/services/auth.service.ts'
import { AuthService } from '../../../../../backend/src/services/auth.service.ts'
import type { PasswordHasher } from '../../../../../backend/src/services/password-hasher.service.ts'
import { AccessTokenService } from '../../../../../backend/src/services/access-token.service.ts'

const ADA = { email: 'ada@example.org', password: 'correct horse' }
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

const issuedOf = (outcome: RegisterOutcome): IssuedTokens => {
  if (outcome.status !== 'registered') {
    throw new Error(`inscription refusée : ${outcome.status}`)
  }
  return outcome.issued
}

const loggedIn = (outcome: LoginOutcome): IssuedTokens => {
  if (outcome.status !== 'logged-in') {
    throw new Error(`connexion refusée : ${outcome.status}`)
  }
  return outcome.issued
}

// Le code qu'afficherait l'application d'authentification en ce moment.
const currentCode = (secret: string): string =>
  new TOTP({ secret: Secret.fromBase32(secret) }).generate()

const prisma = useTestDatabase()
const users = {
  createAnonymous: () => prisma.user.create({ data: {} }),
  findById: (id: string) => prisma.user.findUnique({ where: { id } }),
  findByEmail: (email: string) => prisma.user.findUnique({ where: { email } }),
}

describe('AuthService', () => {
  let hasher: PasswordHasher
  let clock: Date
  let auth: AuthService
  beforeEach(async () => {
    await resetDatabase(prisma, {})
    hasher = { hash: vi.fn(fakeHasher.hash), verify: vi.fn(fakeHasher.verify) }
    clock = new Date('2026-11-07T10:00:00Z')
    auth = new AuthService(
      prisma,
      hasher,
      new AccessTokenService(TEST_JWT_SECRET, 900, () => clock),
      () => clock,
    )
  })
  const later = (seconds: number) => {
    clock = new Date(clock.getTime() + seconds * 1000)
  }

  it('inscrit un apprenant, stocke le hash et ouvre une session', async () => {
    const issued = issuedOf(await auth.register(ADA))

    expect(issued.user).toEqual({
      id: expect.any(String),
      email: ADA.email,
      role: 'learner',
      twoFactorEnabled: false,
      createdAt: expect.any(Date),
    })
    expect((await users.findByEmail(ADA.email))?.passwordHash).toBe('hash:correct horse')
    expect(await auth.authenticate(issued.token)).toEqual(issued.user)
  })

  it('normalise l’email même sans passer par parseCredentials', async () => {
    const issued = issuedOf(await auth.register({ ...ADA, email: '  Ada@Example.ORG ' }))

    expect(issued.user.email).toBe(ADA.email)
    expect((await auth.register(ADA)).status).toBe('email-taken')
    expect(loggedIn(await auth.login({ ...ADA, email: ' ADA@example.org ' })).user).toEqual(
      issued.user,
    )
  })

  it('ne renvoie jamais le hash du mot de passe', async () => {
    expect(JSON.stringify(await auth.register(ADA))).not.toContain('hash:')
  })

  describe('inscription depuis un apprenant anonyme', () => {
    it('garde son identifiant : sa progression devient celle du compte', async () => {
      const { id } = await users.createAnonymous()

      const issued = issuedOf(await auth.register(ADA, id))

      expect(issued.user.id).toBe(id)
      expect(await users.findById(id)).toMatchObject({
        email: ADA.email,
        passwordHash: 'hash:correct horse',
      })
    })

    it('refuse un identifiant inconnu ou mal formé, sans hacher le mot de passe', async () => {
      expect(await auth.register(ADA, UNKNOWN_ID)).toEqual({ status: 'learner-not-found' })
      expect(await auth.register(ADA, 'pas-un-uuid')).toEqual({ status: 'learner-not-found' })
      expect(hasher.hash).not.toHaveBeenCalled()
    })

    it('refuse un email déjà pris quelle que soit sa casse', async () => {
      await auth.register(ADA)
      const { id } = await users.createAnonymous()

      expect(await auth.register({ ...ADA, email: 'ADA@Example.org' }, id)).toEqual({
        status: 'email-taken',
      })
    })

    it('ne reprend qu’une fois le même apprenant, même en deux requêtes simultanées', async () => {
      const { id } = await users.createAnonymous()

      const outcomes = await Promise.all([
        auth.register(ADA, id),
        auth.register({ ...ADA, email: 'grace@example.org' }, id),
      ])

      expect(outcomes.map((o) => o.status).sort()).toEqual([
        'learner-already-registered',
        'registered',
      ])
      expect(await prisma.user.count()).toBe(1)
    })

    it('refuse un apprenant qui a déjà un compte', async () => {
      const { user } = issuedOf(await auth.register(ADA))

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
    const { user } = issuedOf(await auth.register(ADA))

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
    const { user, token } = issuedOf(await auth.register(ADA))
    await prisma.user.delete({ where: { id: user.id } })

    expect(await auth.authenticate(token)).toBeNull()
    // Ses jetons de rafraichissement disparaissent avec lui.
    expect(await prisma.refreshToken.count()).toBe(0)
  })

  it('refuse un jeton signé pour un apprenant resté anonyme', async () => {
    const { id } = await users.createAnonymous()
    const token = await new AccessTokenService(TEST_JWT_SECRET, 900, () => clock).sign(id, 0)

    expect(await auth.authenticate(token)).toBeNull()
  })

  it('la déconnexion révoque tous les jetons déjà émis', async () => {
    const first = issuedOf(await auth.register(ADA))
    const second = loggedIn(await auth.login(ADA))

    await auth.logout(first.user.id)

    expect(await auth.authenticate(first.token)).toBeNull()
    expect(await auth.authenticate(second.token)).toBeNull()
    expect(await auth.authenticate(loggedIn(await auth.login(ADA)).token)).not.toBeNull()
  })

  it('la déconnexion révoque aussi les jetons de rafraichissement, ceux du compte seulement', async () => {
    const { user, refreshToken } = issuedOf(await auth.register(ADA))
    const grace = issuedOf(await auth.register({ ...ADA, email: 'grace@example.org' }))

    await auth.logout(user.id)

    expect(await auth.refresh(refreshToken)).toBeNull()
    expect(await auth.refresh(grace.refreshToken)).not.toBeNull()
  })

  it('ignore la déconnexion d’un identifiant inconnu ou mal formé', async () => {
    await expect(auth.logout(UNKNOWN_ID)).resolves.toBeUndefined()
    await expect(auth.logout('pas-un-uuid')).resolves.toBeUndefined()
  })

  describe('jeton de rafraichissement', () => {
    it('redonne un jeton d’accès une fois le premier expiré', async () => {
      const { user, token, refreshToken } = issuedOf(await auth.register(ADA))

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
      const { refreshToken } = issuedOf(await auth.register(ADA))

      later(REFRESH_TOKEN_TTL_SECONDS - 1)
      expect(await auth.refresh(refreshToken)).not.toBeNull()

      later(1)
      expect(await auth.refresh(refreshToken)).toBeNull()
    })

    it('retire les jetons expirés à la connexion suivante', async () => {
      const { refreshToken } = issuedOf(await auth.register(ADA))

      later(REFRESH_TOKEN_TTL_SECONDS)
      const next = loggedIn(await auth.login(ADA))

      expect(await prisma.refreshToken.count()).toBe(1)
      // Meme en remontant le temps, le jeton expire n'existe plus.
      clock = new Date(0)
      expect(await auth.refresh(refreshToken)).toBeNull()
      expect(await auth.refresh(next.refreshToken)).not.toBeNull()
    })

    it('n’est stocké que par son empreinte SHA-256', async () => {
      const { user, refreshToken } = issuedOf(await auth.register(ADA))

      const sha256 = createHash('sha256').update(refreshToken).digest('hex')
      const rows = await prisma.refreshToken.findMany()
      expect(rows).toMatchObject([{ userId: user.id, tokenHash: sha256 }])
      expect(JSON.stringify(rows)).not.toContain(refreshToken)
    })

    it('la table refuse une empreinte en double', async () => {
      const { user } = issuedOf(await auth.register(ADA))
      const { tokenHash, expiresAt } = (await prisma.refreshToken.findFirst())!

      await expect(
        prisma.refreshToken.create({ data: { userId: user.id, tokenHash, expiresAt } }),
      ).rejects.toThrow()
    })
  })

  describe('double authentification', () => {
    // Inscrit Ada et active sa 2FA ; renvoie son secret.
    const withTotp = async (): Promise<string> => {
      const { user } = issuedOf(await auth.register(ADA))
      const setup = (await auth.startTotpSetup(user.id))!
      expect(await auth.enableTotp(user.id, currentCode(setup.secret))).toBe('enabled')
      return setup.secret
    }

    it('donne un secret et un QR code, sans activer la 2FA tant qu’aucun code n’est validé', async () => {
      const { user } = issuedOf(await auth.register(ADA))

      expect(await auth.startTotpSetup('pas-un-uuid')).toBeNull()
      const setup = await auth.startTotpSetup(user.id)

      expect(setup?.uri).toContain('otpauth://totp/Scalar:')
      expect(setup?.qrCode).toMatch(/^data:image\/png;base64,/)
      expect(loggedIn(await auth.login(ADA)).user.twoFactorEnabled).toBe(false)
    })

    it('refuse l’activation avec un mauvais code, ou sans QR code demandé', async () => {
      const { user } = issuedOf(await auth.register(ADA))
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
      const issued = loggedIn(await auth.login({ ...ADA, code: currentCode(secret) }))
      expect(issued.user.twoFactorEnabled).toBe(true)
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
