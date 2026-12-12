<script setup lang="ts">
// Correction de l'exercice, sous les indices : réservée aux abonnés Premium.
// Sans compte : l'offre Premium d'emblée. Connecté : « Afficher » la demande au serveur,
// seul juge de l'abonnement (403 : l'offre à la place).
import type { PublicExercise } from '@scalar/shared/api'
import { trackEvent } from '~/services/analytics'
import { fetchSolution } from '~/services/tracks'
import { useAuthStore } from '~/stores/auth'

interface Props {
  exercise: PublicExercise
}

const { exercise } = defineProps<Props>()

const auth = useAuthStore()
const code = ref<string | null>(null)
const status = ref<'hidden' | 'loading' | 'shown' | 'denied' | 'error'>('hidden')

const locked = computed(() => status.value === 'denied' || (auth.loaded && !auth.account))
const source = computed(() => `\`\`\`\n${code.value ?? ''}\n\`\`\``)

async function show() {
  if (code.value !== null) {
    status.value = 'shown'
    return
  }
  status.value = 'loading'
  try {
    code.value = await fetchSolution(exercise)
    status.value = 'shown'
    trackEvent('solution-affichee', {
      parcours: exercise.track.slug,
      exercice: `${exercise.chapter.slug}/${exercise.slug}`,
    })
  } catch (error: unknown) {
    const httpStatus = apiErrorStatus(error)
    status.value = httpStatus === 401 || httpStatus === 403 ? 'denied' : 'error'
  }
}
</script>

<template>
  <div
    v-if="status === 'shown'"
    class="rounded-control border-border bg-surface flex flex-col gap-2.5 border px-4 py-3.5"
  >
    <div class="flex items-center justify-between gap-3">
      <p class="text-small text-primary flex items-center gap-2 font-semibold">
        <Icon name="lucide:file-code" class="size-4" />
        Correction
      </p>
      <button
        type="button"
        class="text-meta text-primary min-h-11 cursor-pointer font-semibold md:min-h-0"
        @click="status = 'hidden'"
      >
        Masquer
      </button>
    </div>
    <ContentRichText
      :source="source"
      :language="exercise.track.programmingLanguage"
      variant="compact"
    />
    <p class="text-meta text-text-muted">
      Votre solution est juste dès que les tests passent, même écrite autrement.
    </p>
  </div>

  <div v-else class="flex flex-col gap-2">
    <div
      class="rounded-control border-border flex flex-wrap items-center justify-between gap-3 border px-4 py-3.5"
    >
      <p class="text-ui text-text-muted flex items-center gap-2">
        <Icon name="lucide:lock" class="size-4 shrink-0" />
        <template v-if="locked">Correction — réservée aux abonnés Premium</template>
        <template v-else>Correction — la réponse complète</template>
      </p>
      <NuxtLink
        v-if="locked"
        to="/premium"
        class="bg-primary text-on-primary text-small hover:bg-primary/90 rounded-lg px-3 py-1.75 font-semibold"
      >
        Voir l’offre Premium
      </NuxtLink>
      <button
        v-else
        type="button"
        :disabled="status === 'loading'"
        class="border-border bg-surface text-small text-text hover:bg-surface-muted cursor-pointer rounded-lg border px-3 py-1.75 font-semibold disabled:cursor-wait disabled:opacity-60"
        @click="show"
      >
        Afficher
      </button>
    </div>
    <p v-if="status === 'error'" role="alert" class="text-meta text-danger">
      La correction est indisponible pour l’instant. Réessayez plus tard.
    </p>
  </div>
</template>
