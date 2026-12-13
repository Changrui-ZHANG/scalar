import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CreateUserModal from '../../../../../admin/app/components/CreateUserModal.vue'
import { userInputSchema } from '../../../../../admin/app/utils/schemas'

const apiMock = vi.hoisted(() => vi.fn())

mockNuxtImport('useApi', () => () => apiMock)

beforeEach(() => {
  apiMock.mockReset()
  apiMock.mockResolvedValue({
    ok: true,
    data: {
      id: 'neo',
      email: 'neo@example.com',
      role: 'learner',
      premium: false,
      subscription: null,
    },
  })
  document.body.innerHTML = ''
})

describe('CreateUserModal', () => {
  it('crée le compte avec l’email et le mot de passe saisis, puis le signale', async () => {
    const wrapper = await mountSuspended(CreateUserModal, { attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await flushPromises()

    const email = document.querySelector<HTMLInputElement>('input[type="email"]')!
    email.value = ' Neo@Example.com '
    email.dispatchEvent(new Event('input'))
    const password = document.querySelector<HTMLInputElement>('input[autocomplete="new-password"]')!
    password.value = 'mot de passe solide'
    password.dispatchEvent(new Event('input'))
    document.querySelector<HTMLFormElement>('#create-user-form')!.requestSubmit()
    await flushPromises()
    await vi.waitFor(() => expect(apiMock).toHaveBeenCalled())

    expect(apiMock).toHaveBeenCalledWith('/admin/users', {
      method: 'POST',
      body: { email: 'neo@example.com', password: 'mot de passe solide' },
    })
    expect(wrapper.emitted('created')?.[0]?.[0]).toMatchObject({ email: 'neo@example.com' })
  })

  it('génère un mot de passe de 16 caractères sans caractères ambigus', async () => {
    const wrapper = await mountSuspended(CreateUserModal, { attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await flushPromises()

    const generate = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Générer'),
    )!
    generate.click()
    await flushPromises()

    const password = document.querySelector<HTMLInputElement>(
      'input[autocomplete="new-password"]',
    )!.value
    expect(password).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/)
  })
})

describe('userInputSchema', () => {
  it('met l’email en minuscules et refuse un mot de passe trop court', () => {
    expect(userInputSchema.parse({ email: ' Ada@Example.com ', password: '12345678' })).toEqual({
      email: 'ada@example.com',
      password: '12345678',
    })
    expect(
      userInputSchema.safeParse({ email: 'ada@example.com', password: '1234567' }).success,
    ).toBe(false)
    expect(userInputSchema.safeParse({ email: 'pas-un-email', password: '12345678' }).success).toBe(
      false,
    )
  })
})
