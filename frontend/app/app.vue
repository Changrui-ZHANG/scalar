<script setup lang="ts">
import { THEME_INIT_SCRIPT } from '~/composables/useTheme'
import { useAuthStore } from '~/stores/auth'
import { useDraftsStore } from '~/stores/drafts'
import { usePreferencesStore } from '~/stores/preferences'
import { useProgressStore } from '~/stores/progress'

useHead({
  script: [
    {
      innerHTML: THEME_INIT_SCRIPT,
      type: 'text/javascript',
    },
  ],
})

// Mesure d'audience Umami, en production seulement. Le script reçoit le nonce de la page
// (nuxt-security), seule façon de passer la CSP ; il suit ensuite seul les changements de page.
const { umamiScriptUrl, umamiWebsiteId } = useRuntimeConfig().public
if (umamiScriptUrl && umamiWebsiteId) {
  useHead({
    script: [
      {
        src: umamiScriptUrl,
        defer: true,
        'data-website-id': umamiWebsiteId,
      },
    ],
  })
}

// Données structurées communes à tout le site.
useSchemaOrg([
  defineWebSite({ name: 'Scalar' }),
  defineOrganization({ name: 'Scalar', logo: '/logo.svg' }),
])

// La progression, les brouillons et les préférences vivent dans le navigateur.
// On les lit une fois la page montée : le serveur ne les connaît pas, et lire
// plus tôt ferait différer le rendu du navigateur de celui du serveur.
const progressStore = useProgressStore()
const draftsStore = useDraftsStore()
const preferencesStore = usePreferencesStore()
const authStore = useAuthStore()

onMounted(() => {
  progressStore.loadFromStorage()
  draftsStore.loadFromStorage()
  preferencesStore.loadFromStorage()
  authStore.loadSession()
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
