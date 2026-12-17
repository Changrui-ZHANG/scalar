import type { IncomingMessage } from 'node:http'
import type { CookieOptions, Response } from 'express'
import { parseCookie } from 'cookie'

import { REFRESH_COOKIE, ACCESS_COOKIE } from '../constants.ts'

const options = (secure: boolean): CookieOptions => ({
  // Illisible par le JavaScript de la page : un XSS ne peut pas voler le jeton.
  httpOnly: true,
  secure,
  // Jamais envoye depuis un autre site : protege du CSRF.
  sameSite: 'strict',
  path: '/',
})

const readCookie = (req: Pick<IncomingMessage, 'headers'>, name: string): string | null =>
  parseCookie(req.headers.cookie ?? '')[name] ?? null

/** Le jeton d'acces (JWT). */
export function readAccessToken(req: Pick<IncomingMessage, 'headers'>): string | null {
  return readCookie(req, ACCESS_COOKIE)
}

export function readRefreshToken(req: Pick<IncomingMessage, 'headers'>): string | null {
  return readCookie(req, REFRESH_COOKIE)
}

export function setAccessCookie(
  res: Response,
  token: string,
  lifetimeSeconds: number,
  secure: boolean,
): void {
  res.cookie(ACCESS_COOKIE, token, { ...options(secure), maxAge: lifetimeSeconds * 1000 })
}

export function setRefreshCookie(
  res: Response,
  token: string,
  lifetimeSeconds: number,
  secure: boolean,
): void {
  res.cookie(REFRESH_COOKIE, token, { ...options(secure), maxAge: lifetimeSeconds * 1000 })
}

// Le navigateur ne supprime le cookie que si ses attributs (path...) sont les memes qu'a sa creation.
// Le cookie d'acces d'abord, puis celui de rafraichissement.
export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(ACCESS_COOKIE, options(secure))
  res.clearCookie(REFRESH_COOKIE, options(secure))
}
