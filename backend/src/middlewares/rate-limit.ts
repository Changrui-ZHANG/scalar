import type { RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'

import { RATE_LIMIT_WINDOW_MS } from '../constants.ts'
import { fail } from '../utils/envelope.ts'

// Une instance = un compteur : la monter sur plusieurs routes les fait compter ensemble.
// La limite est relue à chaque requête : elle se change dans les Paramètres du backoffice.
export function perMinuteLimiter(
  limitPerMinute: () => Promise<number>,
  message: string,
): RequestHandler {
  return rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: limitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      fail(res, 429, message)
    },
  })
}
