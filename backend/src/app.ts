import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'

import type { ChapterLevel } from '@scalar/shared/enums'
import express from 'express'
import type { Express } from 'express'

import type { Config } from './config.ts'
import { MAX_BODY_BYTES, MESSAGES } from './constants.ts'
import { ExecutionController } from './controller/execution.controller.ts'
import { AdminContentController } from './controller/admin-content.controller.ts'
import { AdminSettingsController } from './controller/admin-settings.controller.ts'
import { AdminUsersController } from './controller/admin-users.controller.ts'
import { AuthController } from './controller/auth.controller.ts'
import { BillingController } from './controller/billing.controller.ts'
import { CertificateController } from './controller/certificate.controller.ts'
import { ExerciseController } from './controller/exercise.controller.ts'
import { LearnerController } from './controller/learner.controller.ts'
import { LessonController } from './controller/lesson.controller.ts'
import { QuestionnaireController } from './controller/questionnaire.controller.ts'
import { TrackController } from './controller/track.controller.ts'
import { DEFAULT_AI_MODELS } from './entity/settings.entity.ts'
import { serveApiDocs } from './http/api-docs.ts'
import { errorHandler, routeNotFound } from './http/errors.ts'
import { learnerAccess } from './http/learner-access.ts'
import { RealtimeVerdictGateway } from './http/realtime-verdict.ts'
import { requireAdmin } from './http/require-admin.ts'
import { requirePremiumChapter } from './http/require-premium.ts'
import { perMinuteLimiter } from './http/rate-limit.ts'
import type { AuthSettings } from './http/require-auth.ts'
import { secure } from './http/security.ts'
import type { AdminContentRepository } from './repository/admin-content.repository.ts'
import type { CertificateRepository } from './repository/certificate.repository.ts'
import type { ExerciseRepository } from './repository/exercise.repository.ts'
import type { LessonRepository } from './repository/lesson.repository.ts'
import type { PlacementRepository } from './repository/placement.repository.ts'
import type { ProgressRepository } from './repository/progress.repository.ts'
import type { QuestionnaireRepository } from './repository/questionnaire.repository.ts'
import { InMemoryRefreshTokenRepository } from './repository/refresh-token.repository.ts'
import type { RefreshTokenRepository } from './repository/refresh-token.repository.ts'
import { InMemorySettingsRepository } from './repository/settings.repository.ts'
import type { SubscriptionRepository } from './repository/subscription.repository.ts'
import type { TrackRepository } from './repository/track.repository.ts'
import type { UserRepository } from './repository/user.repository.ts'
import { AdminContentService } from './service/admin-content.service.ts'
import { AdminUsersService } from './service/admin-users.service.ts'
import type { BillingGateway } from './service/billing-gateway.ts'
import { BillingService } from './service/billing.service.ts'
import type { ExerciseGenerator } from './service/exercise-generator.ts'
import { createExerciseGenerator } from './service/exercise-generator.factory.ts'
import type { AiKeys } from './service/exercise-generator.factory.ts'
import { ExerciseGenerationService } from './service/exercise-generation.service.ts'
import { AuthService } from './service/auth.service.ts'
import { CertificateService } from './service/certificate.service.ts'
import { ExerciseService } from './service/exercise.service.ts'
import { LearnerService } from './service/learner.service.ts'
import { LearningPathService } from './service/learning-path.service.ts'
import { LessonService } from './service/lesson.service.ts'
import type { PasswordHasher } from './service/password-hasher.service.ts'
import { PremiumService } from './service/premium.service.ts'
import { QuestionnaireService } from './service/questionnaire.service.ts'
import { AccessTokenService } from './service/access-token.service.ts'
import { SettingsService } from './service/settings.service.ts'
import { TrackService } from './service/track.service.ts'

