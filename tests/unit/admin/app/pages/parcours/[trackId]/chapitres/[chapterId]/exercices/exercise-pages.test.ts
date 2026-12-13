import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CodeField from '../../../../../../../../../../admin/app/components/CodeField.vue'
import ExerciseForm from '../../../../../../../../../../admin/app/components/ExerciseForm.vue'
import { useRouteExercise } from '../../../../../../../../../../admin/app/composables/useRouteRecord'
import NewExercisePage from '../../../../../../../../../../admin/app/pages/parcours/[trackId]/chapitres/[chapterId]/exercices/nouveau.vue'
import EditExercisePage from '../../../../../../../../../../admin/app/pages/parcours/[trackId]/chapitres/[chapterId]/exercices/[exerciseId].vue'
import type { Chapter, Exercise } from '../../../../../../../../../../admin/app/utils/content'
import type { ExerciseInput } from '../../../../../../../../../../admin/app/utils/schemas'

const apiMock = vi.hoisted(() => vi.fn())

mockNuxtImport('useApi', () => () => apiMock)

const CHAPTER = { id: 2 } as Chapter
const CHAPTER_URL = '/parcours/1/chapitres/2'
const EXERCISE_URL = `${CHAPTER_URL}/exercices/3`

const EXERCISE: Exercise = {
  id: 3,
  chapterId: 2,
  slug: 'somme',
  position: 1,
  title: 'Somme',
  instructions: 'Additionnez.',
  functionName: 'somme',
  starterCode: 'function somme() {}\n',
  solutionCode: 'function somme() { return 5 }\n',
  hints: [],
  testCases: [{ arguments: [], expectedResult: 5, description: null, isHidden: false }],
  generatedByAi: false,
  solutionCheckStatus: 'passed',
  status: 'draft',
}

const INPUT: ExerciseInput = {
  title: 'Somme',
  slug: 'somme',
  statement: 'Additionnez.',
  functionName: 'somme',
  starterCode: 'function somme() {}\n',
  solutionCode: 'function somme() { return 5 }\n',
  hints: '',
  testCases: [{ args: '[]', expected: '5', label: '', isHidden: false }],
  status: 'draft',
}

function serve(exercise: Exercise) {
  const data: Record<string, unknown> = {
    '/auth/me': { id: 'a', email: 'admin@scalar.test', role: 'admin' },
    '/admin/tracks/1': {
      id: 1,
      slug: 'javascript',
      position: 1,
      name: 'JavaScript',
      summary: 'Le langage.',
      programmingLanguage: 'javascript',
      status: 'published',
    },
    '/admin/tracks/1/chapters/2': {
      id: 2,
      trackId: 1,
      slug: 'bases',
      level: 'beginner',
      position: 1,
      title: 'Bases',
      summary: 'Les bases.',
      status: 'published',
    },
    '/admin/exercises/3': exercise,
  }
  apiMock.mockImplementation(async (path: string) =>
    path in data
      ? { ok: true, data: data[path] }
      : { ok: false, status: 404, message: 'Introuvable.' },
  )
}

const currentPath = () => useRouter().currentRoute.value.path

beforeEach(() => {
  apiMock.mockReset()
  serve(EXERCISE)
})

