import type { RequestHandler } from 'express'

import { MESSAGES } from '../constants.ts'
import type { PremiumService } from '../services/index.ts'
import { fail } from '../utils/envelope.ts'
import { contentUnavailable } from '../utils/errors.ts'
import type { AuthSettings } from './require-auth.ts'
import { resolveUser } from './require-auth.ts'

/** 403 sur un chapitre au-dela du seuil gratuit, sauf Premium. */
export function requirePremiumChapter(
  authSettings: AuthSettings,
  premium: PremiumService,
): RequestHandler<{ track: string; chapter: string }> {
  return async (req, res, next) => {
    try {
      // La session n'est lue que pour un chapitre Premium : le contenu gratuit n'en a pas besoin.
      const locked = await premium.isChapterLocked(req.params.track, req.params.chapter, null)
      if (!locked) {
        next()
        return
      }
      const user = await resolveUser(authSettings, req, res)
      if (await premium.isChapterLocked(req.params.track, req.params.chapter, user?.id ?? null)) {
        fail(res, 403, MESSAGES.premiumRequired)
        return
      }
      next()
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }
}