export interface AppDependencies {
  readonly tracks: TrackRepository
  readonly lessons: LessonRepository
  readonly exercises: ExerciseRepository
  readonly questionnaire: QuestionnaireRepository
  readonly placements: PlacementRepository
  readonly users: UserRepository
  readonly progress: ProgressRepository
  readonly certificates: CertificateRepository
  /** Tout le contenu, brouillons compris : servi sous /api/v1/admin seulement. */
  readonly adminContent: AdminContentRepository
  readonly subscriptions: SubscriptionRepository
  /** Jetons de rafraichissement des sessions. Absent (tests) : en memoire. */
  readonly refreshTokens?: RefreshTokenRepository
  /** Niveaux de chapitre reserves au Premium ; les autres sont ouverts a tous. */
  readonly premiumLevels: readonly ChapterLevel[]
  readonly contentSource: Config['CONTENT_SOURCE']
  /**
   * Parametres du backoffice. Absent (tests) : en memoire, avec pour defauts les limites
   * ci-dessous ; sinon, ces limites ne servent pas (main.ts les passe en defauts du service).
   */
  readonly settings?: SettingsService
  /** Executions par minute et par adresse IP, toutes routes qui executent confondues. */
  readonly executionRateLimit: number
  /** Apprenants anonymes crees par minute et par adresse IP. */
  readonly learnerCreationRateLimit: number
  /** Connexions et inscriptions ratees sur 15 minutes : par IP et email, par IP, par email. */
  readonly authAttemptsLimit: number
  readonly authIpAttemptsLimit: number
  readonly authAccountAttemptsLimit: number
  readonly jwtSecret: string
  readonly secureCookie: boolean
  readonly hasher: PasswordHasher
  readonly isDatabaseUp: () => Promise<boolean>
  /** Swagger UI sur /api/v1/docs : jamais en production, il donnerait la carte de l'API admin. */
  readonly apiDocs?: boolean
  /**
   * Cles d'IA de l'environnement : le generateur suit alors le fournisseur des Parametres.
   * Absentes (tests) : `exerciseGenerator` sert tel quel, et sans lui la generation repond 503.
   */
  readonly aiKeys?: AiKeys
  readonly nodeEnv?: string
  readonly exerciseGenerator?: ExerciseGenerator | null
  /** Absent sans cle Stripe : le paiement Premium repond alors 503. */
  readonly billingGateway?: BillingGateway | null
}

export interface ScalarServer {
  readonly app: Express
  /** A brancher sur l'evenement `upgrade` du serveur HTTP : le WebSocket de /api/v1/ws. */
  readonly upgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
}

export function buildApp(deps: AppDependencies): Express {
  return buildServer(deps).app
}

