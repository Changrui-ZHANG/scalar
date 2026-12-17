import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'

import type { PrismaClient } from '@prisma/client'
import type { ChapterLevel } from '@scalar/shared/enums'
import express from 'express'
import type { Express } from 'express'

import { MAX_BODY_BYTES, MESSAGES } from './constants.ts'
import {
  AdminContentController,
  AdminSettingsController,
  AdminUsersController,
  AuthController,
  BillingController,
  CertificateController,
  ExecutionController,
  ExerciseController,
  LearnerController,
  LessonController,
  QuestionnaireController,
  TrackController,
} from './controllers/index.ts'
import { DEFAULT_AI_MODELS } from './models/index.ts'
import { serveApiDocs } from './utils/api-docs.ts'
import { errorHandler, routeNotFound } from './utils/errors.ts'
import type { AuthSettings } from './middlewares/index.ts'
import {
  learnerAccess,
  perMinuteLimiter,
  requireAdmin,
  requirePremiumChapter,
  secure,
} from './middlewares/index.ts'
import { RealtimeVerdictGateway } from './http/realtime-verdict.ts'
import type { AiKeys, BillingGateway, ExerciseGenerator, PasswordHasher } from './services/index.ts'
import {
  AccessTokenService,
  AdminContentService,
  AdminUsersService,
  AuthService,
  BillingService,
  CertificateService,
  createExerciseGenerator,
  ExerciseGenerationService,
  ExerciseService,
  LearnerService,
  LearningPathService,
  LessonService,
  PremiumService,
  QuestionnaireService,
  SettingsService,
  TrackService,
} from './services/index.ts'

export interface AppDependencies {
  /** La base : chaque service l'interroge directement. */
  readonly prisma: PrismaClient
  /** Niveaux de chapitre reserves au Premium ; les autres sont ouverts a tous. */
  readonly premiumLevels: readonly ChapterLevel[]
  /**
   * Parametres du backoffice. Absent (tests) : lus en base, avec pour defauts les limites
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
  const { prisma } = deps
  const certificates = new CertificateService(prisma)
  const premium = new PremiumService(prisma, deps.premiumLevels)
  const learners = new LearnerService(
    prisma,
    certificates,
    new LearningPathService(prisma, premium),
  )
  const tokens = new AccessTokenService(deps.jwtSecret)
  const authSettings: AuthSettings = {
    auth: new AuthService(prisma, deps.hasher, tokens),
    tokens,
    secureCookie: deps.secureCookie,
  }
  const billing = new BillingController(
    new BillingService(prisma, premium, deps.billingGateway ?? null),
    authSettings,
  )
  const settings =
    deps.settings ??
    new SettingsService(
      prisma,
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
  const exerciseService = new ExerciseService(prisma)
  const realtime = new RealtimeVerdictGateway({
    authSettings,
    learners,
    exercises: exerciseService,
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
    requirePremiumChapter(authSettings, premium),
  )

  app.get('/api/v1', (_req, res) => {
    res.json({ status: 'ok', message: 'API Scalar (Backend)' })
  })

  app.get('/api/v1/health', async (_req, res) => {
    res.json({
      status: 'ok',
      // Toujours la base depuis le retrait des donnees en memoire ; le champ reste pour les clients.
      content: 'database',
      database: (await deps.isDatabaseUp()) ? 'connected' : 'disconnected',
    })
  })

  if (deps.apiDocs) {
    serveApiDocs(app)
  }

  // Avant tout routeur admin : aucune route d'administration n'echappe au controle du role.
  app.use('/api/v1/admin', requireAdmin(authSettings))
  const adminContent = new AdminContentService(prisma)
  const generation = new ExerciseGenerationService(prisma, adminContent, exerciseGeneratorFor)
  app.use('/api/v1/admin', new AdminContentController(adminContent, generation).buildRouter())
  app.use(
    '/api/v1/admin',
    new AdminUsersController(new AdminUsersService(prisma, deps.hasher)).buildRouter(),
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
  app.use('/api/v1', new TrackController(new TrackService(prisma), premium).buildRouter())
  app.use('/api/v1', new LessonController(new LessonService(prisma), learners).buildRouter())
  app.use(
    '/api/v1',
    new ExerciseController(exerciseService, learners, authSettings, premium).buildRouter(),
  )
  app.use('/api/v1', new LearnerController(learners).buildRouter())
  app.use('/api/v1', new CertificateController(certificates, premium).buildRouter())
  app.use('/api/v1', new QuestionnaireController(new QuestionnaireService(prisma)).buildRouter())

  app.use(routeNotFound)
  app.use(errorHandler)
  return { app, upgrade: realtime.handleUpgrade }
}
