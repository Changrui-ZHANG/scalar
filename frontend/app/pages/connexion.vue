<script setup lang="ts">
// Connexion d'un apprenant. Après succès : retour à la page d'où il venait (?redirect=).
// Avec la double authentification, une seconde étape demande le code de l'application.
import type { Credentials } from '~/types/account'
import { usePageSeo } from '~/composables/usePageSeo'
import { useAuthStore } from '~/stores/auth'
import { apiErrorMessage, apiErrorStatus, safeRedirect } from '~/utils/apiError'

definePageMeta({ layout: 'default' })

usePageSeo({
  title: ['Connexion'],
  description: 'Connectez-vous à votre compte Scalar pour retrouver votre progression.',
  type: 'website',
})

const route = useRoute()
const auth = useAuthStore()
const error = ref<string | null>(null)
const loading = ref(false)

const redirect = computed(() => safeRedirect(route.query.redirect))

// Déjà connecté (session lue au montage, ou ouverte par ce formulaire) : rien à faire ici.
watch(
  () => auth.account,
  (account) => {
    if (account) navigateTo(redirect.value, { replace: true })
  },
  { immediate: true },
)

// Email et mot de passe gardés pour la seconde étape : le code part avec eux.
// null : on est encore à la première étape.
const pendingCredentials = ref<Credentials | null>(null)
const code = ref('')

async function login(credentials: Credentials) {
  error.value = null
  loading.value = true
  try {
    await auth.login(credentials)
    await navigateTo(redirect.value)
  } catch (err) {
    // 403 : mot de passe juste, mais la double authentification attend le code.
    if (apiErrorStatus(err) === 403 && pendingCredentials.value === null) {
      pendingCredentials.value = credentials
      return
    }
    error.value = apiErrorMessage(err, 'La connexion a échoué. Réessayez.')
  } finally {
    loading.value = false
  }
}

async function onSubmitCode() {
  if (pendingCredentials.value === null) return
  await login({ ...pendingCredentials.value, code: code.value.trim() })
}

function backToPassword() {
  pendingCredentials.value = null
  code.value = ''
  error.value = null
}
</script>

<template>
  <div class="flex justify-center px-4 py-16 md:py-24">
    <div class="flex w-full max-w-sm flex-col gap-8">
      <div class="flex flex-col gap-2">
        <h1 class="font-display text-title text-text font-semibold">Connexion</h1>
        <p class="text-body text-text-muted">
          Retrouvez votre progression et vos chapitres Premium.
        </p>
      </div>

      <AccountForm
        v-if="pendingCredentials === null"
        mode="login"
        :error="error"
        :loading="loading"
        @submit="login"
      />

      <!-- Seconde étape : code de l'application d'authentification -->
      <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="onSubmitCode">
        <p class="text-body text-text-muted">
          La double authentification est active sur ce compte. Ouvrez votre application
          d’authentification et saisissez le code affiché.
        </p>

        <AccountCodeField v-model="code" />

        <p
          v-if="error"
          role="alert"
          class="bg-danger-soft text-danger text-small rounded-row px-3.5 py-2.5 font-semibold"
        >
          {{ error }}
        </p>

        <UiButton type="submit" :loading="loading" loading-label="Vérification…">
          Valider le code
        </UiButton>
        <button
          type="button"
          class="text-ui text-text-muted hover:text-text cursor-pointer self-start font-semibold"
          @click="backToPassword"
        >
          ← Revenir au mot de passe
        </button>
      </form>

      <p v-if="pendingCredentials === null" class="text-ui text-text-muted">
        Pas encore de compte ?
        <NuxtLink
          :to="{ path: '/inscription', query: route.query }"
          class="text-primary font-semibold hover:underline"
        >
          Créer un compte
        </NuxtLink>
      </p>
    </div>
  </div>
</template>
