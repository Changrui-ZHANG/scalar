import type { IncomingMessage } from 'node:http'
import type { Request, RequestHandler, Response } from 'express'

import { MESSAGES } from '../constants.ts'
import type { AuthService, PublicUser } from '../service/auth.service.ts'
import type { AccessTokenService } from '../service/access-token.service.ts'
import { fail } from './envelope.ts'
import {
  clearAuthCookies,
  readRefreshToken,
  readAccessToken,
  setAccessCookie,
} from './auth-cookie.ts'

export interface SessionSettings {
  readonly auth: AuthService
  readonly tokens: AccessTokenService
  readonly secureCookie: boolean
}

interface Identified {
  readonly user: PublicUser | null
  /** Nouveau jeton d'acces, quand il a fallu passer par le jeton de rafraichissement. */
  readonly renewedToken: string | null
}

/** Le compte connecte, pose par `requireAuth`. */
export function currentUser(res: Response): PublicUser {
  const user = res.locals.user as PublicUser | undefined
  if (!user) {
    throw new Error('currentUser appele sur une route sans requireAuth')
  }
  return user
}

// Le jeton d'acces d'abord ; expire ou absent, le jeton de rafraichissement en redonne un.
async function identify(
  { auth }: SessionSettings,
  req: Pick<IncomingMessage, 'headers'>,
): Promise<Identified> {
  const accessToken = readAccessToken(req)
  const user = accessToken === null ? null : await auth.authenticate(accessToken)
  if (user) {
    return { user, renewedToken: null }
  }
  const refreshToken = readRefreshToken(req)
  const refreshed = refreshToken === null ? null : await auth.refresh(refreshToken)
  return { user: refreshed?.user ?? null, renewedToken: refreshed?.token ?? null }
}

/**
 * Le compte de la session, ou null. Un jeton d'acces expire est remplace sans bruit grace
 * au jeton de rafraichissement ; des cookies invalides sont effaces.
 */
export async function resolveSession(
  settings: SessionSettings,
  req: Request,
  res: Response,
): Promise<PublicUser | null> {
  const { user, renewedToken } = await identify(settings, req)
  if (renewedToken !== null) {
    setAccessCookie(res, renewedToken, settings.tokens.lifetimeSeconds, settings.secureCookie)
  }
  if (!user && (readAccessToken(req) !== null || readRefreshToken(req) !== null)) {
    clearAuthCookies(res, settings.secureCookie)
  }
  return user
}

/** Sans poser de cookie : poignee de main WebSocket, deconnexion. */
export async function sessionUserOf(
  settings: SessionSettings,
  req: Pick<IncomingMessage, 'headers'>,
): Promise<PublicUser | null> {
  return (await identify(settings, req)).user
}

/** 401 sans session valide. */
export function requireAuth(settings: SessionSettings): RequestHandler {
  return async (req, res, next) => {
    try {
      const user = await resolveSession(settings, req, res)
      if (!user) {
        fail(res, 401, MESSAGES.unauthenticated)
        return
      }
      res.locals.user = user
      next()
    } catch (error: unknown) {
      next(error)
    }
  }
}
