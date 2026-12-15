<script setup lang="ts">
// Page d'erreur :
// - 404 : page introuvable ;
// - 403 : chapitre Premium ;
// - autre (API injoignable, 5xx) : contenu momentanément indisponible.
import type { NuxtError } from '#app'
import { useAuthStore } from '~/stores/auth'
import { pageTitle } from '~/utils/seo'

interface Props {
  error: NuxtError
}

const { error } = defineProps<Props>()

const isNotFound = computed(() => error.statusCode === 404)
// 403 : le seul refus du contenu public est un chapitre Premium.
const isPremium = computed(() => error.statusCode === 403)

const auth = useAuthStore()
const route = useRoute()
const notFoundCall = computed(() => `ouvrir("${route.path}")`)

useHead({
  title: computed(() =>
    pageTitle([
      isNotFound.value
        ? 'Page introuvable'
        : isPremium.value
          ? 'Chapitre réservé aux abonnés Premium'
          : 'Contenu momentanément indisponible',
    ]),
  ),
})

// En cas d'erreur, Nuxt affiche cette page à la place d'app.vue :
// on lit donc ici aussi la session, pour l'en-tête et le bouton « Se connecter ».
onMounted(() => {
  if (!auth.loaded) {
    auth.loadSession()
  }
})

// « Réessayer » : on efface l'erreur et on recharge la page, qui redemande ses données.
function retry() {
  clearError()
  reloadNuxtApp()
}
</script>

<template>
  <NuxtLayout name="default">
    <div class="flex items-center justify-center px-4 py-20 md:py-32">
      <UiStatePanel
        v-if="isNotFound"
        title="Page introuvable"
        text="Cette adresse ne mène à aucune page. Le lien est peut-être ancien, ou le contenu a été retiré."
      >
        <template #visual>
          <UiFailedTest
            :call="notFoundCall"
            received="404"
            expected="une page"
            received-text="rien à cette adresse"
          />
        </template>
        <template #actions>
          <UiButton to="/parcours">Voir les parcours</UiButton>
          <UiButton to="/" variant="secondary">Accueil</UiButton>
        </template>
      </UiStatePanel>

      <UiStatePanel
        v-else-if="isPremium"
        icon="lucide:lock"
        title="Chapitre réservé aux abonnés Premium"
        text="Les niveaux débutant et intermédiaire sont gratuits. Les niveaux avancé et écosystème sont réservés aux abonnés Premium."
      >
        <template #actions>
          <UiButton to="/premium">Voir l’offre Premium</UiButton>
          <!-- Un abonné non connecté retrouve son accès en se connectant. -->
          <UiButton
            v-if="!auth.account"
            variant="secondary"
            :to="`/connexion?redirect=${encodeURIComponent(route.fullPath)}`"
          >
            Se connecter
          </UiButton>
          <UiButton v-else to="/parcours" variant="secondary">
            Voir les parcours
          </UiButton>
        </template>
      </UiStatePanel>

      <UiStatePanel
        v-else
        title="Contenu momentanément indisponible"
        text="Le serveur ne répond pas pour l’instant. Votre code et votre progression sont conservés dans ce navigateur."
      >
        <template #visual>
          <UiFailedTest
            call="serveur.repondre()"
            received="indisponible"
            expected="une réponse"
            received-text="aucune réponse"
          />
        </template>
        <template #actions>
          <UiButton icon="lucide:rotate-cw" @click="retry">Réessayer</UiButton>
          <UiButton to="/exercices" variant="secondary">Ouvrir le bac à sable</UiButton>
        </template>
      </UiStatePanel>
    </div>
  </NuxtLayout>
</template>
