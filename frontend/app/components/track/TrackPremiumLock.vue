<script setup lang="ts">
// Verrou d'une leçon ou d'un exercice Premium, affiché dans l'espace d'apprentissage
// à la place du contenu : l'en-tête et le plan du parcours restent visibles.
import { CHAPTER_LEVEL_LABELS } from '@scalar/shared/labels'
import type { Episode } from '~/types/episode'
import { usePageSeo } from '~/composables/usePageSeo'
import { useAuthStore } from '~/stores/auth'

interface Props {
  episode: Episode
}

const { episode } = defineProps<Props>()

const auth = useAuthStore()
const route = useRoute()

const text = computed(
  () =>
    `« ${episode.chapter.title} » est un chapitre de niveau ${CHAPTER_LEVEL_LABELS[episode.chapter.level].toLowerCase()}. ` +
    'Les niveaux débutant et intermédiaire sont gratuits ; avancé et écosystème sont réservés aux abonnés Premium.',
)

usePageSeo({
  title: [episode.title],
  description: text.value,
  type: 'website',
})

// Rendu serveur : la page garde le statut 403 de l'API, comme l'ancienne page d'erreur.
if (import.meta.server) {
  const event = useRequestEvent()
  if (event) {
    setResponseStatus(event, 403)
  }
}

// Un abonné non connecté retrouve son accès en se connectant, puis revient ici.
const loginPath = computed(() => `/connexion?redirect=${encodeURIComponent(route.fullPath)}`)
</script>

<template>
  <div class="flex min-h-full items-center justify-center px-4 py-16">
    <UiStatePanel icon="lucide:lock" title="Chapitre réservé aux abonnés Premium" :text="text">
      <template #actions>
        <UiButton to="/premium">Voir l’offre Premium</UiButton>
        <UiButton v-if="auth.loaded && !auth.account" variant="secondary" :to="loginPath">
          Se connecter
        </UiButton>
        <UiButton v-else variant="secondary" :to="`/parcours/${episode.trackSlug}`">
          Retour au parcours
        </UiButton>
      </template>
    </UiStatePanel>
  </div>
</template>
