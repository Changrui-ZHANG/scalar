import * as Sentry from '@sentry/node'

// GlitchTip reçoit les erreurs par le protocole de Sentry : on utilise donc son SDK.
// Sans DSN (développement, tests), rien n'est envoyé : captureException ne fait rien.
export function startErrorTracking(dsn: string | undefined, environment: string): void {
  if (!dsn) {
    return
  }
  Sentry.init({
    dsn,
    environment,
    // Erreurs seulement : pas de mesure de performance.
    tracesSampleRate: 0,
    // Rien de la requête : ses corps portent des mots de passe, ses cookies la session.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  })
}

export function reportError(error: unknown): void {
  Sentry.captureException(error)
}
