import { Router } from 'express'
import type { Request, Response } from 'express'

import { badRequest, ok } from '../http/envelope.ts'
import { aiUnavailable, contentUnavailable } from '../http/errors.ts'
import type { SettingsService } from '../service/settings.service.ts'

/** Monté sous /api/v1/admin, donc derrière requireAdmin : onglet Paramètres du backoffice. */
export class AdminSettingsController {
  private readonly service: SettingsService

  constructor(service: SettingsService) {
    this.service = service
  }

  async read(_req: Request, res: Response) {
    try {
      ok(res, {
        settings: await this.service.current(),
        defaults: this.service.defaultSettings(),
        services: this.service.status(),
      })
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  async update(req: Request, res: Response) {
    try {
      const result = await this.service.update(req.body)
      if (!result.ok) {
        badRequest(res, result.message)
        return
      }
      ok(res, result.settings)
    } catch (error: unknown) {
      contentUnavailable(res, error)
    }
  }

  async freeModels(_req: Request, res: Response) {
    try {
      ok(res, await this.service.freeModels())
    } catch (error: unknown) {
      aiUnavailable(res, error)
    }
  }

  buildRouter() {
    const router = Router()
    router.get('/settings', this.read.bind(this))
    router.put('/settings', this.update.bind(this))
    router.get('/settings/free-models', this.freeModels.bind(this))
    return router
  }
}
