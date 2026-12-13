<script setup lang="ts">
import type { FormSubmitEvent, RadioGroupItem, SelectMenuItem } from '@nuxt/ui'

useSeoMeta({ title: 'Paramètres — Backoffice Scalar' })

const store = useSettingsStore()
const toast = useToast()

await store.load()
// La page ne s'affiche qu'une fois les paramètres lus : load lève une erreur sinon.
const view = computed(() => store.view!)

// Copie modifiable : rien ne part au serveur avant « Enregistrer ».
const state = reactive<SettingsInput>({ ...view.value.settings })
const saving = ref(false)

// La liste des modèles gratuits vient d'OpenRouter : on ne fait pas attendre la page pour elle.
onMounted(() => store.loadFreeModels())

const PROVIDER_ITEMS: RadioGroupItem[] = [
  {
    label: AI_PROVIDER_LABELS.openrouter,
    value: 'openrouter',
    description: 'Des modèles gratuits, au choix dans la liste. Plus lents, parfois moins fiables.',
  },
  {
    label: AI_PROVIDER_LABELS.anthropic,
    value: 'anthropic',
    description: 'Les modèles Claude : plus fiables, mais payants à l’usage.',
  },
]

// Modèle proposé quand on change de fournisseur, si l'environnement n'en donne pas d'autre.
const DEFAULT_MODELS: Readonly<Record<AiProvider, string>> = {
  openrouter: 'meta/muse-ember-1.1:free',
  anthropic: 'claude-opus-5-5',
}

function modelFor(provider: AiProvider): string {
  if (provider === view.value.settings.aiProvider) {
    return view.value.settings.aiModel
  }
  if (provider === view.value.defaults.aiProvider) {
    return view.value.defaults.aiModel
  }
  return DEFAULT_MODELS[provider]
}

function onProviderChange(provider: AiProvider) {
  state.aiModel = modelFor(provider)
}

const providerKeyMissing = computed(() => !view.value.services[PROVIDER_SERVICE[state.aiProvider]])

const modelItems = computed<SelectMenuItem[]>(() => {
  const items: SelectMenuItem[] = []
  for (const model of store.freeModels) {
    items.push({
      label: model.name,
      value: model.id,
      description: model.structuredOutputs
        ? `${model.id} · réponse au format imposé`
        : `${model.id} · format de réponse non garanti`,
    })
  }
  // Un modèle saisi à la main, ou retiré de la liste d'OpenRouter, reste visible.
  const known = store.freeModels.some((model) => model.id === state.aiModel)
  if (!known && state.aiModel !== '') {
    items.unshift({ label: state.aiModel, value: state.aiModel, description: 'Saisi à la main' })
  }
  return items
})

function onCreateModel(id: string) {
  state.aiModel = id.trim()
}

const changed = computed(() => {
  const saved = view.value.settings
  for (const key of Object.keys(saved) as (keyof Settings)[]) {
    if (state[key] !== saved[key]) {
      return true
    }
  }
  return false
})

const isDefault = computed(() => {
  const defaults = view.value.defaults
  for (const key of Object.keys(defaults) as (keyof Settings)[]) {
    if (state[key] !== defaults[key]) {
      return false
    }
  }
  return true
})

function restoreDefaults() {
  Object.assign(state, view.value.defaults)
}

function cancel() {
  Object.assign(state, view.value.settings)
}

async function onSubmit(event: FormSubmitEvent<SettingsInput>) {
  saving.value = true
  const result = await store.save(event.data)
  saving.value = false
  if (!result.ok) {
    toast.add({ title: result.message, color: 'error' })
    return
  }
  Object.assign(state, result.data)
  toast.add({
    title: 'Paramètres enregistrés : ils s’appliquent dès maintenant.',
    color: 'success',
  })
}
</script>

