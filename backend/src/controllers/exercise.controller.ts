import { Router } from 'express'
import type { Request, Response } from 'express'

import { MESSAGES } from '../constants.ts'
import { badRequest, fail, notFound, ok, respond } from '../utils/envelope.ts'
import { contentUnavailable, engineUnavailable } from '../utils/errors.ts'
import type { AuthSettings } from '../middlewares/index.ts'
import { currentLearnerId, resolveUser } from '../middlewares/index.ts'
import type { ExerciseService, LearnerService, PremiumService } from '../services/index.ts'
import { EngineUnavailableError, parseSubmission } from '../services/index.ts'

type ExerciseParams = { track: string; chapter: string; exercise: string }

export class ExerciseController {
  private readonly service: ExerciseService
  private readonly learners: LearnerService
  private readonly authSettings: AuthSettings
  private readonly premium: PremiumService

  constructor(
    service: ExerciseService,
    learners: LearnerService,
    authSettings: AuthSettings,
    premium: PremiumService,
  ) {
    this.service = service
    this.learners = learners
    this.authSettings = authSettings
    this.premium = premium
  }

  async getExercise(req: Request<ExerciseParams>, res: Response) {
    const { track, chapter, exercise } = req.params
    await respond(res, MESSAGES.exerciseNotFound, () =>
      this.service.getExercise(track, chapter, exercise),
    )
  }

  // La correction ne sort que pour un compte Premium connecte.
  async getSolution(req: Request<ExerciseParams>, res: Response) {
    try {
      const user = await resolveUser(this.authSettings, req, res)
      if (user === null) {
        fail(res, 401, MESSAGES.unauthenticated)
        return
      }
      if (!(await this.premium.isPremium(user.id))) {
        fail(res, 403, MESSAGES.premiumRequired)
        return
      }
    } catch (error: unknown) {
      contentUnavailable(res, error)
      return
    }
    const { track, chapter, exercise } = req.params
    await respond(res, MESSAGES.exerciseNotFound, () =>
      this.service.getSolution(track, chapter, exercise),
    )
  }

  async verifyExercise(req: Request<ExerciseParams>, res: Response) {
    const parsed = parseSubmission({ code: (req.body as { code?: unknown } | undefined)?.code })
    if (!parsed.ok) {
      badRequest(res, parsed.error)
      return
    }
    const { track, chapter, exercise } = req.params
    const learnerId = currentLearnerId(res)
    try {
      const verification = await this.service.verify(
        track,
        chapter,
        exercise,
        parsed.submission.code,
      )
      if (verification === null) {
        notFound(res, MESSAGES.exerciseNotFound)
      } else if (!verification.ok) {
        badRequest(res, verification.error)
      } else {
        if (learnerId !== undefined) {
          await this.learners.recordAttempt(
            learnerId,
            verification.exerciseId,
            verification.result.passed,
          )
        }
        ok(res, verification.result)
      }
    } catch (error: unknown) {
      if (error instanceof EngineUnavailableError) {
        engineUnavailable(res, error)
      } else {
        contentUnavailable(res, error)
      }
    }
  }

  buildRouter() {
    const router = Router()
    const path = '/tracks/:track/chapters/:chapter/exercises/:exercise'
    router.get(path, this.getExercise.bind(this))
    router.get(`${path}/solution`, this.getSolution.bind(this))
    router.post(`${path}/verifications`, this.verifyExercise.bind(this))
    return router
  }
}
