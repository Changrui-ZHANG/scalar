import { buildServer } from './app.ts'
import { config } from './config.ts'
import { PREMIUM_CHAPTER_LEVELS } from './constants.ts'
import { DEFAULT_AI_MODELS } from './models/index.ts'
import { isDatabaseUp, prisma } from './database/client.ts'
import { migrateDatabase } from './database/migrate.ts'
import { isContentEmpty, seedDatabase } from './database/seed.ts'
import { reportError, startErrorTracking } from './error-tracking.ts'
import { logger } from './logger.ts'
import {
  Argon2PasswordHasher,
  createBillingGateway,
  ensureConfiguredAdmin,
  hasJavascriptRuntime,
  SettingsService,
} from './services/index.ts'

// Au plus tôt : une erreur du démarrage part elle aussi vers GlitchTip.
startErrorTracking(config.GLITCHTIP_DSN, config.NODE_ENV)

if (!config.DATABASE_URL) {
  throw new Error('DATABASE_URL est obligatoire : le contenu et les comptes sont en base.')
}

const hasher = new Argon2PasswordHasher()

const billingGateway = createBillingGateway(config)

// Valeurs de l'environnement, tant qu'aucun admin n'a enregistré l'onglet Paramètres.
const settings = new SettingsService(
  prisma,
  {
    aiProvider: config.AI_PROVIDER,
    aiModel: config.AI_MODEL ?? DEFAULT_AI_MODELS[config.AI_PROVIDER],
    executionRateLimit: config.EXECUTION_RATE_LIMIT,
    learnerCreationRateLimit: config.LEARNER_CREATION_RATE_LIMIT,
    authAttemptsLimit: config.AUTH_ATTEMPTS_LIMIT,
    authIpAttemptsLimit: config.AUTH_IP_ATTEMPTS_LIMIT,
    authAccountAttemptsLimit: config.AUTH_ACCOUNT_ATTEMPTS_LIMIT,
  },
  {
    openrouter: Boolean(config.OPENROUTER_API_KEY),
    anthropic: Boolean(config.ANTHROPIC_API_KEY),
    stripe: billingGateway !== null,
    glitchtip: Boolean(config.GLITCHTIP_DSN),
  },
)

async function prepareDatabase(): Promise<void> {
  try {
    await migrateDatabase()
    logger.info('Base PostgreSQL connectée et migrée')

    if (config.SEED_ON_EMPTY && (await isContentEmpty(prisma))) {
      await seedDatabase(prisma)
      logger.info('Base vide : contenu initial chargé depuis les données du dépôt')
    }

    await ensureConfiguredAdmin(prisma, hasher, {
      email: config.ADMIN_EMAIL,
      password: config.ADMIN_PASSWORD,
      nodeEnv: config.NODE_ENV,
    })
  } catch (err: unknown) {
    logger.error({ err }, 'Connexion, migration ou chargement du contenu PostgreSQL échoué')
    reportError(err)
  }
}

async function prepare(): Promise<void> {
  await prepareDatabase()

  if (!(await hasJavascriptRuntime())) {
    logger.warn(
      "Le moteur d'exécution n'expose aucun runtime JavaScript : les soumissions " +
        'échoueront. Voir README, section « Moteur d’exécution ».',
    )
  }
}

// Avant l'export : en dev, Vite ne sert aucune requete tant que la base n'est pas migree.
await prepare()

const scalar = buildServer({
  prisma,
  premiumLevels: PREMIUM_CHAPTER_LEVELS,
  executionRateLimit: config.EXECUTION_RATE_LIMIT,
  learnerCreationRateLimit: config.LEARNER_CREATION_RATE_LIMIT,
  authAttemptsLimit: config.AUTH_ATTEMPTS_LIMIT,
  authIpAttemptsLimit: config.AUTH_IP_ATTEMPTS_LIMIT,
  authAccountAttemptsLimit: config.AUTH_ACCOUNT_ATTEMPTS_LIMIT,
  jwtSecret: config.JWT_SECRET,
  secureCookie: config.AUTH_COOKIE_SECURE,
  hasher,
  isDatabaseUp,
  apiDocs: config.NODE_ENV !== 'production',
  settings,
  aiKeys: { openrouter: config.OPENROUTER_API_KEY, anthropic: config.ANTHROPIC_API_KEY },
  nodeEnv: config.NODE_ENV,
  billingGateway,
})

export const viteNodeApp = scalar.app
/** En dev, le plugin `scalar-realtime` de vite.config.ts y envoie les poignees de main de /api/v1/ws. */
export const realtimeUpgrade = scalar.upgrade

if (config.NODE_ENV === 'production') {
  const server = viteNodeApp.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, 'Backend Express en écoute')
  })
  server.on('upgrade', realtimeUpgrade)
}