<template>
  <UDashboardPanel id="parametres">
    <template #header>
      <UDashboardNavbar title="Paramètres">
        <template #right>
          <UBadge
            v-if="changed"
            label="Modifications non enregistrées"
            color="warning"
            variant="subtle"
          />
          <UButton
            v-if="changed"
            label="Annuler"
            color="neutral"
            variant="outline"
            @click="cancel"
          />
          <UButton type="submit" form="settings-form" label="Enregistrer" :loading="saving" />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UForm
        id="settings-form"
        :schema="settingsInputSchema"
        :state="state"
        class="grid max-w-3xl gap-6"
        @submit="onSubmit"
      >
        <UCard>
          <template #header>
            <h2 class="text-base font-semibold">Génération d’exercices par IA</h2>
            <p class="text-muted text-sm">
              Le modèle qui rédige un brouillon quand vous cliquez sur « Générer avec l’IA » dans un
              chapitre. Le changement vaut pour la prochaine génération.
            </p>
          </template>

          <div class="grid gap-5">
            <UFormField label="Fournisseur" name="aiProvider">
              <URadioGroup
                v-model="state.aiProvider"
                :items="PROVIDER_ITEMS"
                variant="card"
                @update:model-value="onProviderChange($event as AiProvider)"
              />
            </UFormField>

            <UAlert
              v-if="providerKeyMissing"
              icon="i-lucide-key-round"
              color="warning"
              variant="subtle"
              title="La clé de ce fournisseur n’est pas configurée sur le serveur."
              description="Tant qu’elle manque, « Générer avec l’IA » répondra que l’IA est indisponible. Elle s’ajoute dans l’environnement du serveur, jamais ici."
            />

            <UFormField
              v-if="state.aiProvider === 'openrouter'"
              label="Modèle"
              name="aiModel"
              required
              help="Seuls les modèles gratuits qui savent répondre en JSON sont proposés. Ceux au format imposé rendent plus souvent un exercice valide. Un autre modèle d’OpenRouter peut être saisi à la main."
            >
              <USelectMenu
                v-model="state.aiModel"
                :items="modelItems"
                value-key="value"
                :loading="store.freeModels.length === 0 && !store.freeModelsError"
                create-item
                :search-input="{ placeholder: 'Chercher ou saisir un modèle…' }"
                class="w-full"
                @create="onCreateModel"
              />
              <p v-if="store.freeModelsError" class="text-warning mt-2 text-sm">
                Liste d’OpenRouter indisponible ({{ store.freeModelsError }}) : saisissez
                l’identifiant du modèle à la main.
              </p>
            </UFormField>

            <UFormField
              v-else
              label="Modèle"
              name="aiModel"
              required
              help="Identifiant d’un modèle Claude, ex. claude-opus-5-5 ou claude-sonnet-5-5."
            >
              <UInput
                v-model="state.aiModel"
                placeholder="claude-opus-5-5"
                class="w-full font-mono"
              />
            </UFormField>
          </div>
        </UCard>

        <UCard>
          <template #header>
            <h2 class="text-base font-semibold">Limites anti-abus</h2>
            <p class="text-muted text-sm">
              Au-delà, le site demande d’attendre avant de réessayer. Trop basses, elles gênent les
              apprenants d’une même école ou d’un même réseau ; trop hautes, elles laissent passer
              les abus.
            </p>
          </template>

          <div class="grid gap-5">
            <UFormField
              v-for="field in LIMIT_FIELDS"
              :key="field.name"
              :label="field.label"
              :name="field.name"
              :help="field.help"
              required
            >
              <UInputNumber v-model="state[field.name]" :min="1" :max="10000" class="w-40" />
            </UFormField>
          </div>
        </UCard>

        <div class="flex flex-wrap items-center gap-3">
          <UButton
            label="Rétablir les valeurs par défaut"
            icon="i-lucide-rotate-ccw"
            color="neutral"
            variant="outline"
            :disabled="isDefault"
            @click="restoreDefaults"
          />
          <span class="text-muted text-sm">
            Celles du serveur. Rien n’est enregistré avant « Enregistrer ».
          </span>
        </div>
      </UForm>

      <UCard class="max-w-3xl">
        <template #header>
          <h2 class="text-base font-semibold">Services configurés</h2>
          <p class="text-muted text-sm">
            Lecture seule. Les clés restent sur le serveur : elles ne s’affichent ni ne se modifient
            ici.
          </p>
        </template>

        <ul class="divide-default grid divide-y">
          <li
            v-for="service in SERVICES"
            :key="service.name"
            class="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div class="min-w-0">
              <p class="font-medium">{{ service.label }}</p>
              <p class="text-muted text-sm">{{ service.role }}</p>
              <p v-if="!view.services[service.name]" class="text-muted text-sm">
                À ajouter sur le serveur : <code>{{ service.variable }}</code
                >.
              </p>
            </div>
            <UBadge
              :label="view.services[service.name] ? 'Configuré' : 'Absent'"
              :icon="
                view.services[service.name] ? 'i-lucide-circle-check' : 'i-lucide-circle-minus'
              "
              :color="view.services[service.name] ? 'success' : 'neutral'"
              variant="subtle"
              class="shrink-0"
            />
          </li>
        </ul>
      </UCard>
    </template>
  </UDashboardPanel>
</template>
