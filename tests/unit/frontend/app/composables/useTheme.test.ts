import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from '../../../../../frontend/app/composables/useTheme'
import { usePreferencesStore } from '../../../../../frontend/app/stores/preferences'

function systemIsDark(dark: boolean) {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: dark } as MediaQueryList)
}

describe('useTheme', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.documentElement.removeAttribute('data-theme')
  })

  it('change le thème affiché dès le premier clic, système clair ou sombre', () => {
    for (const dark of [false, true]) {
      document.documentElement.removeAttribute('data-theme')
      usePreferencesStore().setTheme('system')
      systemIsDark(dark)

      useTheme().cycle()

      expect(document.documentElement.getAttribute('data-theme')).toBe(dark ? 'light' : 'dark')
    }
  })

  it('alterne ensuite clair et sombre à chaque clic', () => {
    systemIsDark(false)
    const theme = useTheme()

    theme.cycle()
    expect(usePreferencesStore().theme).toBe('dark')
    theme.cycle()
    expect(usePreferencesStore().theme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })
})