describe('page de création d’un exercice', () => {
  const mountPage = () =>
    mountSuspended(NewExercisePage, { route: `${CHAPTER_URL}/exercices/nouveau` })

  it('crée l’exercice dans le chapitre de l’URL', async () => {
    const wrapper = await mountPage()
    apiMock.mockResolvedValue({ ok: true, data: EXERCISE })

    await wrapper.findComponent(ExerciseForm).props('save')(INPUT)

    const [path, options] = apiMock.mock.lastCall as [string, { method: string }]
    expect([options.method, path]).toEqual(['POST', '/admin/chapters/2/exercises'])
  })

  it('ouvre l’exercice créé pour pouvoir le vérifier', async () => {
    const wrapper = await mountPage()

    wrapper.findComponent(ExerciseForm).vm.$emit('saved', EXERCISE)

    await vi.waitFor(() => expect(currentPath()).toBe(EXERCISE_URL))
  })

  describe('« Générer avec l’IA »', () => {
    const generateButton = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
      wrapper.findAll('button').find((b) => b.text().includes('Générer avec l’IA'))!

    async function typeTitle(wrapper: Awaited<ReturnType<typeof mountPage>>, title: string) {
      await wrapper.find('input[placeholder="Aire d’un rectangle"]').setValue(title)
      await flushPromises()
    }

    it('reste désactivé tant que le titre est vide', async () => {
      const wrapper = await mountPage()

      expect(generateButton(wrapper).attributes('disabled')).toBeDefined()
      await typeTitle(wrapper, '   ')
      expect(generateButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('est placé juste au-dessus du titre', async () => {
      const html = (await mountPage()).html()

      expect(html.indexOf('Générer avec l’IA')).toBeGreaterThan(-1)
      expect(html.indexOf('Générer avec l’IA')).toBeLessThan(html.indexOf('>Titre'))
    })

    it('remplit le formulaire avec l’exercice proposé par l’IA, sans rien enregistrer', async () => {
      const wrapper = await mountPage()
      await typeTitle(wrapper, 'Aire d’un rectangle')
      apiMock.mockResolvedValue({
        ok: true,
        data: {
          exercise: {
            slug: 'aire-rectangle',
            title: 'Titre reformulé par l’IA',
            instructions: 'Écris `aire(longueur, largeur)`.',
            functionName: 'aire',
            starterCode: 'function aire(longueur, largeur) {}',
            solutionCode: 'function aire(longueur, largeur) { return longueur * largeur }',
            hints: ['Multiplie.'],
            testCases: [
              { arguments: [5, 4], expectedResult: 20, description: null, isHidden: false },
            ],
          },
          solutionCheck: { passed: true, checks: [], stderr: '' },
        },
      })

      await generateButton(wrapper).trigger('click')
      await flushPromises()

      const [path, options] = apiMock.mock.lastCall as [string, { method: string; body: unknown }]
      expect([options.method, path]).toEqual(['POST', '/admin/chapters/2/exercises/draft'])
      expect(options.body).toEqual({ topic: 'Aire d’un rectangle' })
      expect(currentPath()).toBe(`${CHAPTER_URL}/exercices/nouveau`)
      const value = (selector: string) => (wrapper.find(selector).element as HTMLInputElement).value
      expect(value('input[placeholder="Aire d’un rectangle"]')).toBe('Aire d’un rectangle')
      expect(value('input[placeholder="area"]')).toBe('aire')
      const code = wrapper.findAllComponents(CodeField).map((c) => c.props('modelValue'))
      expect(code).toContain('function aire(longueur, largeur) { return longueur * largeur }')
      expect(code).toContain('Écris `aire(longueur, largeur)`.')
      expect(wrapper.html()).toContain('[5,4]')
    })

    it('crée ensuite l’exercice avec la marque de l’IA', async () => {
      const wrapper = await mountPage()
      await typeTitle(wrapper, 'Aire d’un rectangle')
      apiMock.mockResolvedValue({
        ok: true,
        data: {
          exercise: {
            slug: 'aire-rectangle',
            title: 'Aire',
            instructions: 'Écris `aire`.',
            functionName: 'aire',
            starterCode: 'function aire(a, b) {}',
            solutionCode: 'function aire(a, b) { return a * b }',
            hints: [],
            testCases: [
              { arguments: [5, 4], expectedResult: 20, description: null, isHidden: false },
            ],
          },
          solutionCheck: { passed: true, checks: [], stderr: '' },
        },
      })
      await generateButton(wrapper).trigger('click')
      await flushPromises()
      apiMock.mockResolvedValue({ ok: true, data: EXERCISE })

      await wrapper.find('form').trigger('submit')
      await flushPromises()

      const [path, options] = apiMock.mock.lastCall as [string, { body: Record<string, unknown> }]
      expect(path).toBe('/admin/chapters/2/exercises')
      expect(options.body).toMatchObject({ functionName: 'aire', generatedByAi: true })
    })

    it('reste sur la page, titre conservé, si l’IA est indisponible', async () => {
      const wrapper = await mountPage()
      await typeTitle(wrapper, 'Somme d’un tableau')
      apiMock.mockResolvedValue({ ok: false, status: 503, message: 'L’IA est indisponible.' })

      await generateButton(wrapper).trigger('click')
      await flushPromises()

      expect(currentPath()).toBe(`${CHAPTER_URL}/exercices/nouveau`)
      const title = wrapper.find('input[placeholder="Aire d’un rectangle"]')
      expect((title.element as HTMLInputElement).value).toBe('Somme d’un tableau')
    })
  })
})

describe('page d’édition d’un exercice', () => {
  const mountPage = () => mountSuspended(EditExercisePage, { route: EXERCISE_URL })

  it('montre la vérification et enregistre sur le bon exercice', async () => {
    const wrapper = await mountPage()
    expect(wrapper.text()).toContain('Vérifier la solution')
    expect(wrapper.text()).toContain('Vérifiée')
    apiMock.mockResolvedValue({ ok: true, data: EXERCISE })

    await wrapper.findComponent(ExerciseForm).props('save')(INPUT)

    const [path, options] = apiMock.mock.lastCall as [string, { method: string }]
    expect([options.method, path]).toEqual(['PATCH', '/admin/exercises/3'])
  })

  it('reste sur la page après l’enregistrement et montre le nouveau statut', async () => {
    const wrapper = await mountPage()

    wrapper
      .findComponent(ExerciseForm)
      .vm.$emit('saved', { ...EXERCISE, solutionCheckStatus: 'not_checked' })
    await flushPromises()

    expect(currentPath()).toBe(EXERCISE_URL)
    expect(wrapper.text()).toContain('Non vérifiée')
  })

  describe('« Générer avec l’IA » sur un exercice existant', () => {
    const generateButton = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
      wrapper.findAll('button').find((b) => b.text().includes('Générer avec l’IA'))
    const field = (wrapper: Awaited<ReturnType<typeof mountPage>>, label: string) =>
      wrapper.findAllComponents(CodeField).find((f) => f.props('label') === label)!
    const PROPOSAL = {
      exercise: {
        slug: 'somme-ia',
        title: 'Autre titre',
        instructions: '## Somme\n\nÉcris `somme(a, b)` qui renvoie `a + b`.',
        functionName: 'somme',
        starterCode: 'function somme(a, b) {}',
        solutionCode: 'function somme(a, b) { return a + b }',
        hints: ['Utilise +.'],
        testCases: [{ arguments: [2, 3], expectedResult: 5, description: null, isHidden: false }],
      },
      solutionCheck: { passed: true, checks: [], stderr: '' },
    }

    it('est placé juste au-dessus du titre', async () => {
      const wrapper = await mountPage()
      const html = wrapper.html()

      expect(generateButton(wrapper)).toBeDefined()
      expect(html.indexOf('Générer avec l’IA')).toBeLessThan(html.indexOf('>Titre'))
    })

    it('rédige l’énoncé et la solution à partir du titre, sans rien enregistrer', async () => {
      const wrapper = await mountPage()
      apiMock.mockResolvedValue({ ok: true, data: PROPOSAL })

      await generateButton(wrapper)!.trigger('click')
      await flushPromises()

      const [path, options] = apiMock.mock.lastCall as [string, { method: string; body: unknown }]
      expect([options.method, path]).toEqual(['POST', '/admin/chapters/2/exercises/draft'])
      expect(options.body).toEqual({ topic: 'Somme', functionName: 'somme' })
      expect(field(wrapper, 'Énoncé, en Markdown').props('modelValue')).toBe(
        PROPOSAL.exercise.instructions,
      )
      expect(field(wrapper, 'Solution').props('modelValue')).toBe(PROPOSAL.exercise.solutionCode)
      expect(currentPath()).toBe(EXERCISE_URL)
    })

    it('ne touche qu’à l’énoncé et à la solution : titre, fonction, code de départ et cas restent', async () => {
      const wrapper = await mountPage()
      apiMock.mockResolvedValue({ ok: true, data: PROPOSAL })

      await generateButton(wrapper)!.trigger('click')
      await flushPromises()

      const value = (selector: string) => (wrapper.find(selector).element as HTMLInputElement).value
      expect(value('input[placeholder="Aire d’un rectangle"]')).toBe('Somme')
      expect(value('input[placeholder="area"]')).toBe('somme')
      expect(field(wrapper, 'Code de départ').props('modelValue')).toBe(EXERCISE.starterCode)
      expect(wrapper.html()).not.toContain('[2,3]')
    })

    it('garde l’énoncé actuel si l’IA est indisponible', async () => {
      const wrapper = await mountPage()
      apiMock.mockResolvedValue({ ok: false, status: 503, message: 'L’IA est indisponible.' })

      await generateButton(wrapper)!.trigger('click')
      await flushPromises()

      expect(field(wrapper, 'Énoncé, en Markdown').props('modelValue')).toBe('Additionnez.')
      expect(field(wrapper, 'Solution').props('modelValue')).toBe(EXERCISE.solutionCode)
    })
  })

  async function typeSolution(wrapper: Awaited<ReturnType<typeof mountPage>>, code: string) {
    const solution = wrapper
      .findAllComponents(CodeField)
      .find((field) => field.props('label') === 'Solution')
    solution!.vm.$emit('update:modelValue', code)
    await flushPromises()
  }

  async function clickCheck(wrapper: Awaited<ReturnType<typeof mountPage>>) {
    const button = wrapper.findAll('button').find((b) => b.text().includes('Vérifier la solution'))
    await button!.trigger('click')
    await flushPromises()
  }

  it('vérifie la solution du formulaire : enregistre d’abord, puis vérifie', async () => {
    const wrapper = await mountPage()
    await typeSolution(wrapper, 'function somme() { return 6 }\n')
    apiMock.mockReset()
    apiMock.mockImplementation(async (path: string, options: { method: string }) =>
      options.method === 'PATCH'
        ? { ok: true, data: { ...EXERCISE, solutionCheckStatus: 'not_checked' } }
        : { ok: true, data: { exercise: EXERCISE, passed: true, checks: [], stderr: '' } },
    )

    await clickCheck(wrapper)

    const calls = apiMock.mock.calls as [string, { method: string; body?: Exercise }][]
    expect(calls.map(([path, options]) => [options.method, path])).toEqual([
      ['PATCH', '/admin/exercises/3'],
      ['POST', '/admin/exercises/3/solution-check'],
    ])
    expect(calls[0]![1].body!.solutionCode).toBe('function somme() { return 6 }\n')
  })

  it('ne vérifie pas quand l’enregistrement est refusé', async () => {
    const wrapper = await mountPage()
    apiMock.mockReset()
    apiMock.mockResolvedValue({ ok: false, status: 409, message: 'Exercice publié : code figé.' })

    await clickCheck(wrapper)

    const paths = (apiMock.mock.calls as [string][]).map(([path]) => path)
    expect(paths).not.toContain('/admin/exercises/3/solution-check')
  })

  it('ne vérifie pas un formulaire invalide', async () => {
    const wrapper = await mountPage()
    await typeSolution(wrapper, '')
    apiMock.mockReset()

    await clickCheck(wrapper)

    expect(apiMock).not.toHaveBeenCalled()
  })

  const backLinks = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
    wrapper
      .findAll('a')
      .filter((a) => a.text().includes('Retour à la démo'))
      .map((a) => a.attributes('href')?.replace(/^\/admin/, ''))

  it('venue de la démo : propose de revenir au même exercice de la démo', async () => {
    const wrapper = await mountSuspended(EditExercisePage, { route: `${EXERCISE_URL}?demo=1` })

    expect(backLinks(wrapper)).toEqual(['/parcours/1/apercu/exercices/3?demo=1'])
  })

  it('le fil d’Ariane ramène au parcours et au chapitre de l’exercice', async () => {
    const nav = (await mountPage()).find('nav[aria-label="Fil d’Ariane"]')

    const hrefs = nav.findAll('a').map((a) => a.attributes('href')?.replace(/^\/admin/, ''))
    expect(hrefs).toEqual(['/parcours', '/parcours/1', CHAPTER_URL, EXERCISE_URL])
    expect(nav.text()).toContain('Somme')
  })

  it('signale un brouillon généré par l’IA, à relire', async () => {
    serve({ ...EXERCISE, generatedByAi: true })

    expect((await mountPage()).text()).toContain('Générer par l’IA')
  })

  describe('« Générer par l’IA »', () => {
    const aiButton = (wrapper: Awaited<ReturnType<typeof mountPage>>) =>
      wrapper.findAll('button').find((b) => b.text().includes('Générer par l’IA'))

    it('est un bouton placé juste au-dessus du bloc de l’exercice, plus dans la barre du haut', async () => {
      serve({ ...EXERCISE, generatedByAi: true })
      const wrapper = await mountPage()

      expect(aiButton(wrapper)).toBeDefined()
      const form = wrapper.find('form')
      const html = form.html()
      expect(html).toContain('Générer par l’IA')
      expect(html.indexOf('Générer par l’IA')).toBeLessThan(html.indexOf('>Titre'))
      expect(wrapper.text().split('Générer par l’IA').length - 1).toBe(1)
    })

    it('est actif dès l’ouverture de la page, en vrai bouton plein', async () => {
      serve({ ...EXERCISE, generatedByAi: true })
      const button = aiButton(await mountPage())!

      expect(button.attributes('disabled')).toBeUndefined()
      expect(button.attributes('type')).toBe('button')
      expect(button.classes()).toContain('bg-warning')
    })

    it('remplace « Générer avec l’IA » : un seul bouton d’IA', async () => {
      serve({ ...EXERCISE, generatedByAi: true })
      const wrapper = await mountPage()

      expect(
        wrapper.findAll('button').filter((b) => b.text().includes('Générer avec l’IA')),
      ).toEqual([])
    })

    it('au clic, lit le titre et réécrit l’énoncé et la solution', async () => {
      serve({ ...EXERCISE, generatedByAi: true })
      const wrapper = await mountPage()
      apiMock.mockResolvedValue({
        ok: true,
        data: {
          exercise: {
            slug: 'somme',
            title: 'Somme',
            instructions: 'Écris `somme()` qui renvoie 5.',
            functionName: 'somme',
            starterCode: 'function somme() {}',
            solutionCode: 'function somme() { return 2 + 3 }',
            hints: [],
            testCases: [{ arguments: [], expectedResult: 5, description: null, isHidden: false }],
          },
          solutionCheck: { passed: true, checks: [], stderr: '' },
        },
      })

      await aiButton(wrapper)!.trigger('click')
      await flushPromises()

      const [path, options] = apiMock.mock.lastCall as [string, { method: string; body: unknown }]
      expect([options.method, path]).toEqual(['POST', '/admin/chapters/2/exercises/draft'])
      expect(options.body).toEqual({ topic: 'Somme', functionName: 'somme' })
      const code = wrapper.findAllComponents(CodeField)
      const valueOf = (label: string) =>
        code.find((f) => f.props('label') === label)!.props('modelValue')
      expect(valueOf('Énoncé, en Markdown')).toBe('Écris `somme()` qui renvoie 5.')
      expect(valueOf('Solution')).toBe('function somme() { return 2 + 3 }')
      expect(currentPath()).toBe(EXERCISE_URL)
    })
  })

  it('ne signale rien pour un exercice écrit à la main', async () => {
    expect((await mountPage()).text()).not.toContain('Générer par l’IA')
  })

  it('hors démo : pas de retour à la démo', async () => {
    const wrapper = await mountPage()

    expect(backLinks(wrapper)).toEqual([])
  })

  it('trouve l’exercice du chapitre de l’URL', async () => {
    await useRouter().push(EXERCISE_URL)

    expect(await useRouteExercise(CHAPTER)).toEqual(EXERCISE)
  })

  it('renvoie 404 pour un exercice d’un autre chapitre', async () => {
    serve({ ...EXERCISE, chapterId: 99 })
    await useRouter().push(EXERCISE_URL)

    await expect(useRouteExercise(CHAPTER)).rejects.toMatchObject({ statusCode: 404 })
  })
})
