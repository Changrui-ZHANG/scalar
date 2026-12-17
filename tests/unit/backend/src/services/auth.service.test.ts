import { describe, expect, it } from 'vitest'

import { MESSAGES } from '../../../../../backend/src/constants.ts'
import {
  parseCredentials,
  parseLoginCredentials,
} from '../../../../../backend/src/services/auth.service.ts'

const ADA = { email: 'ada@example.org', password: 'correct horse' }

describe('parseCredentials', () => {
  it('normalise l’email : espaces retirés, minuscules', () => {
    expect(parseCredentials({ email: '  Ada@Example.ORG ', password: 'correct horse' })).toEqual({
      ok: true,
      credentials: ADA,
    })
  })

  it.each([
    ['sans corps', undefined, MESSAGES.invalidEmail],
    ['email absent', { password: 'correct horse' }, MESSAGES.invalidEmail],
    ['email invalide', { email: 'ada', password: 'correct horse' }, MESSAGES.invalidEmail],
    ['email non texte', { email: 42, password: 'correct horse' }, MESSAGES.invalidEmail],
    ['mot de passe absent', { email: ADA.email }, MESSAGES.invalidPassword],
    ['mot de passe court', { email: ADA.email, password: '1234567' }, MESSAGES.invalidPassword],
    [
      'mot de passe trop long',
      { email: ADA.email, password: 'x'.repeat(129) },
      MESSAGES.invalidPassword,
    ],
    [
      'mot de passe de 8 espaces',
      { email: ADA.email, password: ' '.repeat(8) },
      MESSAGES.blankPassword,
    ],
    [
      'mot de passe de blancs',
      { email: ADA.email, password: ' \t \n    ' },
      MESSAGES.blankPassword,
    ],
  ])('refuse : %s', (_cas, body, error) => {
    expect(parseCredentials(body)).toEqual({ ok: false, error })
  })

  it('accepte un mot de passe de 8 à 128 caractères', () => {
    expect(parseCredentials({ email: ADA.email, password: 'x'.repeat(8) }).ok).toBe(true)
    expect(parseCredentials({ email: ADA.email, password: 'x'.repeat(128) }).ok).toBe(true)
  })

  it('garde les espaces d’un mot de passe qui n’est pas vide : rien n’est tronqué', () => {
    expect(parseCredentials({ email: ADA.email, password: '  pass word  ' })).toEqual({
      ok: true,
      credentials: { email: ADA.email, password: '  pass word  ' },
    })
  })
})

describe('parseLoginCredentials', () => {
  it('accepte un mot de passe court : la longueur minimale ne vaut qu’à l’inscription', () => {
    expect(parseLoginCredentials({ email: ' Test@Test.FR ', password: 'test' })).toEqual({
      ok: true,
      credentials: { email: 'test@test.fr', password: 'test' },
    })
  })

  it('accepte un identifiant qui n’est pas un email', () => {
    expect(parseLoginCredentials({ email: ' Test ', password: 'test' })).toEqual({
      ok: true,
      credentials: { email: 'test', password: 'test' },
    })
  })

  it.each([
    ['identifiant absent', { password: 'test' }, MESSAGES.invalidEmail],
    ['identifiant vide', { email: '   ', password: 'test' }, MESSAGES.invalidEmail],
    ['mot de passe absent', { email: ADA.email }, MESSAGES.invalidPassword],
    ['mot de passe vide', { email: ADA.email, password: '' }, MESSAGES.invalidPassword],
    [
      'mot de passe trop long',
      { email: ADA.email, password: 'x'.repeat(129) },
      MESSAGES.invalidPassword,
    ],
  ])('refuse : %s', (_cas, body, error) => {
    expect(parseLoginCredentials(body)).toEqual({ ok: false, error })
  })
})
