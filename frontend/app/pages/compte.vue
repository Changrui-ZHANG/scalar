<script setup lang="ts">
// Mon compte : l'adresse du compte et la double authentification (Google Authenticator…).
// Activation en deux temps : scanner le QR code, puis saisir un premier code pour confirmer.
import type { TotpSetup } from '~/types/account'
import { usePageSeo } from '~/composables/usePageSeo'
import { startTotpSetup } from '~/services/auth'
import { useAuthStore } from '~/stores/auth'
import { apiErrorMessage } from '~/utils/apiError'

definePageMeta({ layout: 'default' })

usePageSeo({
  title: ['Mon compte'],
  description: 'Votre compte Scalar et sa double authentification.',
  type: 'website',
})

const auth = useAuthStore()

// QR code affiché pendant l'activation ; null en dehors.
const setup = ref<TotpSetup | null>(null)
const code = ref('')
const loading = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

function resetForm() {
  setup.value = null
  code.value = ''
  error.value = null
}

async function showQrCode() {
  resetForm()
  success.value = null
  loading.value = true
  try {
    setup.value = await startTotpSetup()
  } catch (err) {
    error.value = apiErrorMessage(err, 'Le QR code n’a pas pu être créé. Réessayez.')
  } finally {
    loading.value = false
  }
}

async function enable() {
  error.value = null
  loading.value = true
  try {
    await auth.enableTwoFactor(code.value.trim())
    resetForm()
    success.value =
      'Double authentification activée : le code vous sera demandé à chaque connexion.'
  } catch (err) {
    error.value = apiErrorMessage(err, 'L’activation a échoué. Réessayez.')
  } finally {
    loading.value = false
  }
}

async function disable() {
  error.value = null
  success.value = null
  loading.value = true
  try {
    await auth.disableTwoFactor(code.value.trim())
    resetForm()
    success.value = 'Double authentification désactivée.'
  } catch (err) {
    error.value = apiErrorMessage(err, 'La désactivation a échoué. Réessayez.')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-14 md:py-20">
    <div class="flex flex-col gap-2">
      <h1 class="font-display text-title text-text font-semibold">Mon compte</h1>
      <p v-if="auth.account" class="text-body text-text-muted">{{ auth.account.email }}</p>
    </div>

    <!-- Session en cours de lecture -->
    <p v-if="!auth.loaded" class="text-ui text-text-muted">Chargement…</p>

    <!-- Visiteur -->
    <div
      v-else-if="!auth.account"
      class="border-border bg-surface rounded-card flex flex-col gap-4 border p-6"
    >
      <p class="text-body text-text-muted">Connectez-vous pour gérer votre compte.</p>
      <UiButton class="self-start" to="/connexion?redirect=/compte">Se connecter</UiButton>
    </div>

    <section
      v-else
      aria-labelledby="two-factor-title"
      class="border-border bg-surface rounded-card flex flex-col gap-5 border p-6"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <Icon name="lucide:shield-check" class="text-primary size-6" />
          <h2 id="two-factor-title" class="font-display text-text text-xl font-semibold">
            Double authentification
          </h2>
        </div>
        <span
          v-if="auth.account.twoFactorEnabled"
          class="bg-success-soft text-success text-small rounded-full px-3 py-1 font-semibold"
        >
          Active
        </span>
        <span
          v-else
          class="bg-surface-muted text-text-muted text-small rounded-full px-3 py-1 font-semibold"
        >
          Inactive
        </span>
      </div>

      <p class="text-body text-text-muted">
        À la connexion, en plus du mot de passe, un code à 6 chiffres affiché par une application
        comme Google Authenticator. Le code change toutes les 30 secondes.
      </p>

      <p
        v-if="success"
        role="status"
        class="bg-primary-soft text-primary text-ui rounded-row px-4 py-3 font-medium"
      >
        {{ success }}
      </p>

      <!-- Active : la désactiver demande un code -->
      <form
        v-if="auth.account.twoFactorEnabled"
        class="flex flex-col gap-4"
        novalidate
        @submit.prevent="disable"
      >
        <AccountCodeField v-model="code" />
        <p
          v-if="error"
          role="alert"
          class="bg-danger-soft text-danger text-small rounded-row px-3.5 py-2.5 font-medium"
        >
          {{ error }}
        </p>
        <UiButton
          type="submit"
          variant="secondary"
          class="self-start"
          :loading="loading"
          loading-label="Vérification…"
        >
          Désactiver
        </UiButton>
      </form>

      <!-- Activation en cours : QR code puis premier code -->
      <form v-else-if="setup" class="flex flex-col gap-5" novalidate @submit.prevent="enable">
        <ol class="text-body text-text flex list-decimal flex-col gap-2 pl-5">
          <li>Dans l’application, ajoutez un compte en scannant ce QR code.</li>
          <li>Saisissez le code à 6 chiffres qu’elle affiche pour Scalar.</li>
        </ol>
        <img
          :src="setup.qrCode"
          alt="QR code à scanner avec l’application d’authentification"
          width="200"
          height="200"
          class="border-border rounded-row self-start border bg-white p-2"
        >
        <p class="text-small text-text-muted">
          Impossible de scanner ? Saisissez cette clé à la main :
          <code class="text-text font-mono break-all">{{ setup.secret }}</code>
        </p>
        <AccountCodeField v-model="code" />
        <p
          v-if="error"
          role="alert"
          class="bg-danger-soft text-danger text-small rounded-row px-3.5 py-2.5 font-medium"
        >
          {{ error }}
        </p>
        <div class="flex flex-wrap gap-3">
          <UiButton type="submit" :loading="loading" loading-label="Vérification…">
            Activer
          </UiButton>
          <UiButton variant="secondary" :disabled="loading" @click="resetForm">Annuler</UiButton>
        </div>
      </form>

      <!-- Inactive -->
      <div v-else class="flex flex-col gap-4">
        <p
          v-if="error"
          role="alert"
          class="bg-danger-soft text-danger text-small rounded-row px-3.5 py-2.5 font-medium"
        >
          {{ error }}
        </p>
        <UiButton
          class="self-start"
          icon="lucide:qr-code"
          :loading="loading"
          loading-label="Préparation…"
          @click="showQrCode"
        >
          Activer la double authentification
        </UiButton>
      </div>
    </section>
  </div>
</template>
