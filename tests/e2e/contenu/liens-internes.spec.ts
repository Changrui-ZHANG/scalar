// spec: specs/contenu-positionnement.md
// seed: tests/e2e/seed.spec.ts

import { test, expect } from '@playwright/test'

const PREMIUM_LESSONS = [
  '/parcours/javascript/prototypes/lecon/prototypes',
  '/parcours/javascript/proxy-et-reflect/lecon/proxy-et-reflect',
  '/parcours/javascript/dotenv/lecon/dotenv',
  '/parcours/javascript/express/lecon/express',
  '/parcours/typescript/tsc-et-tsconfig/lecon/tsc-et-tsconfig',
]

function internalLinks(html: string): string[] {
  const hrefs = [...html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)].map((match) =>
    match[1].replaceAll('&amp;', '&'),
  )
  const paths = hrefs
    .filter((href) => href.startsWith('/') && !href.startsWith('//'))
    .map((href) => href.split('#')[0])
    .filter((href) => href !== '' && !href.startsWith('/_nuxt') && !href.startsWith('/api'))
  return [...new Set(paths)]
}

test.describe('Leçons, enchaînement et complétion', () => {
  test('aucun lien interne du contenu n\'est cassé', async ({ request }) => {
    // 1. Depuis /parcours, collecter les href internes de chaque page /parcours/… visitée, et les demander sans suivre les redirections
    const queue = ['/parcours']
    const visited = new Set<string>()
    const statuses = new Map<string, number>()

    while (queue.length > 0) {
      const url = queue.shift() as string
      if (visited.has(url)) continue
      visited.add(url)

      const response = await request.get(url, { maxRedirects: 0 })
      statuses.set(url, response.status())

      if (response.status() === 200 && url.startsWith('/parcours')) {
        queue.push(...internalLinks(await response.text()).filter((link) => !visited.has(link)))
      }
    }

    expect(visited.size).toBeGreaterThan(20)

    // Aucune adresse ne répond 404 ou 5xx
    const broken = [...statuses].filter(([, status]) => status === 404 || status >= 500)
    expect(broken).toEqual([])

    // Les seuls 403 sont les cinq leçons Premium connues
    const forbidden = [...statuses].filter(([, status]) => status === 403).map(([url]) => url)
    expect(forbidden.sort()).toEqual([...PREMIUM_LESSONS].sort())
  })
})
