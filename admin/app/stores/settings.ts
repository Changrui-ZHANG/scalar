/** Onglet Paramètres : relu à chaque visite, la page garde sa propre copie modifiable. */

export const useSettingsStore = defineStore('settings', () => {
  const api = useApi()
  const view = ref<SettingsView | null>(null)
  const freeModels = ref<readonly FreeModel[]>([])
  /** Message d'erreur si OpenRouter n'a pas donné sa liste : la saisie libre reste possible. */
  const freeModelsError = ref<string | null>(null)

  async function load(): Promise<void> {
    const result = await api<SettingsView>('/admin/settings')
    if (!result.ok) {
      throw createError({
        statusCode: result.status ?? 503,
        statusMessage: result.message,
        fatal: true,
      })
    }
    view.value = result.data
  }

  async function loadFreeModels(): Promise<void> {
    const result = await api<readonly FreeModel[]>('/admin/settings/free-models')
    if (result.ok) {
      freeModels.value = result.data
      freeModelsError.value = null
    } else {
      freeModels.value = []
      freeModelsError.value = result.message
    }
  }

  async function save(input: SettingsInput): Promise<ApiResult<Settings>> {
    const result = await api<Settings>('/admin/settings', { method: 'PUT', body: { ...input } })
    if (result.ok && view.value) {
      view.value = { ...view.value, settings: result.data }
    }
    return result
  }

  return { view, freeModels, freeModelsError, load, loadFreeModels, save }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useSettingsStore, import.meta.hot))
}
