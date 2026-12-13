import 'dotenv/config'
import { z } from 'zod'

// Vide vaut absent : une ligne « CLE= » laissee dans .env ne compte pas.
const optionalSecret = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional())

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  CONTENT_SOURCE: z.enum(['database', 'mock']).default('database'),
  DATABASE_URL: z.string().optional(),
  SEED_ON_EMPTY: z.stringbool().default(true),
  PISTON_URL: z.url().default('http://piston:2000/api/v2'),
  PISTON_NODE_VERSION: z.string().default('20.11.1'),
  EXECUTION_RATE_LIMIT: z.coerce.number().int().positive().default(30),
  LEARNER_CREATION_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  JWT_SECRET: z.string().min(32),
  // false seulement pour un site servi en http hors localhost : le navigateur y ignorerait un cookie Secure.
  AUTH_COOKIE_SECURE: z.stringbool().default(true),
  AUTH_ATTEMPTS_LIMIT: z.coerce.number().int().positive().default(10),
  AUTH_IP_ATTEMPTS_LIMIT: z.coerce.number().int().positive().default(30),
  AUTH_ACCOUNT_ATTEMPTS_LIMIT: z.coerce.number().int().positive().default(20),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  // Fournisseur et modele d'IA par defaut ; le backoffice les change ensuite (onglet Parametres).
  AI_PROVIDER: z.enum(['openrouter', 'anthropic']).default('openrouter'),
  // Absent : le modele par defaut du fournisseur (DEFAULT_AI_MODELS).
  AI_MODEL: optionalSecret,
  // Sans la cle du fournisseur choisi, seule la generation d'exercices par IA repond 503.
  OPENROUTER_API_KEY: optionalSecret,
  ANTHROPIC_API_KEY: optionalSecret,
  // Sans l'un des quatre, le paiement Premium repond 503 ; le verrou Premium, lui, s'applique toujours.
  STRIPE_SECRET_KEY: optionalSecret,
  STRIPE_WEBHOOK_SECRET: optionalSecret,
  STRIPE_PRICE_MONTHLY: optionalSecret,
  STRIPE_PRICE_YEARLY: optionalSecret,
  // Adresse du projet GlitchTip ; sans elle, les erreurs ne sont que journalisees.
  GLITCHTIP_DSN: optionalSecret,
  // Stripe y renvoie l'apprenant apres le paiement ou le portail.
  FRONTEND_URL: z.url().default('http://localhost:3000'),
})

export type Config = z.infer<typeof schema>

export function parseConfig(env: Record<string, string | undefined>): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

export const config: Config = parseConfig(process.env)
