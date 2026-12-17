import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { fakeHasher, TEST_JWT_SECRET } from '../../../../fixtures/backend/auth.fixtures.ts'
import { REFRESH_COOKIE, ACCESS_COOKIE } from '../../../../../backend/src/constants.ts'
import type { SessionSettings } from '../../../../../backend/src/http/require-auth.ts'
import { currentUser, requireAuth } from '../../../../../backend/src/http/require-auth.ts'
import { InMemoryRefreshTokenRepository } from '../../../../../backend/src/repository/refresh-token.repository.ts'
import { InMemoryUserRepository } from '../../../../../backend/src/repository/user.repository.ts'
import { AuthService } from '../../../../../backend/src/service/auth.service.ts'
import { AccessTokenService } from '../../../../../backend/src/service/access-token.service.ts'

// Horloge des jetons : avancee pour faire expirer le jeton d'acces.
let clock = new Date()
const tokens = new AccessTokenService(TEST_JWT_SECRET, 900, () => clock)
const settings: SessionSettings = {
  auth: new AuthService(
    new InMemoryUserRepository(),
    fakeHasher,
    tokens,
    new InMemoryRefreshTokenRepository(),
    () => clock,
  ),
  tokens,
  secureCookie: true,
}

let server: Server
let base: string
let token: string
let refreshToken: string
let userId: string

beforeAll(async () => {
  const app = express()
  app.get('/required', requireAuth(settings), (_req, res) => {
    res.json(currentUser(res))
  })
  app.get('/unprotected', (_req, res) => {
    res.json(currentUser(res))
  })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const outcome = await settings.auth.register({ email: 'ada@example.org', password: 'x' })
  if (outcome.status !== 'registered') {
    throw new Error(outcome.status)
  }
  token = outcome.session.token
  refreshToken = outcome.session.refreshToken
  userId = outcome.session.user.id
})

afterAll(
  () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    }),
)

const get = (path: string, cookie?: string, refresh?: string) => {
  const cookies = [
    cookie === undefined ? null : `${ACCESS_COOKIE}=${cookie}`,
    refresh === undefined ? null : `${REFRESH_COOKIE}=${refresh}`,
  ].filter((value) => value !== null)
  return fetch(`${base}${path}`, {
    headers: cookies.length > 0 ? { cookie: cookies.join('; ') } : {},
  })
}

describe('requireAuth', () => {
  it('pose le compte connecté pour la suite de la requête', async () => {
    const res = await get('/required', token)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: userId, email: 'ada@example.org' })
  })

  it('401 sans cookie, sans effacer de cookie', async () => {
    const res = await get('/required')

    expect(res.status).toBe(401)
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it('401 avec un cookie invalide, et l’efface', async () => {
    const res = await get('/required', 'pas-un-jeton')

    expect(res.status).toBe(401)
    expect(res.headers.getSetCookie()[0]).toMatch(new RegExp(`^${ACCESS_COOKIE}=;`))
  })

  it('un jeton d’accès valide ne pose aucun cookie', async () => {
    const res = await get('/required', token, refreshToken)

    expect(res.status).toBe(200)
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it.each([
    ['absent', undefined],
    ['invalide', 'pas-un-jeton'],
  ])('jeton d’accès %s : le jeton de rafraichissement en pose un nouveau', async (_cas, access) => {
    const res = await get('/required', access, refreshToken)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: userId })
    const [cookie] = res.headers.getSetCookie()
    expect(cookie).toMatch(new RegExp(`^${ACCESS_COOKIE}=[^;]+;`))
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
  })

  it('jeton d’accès expiré : renouvelé sans bruit, et le nouveau suffit ensuite', async () => {
    clock = new Date(clock.getTime() + 900 * 1000)
    try {
      expect((await get('/required', token)).status).toBe(401)

      const res = await get('/required', token, refreshToken)
      expect(res.status).toBe(200)
      const renewed = /^[^=]+=([^;]+);/.exec(res.headers.getSetCookie()[0]!)![1]!
      expect((await get('/required', renewed)).status).toBe(200)
    } finally {
      clock = new Date(clock.getTime() - 900 * 1000)
    }
  })

  it('401 si les deux jetons sont invalides, et efface les deux cookies', async () => {
    const res = await get('/required', 'pas-un-jeton', 'pas-un-jeton-non-plus')

    expect(res.status).toBe(401)
    const cleared = res.headers.getSetCookie()
    expect(cleared[0]).toMatch(new RegExp(`^${ACCESS_COOKIE}=;`))
    expect(cleared[1]).toMatch(new RegExp(`^${REFRESH_COOKIE}=;`))
  })
})

describe('currentUser', () => {
  it('lève sur une route qui n’est pas protégée : un oubli de requireAuth ne passe pas inaperçu', async () => {
    expect((await get('/unprotected', token)).status).toBe(500)
  })
})
