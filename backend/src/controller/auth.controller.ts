import { Router } from 'express'
import type { Request, Response } from 'express'

import { LEARNER_HEADER, MESSAGES, REFRESH_TOKEN_TTL_SECONDS } from '../constants.ts'
import type { AuthAttemptsLimits } from '../http/auth-rate-limit.ts'
import { authRateLimit } from '../http/auth-rate-limit.ts'
import { badRequest, fail, notFound, ok } from '../http/envelope.ts'
import { contentUnavailable } from '../http/errors.ts'
import type { SessionSettings } from '../http/require-auth.ts'
import { currentUser, requireAuth, sessionUserOf } from '../http/require-auth.ts'
import { clearAuthCookies, setRefreshCookie, setAccessCookie } from '../http/auth-cookie.ts'
import { logger } from '../logger.ts'
import type { Session } from '../service/auth.service.ts'
import { parseCredentials, parseLoginCredentials, parseTotpCode } from '../service/auth.service.ts'
import type { LearnerService } from '../service/learner.service.ts'

export class AuthController {
  private readonly settings: SessionSettings
  private readonly learners: LearnerService
  private readonly attemptsLimits: AuthAttemptsLimits

  constructor(
    settings: SessionSettings,
    learners: LearnerService,
    attemptsLimits: AuthAttemptsLimits,
  ) {
    this.settings = settings
    this.learners = learners
    this.attemptsLimits = attemptsLimits
  }

  async register(req: Request, res: Response) {
    const parsed = parseCredentials(req.body)
    if (!parsed.ok) {
      badRequest(res, parsed.error)
      return
    }
    try {
      const outcome = await this.settings.auth.register(parsed.credentials, req.get(LEARNER_HEADER))
      switch (outcome.status) {
        case 'email-taken':
          fail(res, 409, MESSAGES.emailTaken)
          return
        case 'learner-already-registered':
          fail(res, 409, MESSAGES.learnerAlreadyRegistered)
          return
        case 'learner-not-found':
          notFound(res, MESSAGES.learnerNotFound)
          return
        default:
          this.open(res, outcome.session)
          res.status(201)
          ok(res, outcome.session.user)
      }
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  async login(req: Request, res: Response) {
    const parsed = parseLoginCredentials(req.body)
    if (!parsed.ok) {
      badRequest(res, parsed.error)
      return
    }
    try {
      const outcome = await this.settings.auth.login(parsed.credentials)
      switch (outcome.status) {
        case 'invalid-credentials':
          fail(res, 401, MESSAGES.invalidCredentials)
          return
        case 'code-required':
          // 403 et non 401 : le site sait ainsi qu'il doit demander le code de l'application.
          fail(res, 403, MESSAGES.totpRequired)
          return
        case 'invalid-code':
          fail(res, 401, MESSAGES.invalidTotpCode)
          return
        default:
          await this.mergeAnonymous(req.get(LEARNER_HEADER), outcome.session.user.id)
          this.open(res, outcome.session)
          ok(res, outcome.session.user)
      }
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  /** Avec X-Learner-Id, la progression anonyme de ce navigateur passe au compte. */
  private async mergeAnonymous(learnerId: string | undefined, userId: string): Promise<void> {
    if (learnerId === undefined) {
      return
    }
    try {
      await this.learners.mergeAnonymous(learnerId, userId)
    } catch (error: unknown) {
      // La connexion compte plus que la fusion : elle reussit quand meme.
      logger.error({ err: error }, 'Fusion de la progression anonyme impossible')
    }
  }

  async logout(req: Request, res: Response) {
    try {
      // Sans poser de cookie : un jeton d'acces renouvele ici serait aussitot efface.
      const user = await sessionUserOf(this.settings, req)
      if (user) {
        await this.settings.auth.logout(user.id)
      }
      clearAuthCookies(res, this.settings.secureCookie)
      ok(res, null)
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  me(_req: Request, res: Response) {
    ok(res, currentUser(res))
  }

  async startTotpSetup(_req: Request, res: Response) {
    try {
      const setup = await this.settings.auth.startTotpSetup(currentUser(res).id)
      if (!setup) {
        fail(res, 409, MESSAGES.totpAlreadyEnabled)
        return
      }
      ok(res, setup)
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  async enableTotp(req: Request, res: Response) {
    const parsed = parseTotpCode(req.body)
    if (!parsed.ok) {
      badRequest(res, parsed.error)
      return
    }
    try {
      const outcome = await this.settings.auth.enableTotp(currentUser(res).id, parsed.code)
      switch (outcome) {
        case 'not-started':
          fail(res, 409, MESSAGES.totpNotStarted)
          return
        case 'already-enabled':
          fail(res, 409, MESSAGES.totpAlreadyEnabled)
          return
        case 'invalid-code':
          badRequest(res, MESSAGES.invalidTotpCode)
          return
        default:
          ok(res, { ...currentUser(res), twoFactorEnabled: true })
      }
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  async disableTotp(req: Request, res: Response) {
    const parsed = parseTotpCode(req.body)
    if (!parsed.ok) {
      badRequest(res, parsed.error)
      return
    }
    try {
      const outcome = await this.settings.auth.disableTotp(currentUser(res).id, parsed.code)
      switch (outcome) {
        case 'not-enabled':
          fail(res, 409, MESSAGES.totpNotEnabled)
          return
        case 'invalid-code':
          badRequest(res, MESSAGES.invalidTotpCode)
          return
        default:
          ok(res, { ...currentUser(res), twoFactorEnabled: false })
      }
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  buildRouter() {
    const router = Router()
    // Une seule instance : inscription et connexion partagent le meme budget d'essais rates.
    const limit = authRateLimit(this.attemptsLimits)
    router.post('/auth/register', limit, this.register.bind(this))
    router.post('/auth/login', limit, this.login.bind(this))
    router.post('/auth/logout', this.logout.bind(this))
    const auth = requireAuth(this.settings)
    router.get('/auth/me', auth, this.me.bind(this))
    // Double authentification. Les codes rates comptent dans le meme budget d'essais.
    router.post('/auth/2fa/setup', auth, this.startTotpSetup.bind(this))
    router.post('/auth/2fa/enable', auth, limit, this.enableTotp.bind(this))
    router.post('/auth/2fa/disable', auth, limit, this.disableTotp.bind(this))
    return router
  }

  private open(res: Response, session: Session): void {
    const { tokens, secureCookie } = this.settings
    setAccessCookie(res, session.token, tokens.lifetimeSeconds, secureCookie)
    setRefreshCookie(res, session.refreshToken, REFRESH_TOKEN_TTL_SECONDS, secureCookie)
  }
}
