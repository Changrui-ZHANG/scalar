import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackEvent } from '../../../../../frontend/app/services/analytics'

interface UmamiWindow {
  umami?: { track: (name: string, data?: object) => void }
}

describe('trackEvent', () => {
  afterEach(() => {
    delete (window as UmamiWindow).umami
  })

  it("transmet l'événement à Umami quand son script est chargé", () => {
    const track = vi.fn()
    ;(window as UmamiWindow).umami = { track }

    trackEvent('exercice-verifie', { parcours: 'javascript', reussi: true })

    expect(track).toHaveBeenCalledWith('exercice-verifie', { parcours: 'javascript', reussi: true })
  })

  it('ne fait rien sans le script Umami (développement, tests)', () => {
    expect(() => trackEvent('inscription')).not.toThrow()
  })
})