export function buildServer(deps: AppDependencies): ScalarServer {
  const { tracks, lessons, exercises, questionnaire, placements, users, progress } = deps
  const certificates = new CertificateService(deps.certificates, users, progress, tracks, exercises)
  const premium = new PremiumService(users, deps.subscriptions, deps.premiumLevels)
  const learners = new LearnerService(
    users,
    progress,
    tracks,
    exercises,
    lessons,
    placements,
    certificates,
    new LearningPathService(tracks, exercises, premium),
  )
  const tokens = new AccessTokenService(deps.jwtSecret)
  const authSettings: AuthSettings = {
    auth: new AuthService(
      users,
      deps.hasher,
      tokens,
      deps.refreshTokens ?? new InMemoryRefreshTokenRepository(),
    ),
    tokens,
    secureCookie: deps.secureCookie,
  }
  const billing = new BillingController(
    new BillingService(users, deps.subscriptions, premium, deps.billingGateway ?? null),
    authSettings,
  )
  const settings =
    deps.settings ??
    new SettingsService(
      new InMemorySettingsRepository(),
      {
        aiProvider: 'openrouter',
        aiModel: DEFAULT_AI_MODELS.openrouter,
        executionRateLimit: deps.executionRateLimit,
        learnerCreationRateLimit: deps.learnerCreationRateLimit,
        authAttemptsLimit: deps.authAttemptsLimit,
        authIpAttemptsLimit: deps.authIpAttemptsLimit,
        authAccountAttemptsLimit: deps.authAccountAttemptsLimit,
      },
      {
        openrouter: false,
        anthropic: false,
        stripe: Boolean(deps.billingGateway),
        glitchtip: false,
      },
    )
  // Relues a chaque requete : un changement dans les Parametres s'applique aussitot.
  const executionRateLimit = async () => (await settings.current()).executionRateLimit
  const learnerCreationRateLimit = async () => (await settings.current()).learnerCreationRateLimit
  async function exerciseGeneratorFor(): Promise<ExerciseGenerator | null> {
    if (deps.aiKeys === undefined) {
      return deps.exerciseGenerator ?? null
    }
    return createExerciseGenerator(
      await settings.current(),
      deps.aiKeys,
      deps.nodeEnv ?? 'production',
    )
  }
  const exerciseService = new ExerciseService(tracks, exercises)
  const realtime = new RealtimeVerdictGateway({
    authSettings,
    learners,
    exercises: exerciseService,
    tracks,
    premium,
    executionRateLimit,
  })
  const app = express()
  secure(app)
  app.use('/api/v1', billing.buildWebhookRouter())
  app.use(express.json({ limit: MAX_BODY_BYTES }))
  // Seules ces routes appellent le moteur : les lectures ne sont pas limitees.
  app.post(
    [
      '/api/v1/executions',
      '/api/v1/tracks/:track/chapters/:chapter/exercises/:exercise/verifications',
      '/api/v1/questionnaire/exercises/:questionId/verifications',
      '/api/v1/questionnaire/results',
      '/api/v1/admin/exercises/:exerciseId/solution-check',
      '/api/v1/admin/exercises/:exerciseId/verifications',
      '/api/v1/admin/chapters/:chapterId/exercises/generate',
      '/api/v1/admin/chapters/:chapterId/exercises/draft',
    ],
    perMinuteLimiter(executionRateLimit, MESSAGES.tooManyExecutions),
  )
  app.post('/api/v1/learners', perMinuteLimiter(learnerCreationRateLimit, MESSAGES.tooManyLearners))
  // Apres les limites de debit : un flot de requetes n'interroge pas la base pour chacune.
  app.use(
    ['/api/v1/learners/:learnerId/progress', '/api/v1/learners/:learnerId/certificates'],
    learnerAccess(authSettings, learners, 'param'),
  )
  app.post(
    [
      '/api/v1/tracks/:track/chapters/:chapter/exercises/:exercise/verifications',
      '/api/v1/tracks/:track/chapters/:chapter/lessons/:lesson/completions',
      '/api/v1/questionnaire/results',
    ],
    learnerAccess(authSettings, learners, 'header'),
  )
  // Apres learnerAccess : un apprenant inconnu reste un 404, pas un 403.
  app.use(
    [
      '/api/v1/tracks/:track/chapters/:chapter/lessons',
      '/api/v1/tracks/:track/chapters/:chapter/exercises',
    ],
    requirePremiumChapter(authSettings, tracks, premium),
  )

  app.get('/api/v1', (_req, res) => {
    res.json({ status: 'ok', message: 'API Scalar (Backend)' })
  })

  app.get('/api/v1/health', async (_req, res) => {
    res.json({
      status: 'ok',
      content: deps.contentSource,
      database: (await deps.isDatabaseUp()) ? 'connected' : 'disconnected',
    })
  })

  if (deps.apiDocs) {
    serveApiDocs(app)
  }

  // Avant tout routeur admin : aucune route d'administration n'echappe au controle du role.
  app.use('/api/v1/admin', requireAdmin(authSettings))
  const adminContent = new AdminContentService(deps.adminContent)
  const generation = new ExerciseGenerationService(
    deps.adminContent,
    adminContent,
    exerciseGeneratorFor,
  )
  app.use('/api/v1/admin', new AdminContentController(adminContent, generation).buildRouter())
  app.use(
    '/api/v1/admin',
    new AdminUsersController(
      new AdminUsersService(users, deps.subscriptions, progress, deps.certificates, deps.hasher),
    ).buildRouter(),
  )
  app.use('/api/v1/admin', new AdminSettingsController(settings).buildRouter())
  app.use(
    '/api/v1',
    new AuthController(authSettings, learners, {
      pair: async () => (await settings.current()).authAttemptsLimit,
      ip: async () => (await settings.current()).authIpAttemptsLimit,
      account: async () => (await settings.current()).authAccountAttemptsLimit,
    }).buildRouter(),
  )
  app.use('/api/v1', billing.buildRouter())
  app.use('/api/v1/executions', new ExecutionController().buildRouter())
  app.use(
    '/api/v1',
    new TrackController(new TrackService(tracks, lessons, exercises), premium).buildRouter(),
  )
  app.use(
    '/api/v1',
    new LessonController(new LessonService(tracks, lessons), learners).buildRouter(),
  )
  app.use(
    '/api/v1',
    new ExerciseController(exerciseService, learners, authSettings, premium).buildRouter(),
  )
  app.use('/api/v1', new LearnerController(learners).buildRouter())
  app.use('/api/v1', new CertificateController(certificates, premium, tracks).buildRouter())
  app.use(
    '/api/v1',
    new QuestionnaireController(
      new QuestionnaireService(questionnaire, tracks, placements),
    ).buildRouter(),
  )

  app.use(routeNotFound)
  app.use(errorHandler)
  return { app, upgrade: realtime.handleUpgrade }
}
