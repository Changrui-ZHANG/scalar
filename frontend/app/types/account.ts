import type { Certificate } from './certificate'

// Compte connecté, tel que le renvoient /auth/login, /auth/register et /auth/me.
export interface Account {
  readonly id: string
  readonly email: string
  readonly role: 'learner' | 'admin'
  // Double authentification (Google Authenticator) active sur le compte.
  readonly twoFactorEnabled: boolean
}

export interface Credentials {
  readonly email: string
  readonly password: string
  // Code de l'application d'authentification : seulement quand la 2FA est active.
  readonly code?: string
}

// Réponse de POST /auth/2fa/setup : de quoi ajouter le compte dans l'application.
export interface TotpSetup {
  readonly secret: string // à saisir à la main si le QR code ne se lit pas
  readonly uri: string
  readonly qrCode: string // image PNG, en data URL
}

// Un exercice tenté, dans GET /learners/:id/progress.
export interface LearnerExercise {
  readonly track: string
  readonly chapter: string
  readonly exercise: string
  readonly title: string
  readonly attempts: number
  readonly passed: boolean
  readonly firstPassedAt: string | null
  readonly lastAttemptAt: string
}

// Une leçon terminée, dans GET /learners/:id/progress.
export interface LearnerLesson {
  readonly track: string
  readonly chapter: string
  readonly lesson: string
  readonly title: string
  readonly completedAt: string
}

// Progression enregistrée par le serveur. Seuls les champs lus par le site sont décrits.
export interface LearnerProgress {
  readonly passedCount: number
  readonly exercises: readonly LearnerExercise[]
  readonly lessons: readonly LearnerLesson[]
  readonly certificates: readonly Certificate[]
}
