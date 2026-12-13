// Événements d'audience envoyés à Umami (umami.<domaine>).
// window.umami n'existe qu'une fois le script Umami chargé, c'est-à-dire en production :
// en développement et dans les tests, rien n'est envoyé.

type EventData = Record<string, string | number | boolean>

interface UmamiWindow {
  umami?: {
    track: (name: string, data?: EventData) => void
  }
}

export function trackEvent(name: string, data?: EventData): void {
  if (import.meta.server) {
    return
  }
  const umami = (window as UmamiWindow).umami
  if (umami) {
    umami.track(name, data)
  }
}
