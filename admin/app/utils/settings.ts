/** Paramètres côté backoffice : la forme renvoyée par `/api/v1/admin/settings`. */

export type AiProvider = 'openrouter' | 'anthropic'

export interface Settings {
  readonly aiProvider: AiProvider
  readonly aiModel: string
  readonly executionRateLimit: number
  readonly learnerCreationRateLimit: number
  readonly authAttemptsLimit: number
  readonly authIpAttemptsLimit: number
  readonly authAccountAttemptsLimit: number
}

export type ServiceName = 'openrouter' | 'anthropic' | 'stripe' | 'glitchtip'

export interface SettingsView {
  readonly settings: Settings
  /** Valeurs de l'environnement du serveur, avant tout enregistrement. */
  readonly defaults: Settings
  /** Seulement « configuré ou non » : les clés ne quittent jamais le serveur. */
  readonly services: Readonly<Record<ServiceName, boolean>>
}

export interface FreeModel {
  readonly id: string
  readonly name: string
  readonly contextLength: number
  readonly structuredOutputs: boolean
}

export const AI_PROVIDER_LABELS: Readonly<Record<AiProvider, string>> = {
  openrouter: 'OpenRouter',
  anthropic: 'Claude (Anthropic)',
}

/** Le service dont chaque fournisseur a besoin de la clé. */
export const PROVIDER_SERVICE: Readonly<Record<AiProvider, ServiceName>> = {
  openrouter: 'openrouter',
  anthropic: 'anthropic',
}

export const SERVICES: readonly {
  readonly name: ServiceName
  readonly label: string
  readonly role: string
  readonly variable: string
}[] = [
  {
    name: 'openrouter',
    label: 'OpenRouter',
    role: 'Génération d’exercices par IA, modèles gratuits.',
    variable: 'OPENROUTER_API_KEY',
  },
  {
    name: 'anthropic',
    label: 'Claude (Anthropic)',
    role: 'Génération d’exercices par IA, modèles payants.',
    variable: 'ANTHROPIC_API_KEY',
  },
  {
    name: 'stripe',
    label: 'Stripe',
    role: 'Paiement de l’abonnement Premium.',
    variable: 'STRIPE_SECRET_KEY et les trois autres clés Stripe',
  },
  {
    name: 'glitchtip',
    label: 'GlitchTip',
    role: 'Suivi des erreurs du serveur.',
    variable: 'GLITCHTIP_DSN',
  },
]

/** Les cinq limites anti-abus, dans l'ordre de l'écran. */
export const LIMIT_FIELDS: readonly {
  readonly name: keyof Omit<Settings, 'aiProvider' | 'aiModel'>
  readonly label: string
  readonly help: string
}[] = [
  {
    name: 'executionRateLimit',
    label: 'Exécutions de code par minute',
    help: 'Par adresse IP : boutons « Exécuter » et « Vérifier », bac à sable et questionnaire compris.',
  },
  {
    name: 'learnerCreationRateLimit',
    label: 'Nouveaux apprenants par minute',
    help: 'Par adresse IP : chaque nouveau visiteur qui commence un exercice en crée un.',
  },
  {
    name: 'authAttemptsLimit',
    label: 'Connexions ratées sur un compte, depuis une même adresse',
    help: 'Sur 15 minutes. Au-delà, cette adresse doit attendre avant de réessayer ce compte.',
  },
  {
    name: 'authIpAttemptsLimit',
    label: 'Connexions ratées depuis une même adresse',
    help: 'Sur 15 minutes, tous comptes confondus : contre l’essai d’un mot de passe sur de nombreux comptes.',
  },
  {
    name: 'authAccountAttemptsLimit',
    label: 'Connexions ratées sur un même compte',
    help: 'Sur 15 minutes, toutes adresses confondues : contre une attaque répartie sur un compte.',
  },
]
