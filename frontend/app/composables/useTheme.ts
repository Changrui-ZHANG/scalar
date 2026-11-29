import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import type { ThemeChoice } from '~/types/storage'
import { THEME_STORAGE_KEY } from '~/utils/storage'
import { usePreferencesStore } from '~/stores/preferences'

export const THEME_INIT_SCRIPT = `try {
  var t = localStorage.getItem('${THEME_STORAGE_KEY}');
  if (t === 'light' || t === 'dark') {
    document.documentElement.setAttribute('data-theme', t);
  }
} catch (e) {}`

export interface ThemeState {
  readonly choice: ComputedRef<ThemeChoice>
  readonly label: ComputedRef<string>
  cycle(): void
}

export function useTheme(): ThemeState {
  const preferences = usePreferencesStore()

  const choice = computed<ThemeChoice>(() => preferences.theme)

  // Thème affiché en ce moment : celui posé sur <html>, sinon celui du système.
  function displayedTheme(): 'light' | 'dark' {
    if (!import.meta.client) {
      return 'light'
    }
    const applied = document.documentElement.getAttribute('data-theme')
    if (applied === 'light' || applied === 'dark') {
      return applied
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }

  const label = computed(() => {
    switch (choice.value) {
      case 'light':
        return 'Thème : clair'
      case 'dark':
        return 'Thème : sombre'
      case 'system':
      default:
        return 'Thème : système'
    }
  })

  // Chaque clic passe au thème inverse de celui affiché. Un cycle système → clair → sombre
  // aurait un clic sans effet visible, le système étant forcément clair ou sombre.
  function cycle(): void {
    const next: ThemeChoice = displayedTheme() === 'dark' ? 'light' : 'dark'
    preferences.setTheme(next)

    if (import.meta.client) {
      document.documentElement.setAttribute('data-theme', next)
    }
  }

  return {
    choice,
    label,
    cycle,
  }
}
