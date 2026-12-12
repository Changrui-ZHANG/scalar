<script setup lang="ts">
// Vérification publique d'un certificat : n'importe qui avec le lien peut voir
// qu'il est authentique. Code inconnu : page introuvable.
import type { Certificate } from '~/types/certificate'
import { usePageSeo } from '~/composables/usePageSeo'
import { fetchCertificate } from '~/services/certificates'
import { formatLongDate } from '~/utils/formatDate'
import { toPageError } from '~/utils/pageError'

definePageMeta({ layout: 'default' })

const route = useRoute()
const code = String(route.params.code ?? '')

const { data, error } = await useAsyncData<Certificate>(`certificate:${code}`, () =>
  fetchCertificate(code),
)
if (error.value) throw toPageError(error.value)

const certificate = computed(() => data.value!)

usePageSeo({
  title: ['Certificat', certificate.value.track?.name ?? 'Scalar'],
  description: `Certificat Scalar de ${certificate.value.holderName}.`,
  type: 'website',
})
</script>

<template>
  <div class="flex flex-col items-center gap-8 px-4 py-12 md:py-16">
    <article
      class="border-border bg-surface shadow-document w-full max-w-220 rounded-sm border p-3"
    >
      <div
        class="border-code-line flex flex-col items-center gap-8 rounded-xs border px-5 pt-6 pb-8 text-center md:px-12 md:pt-8 md:pb-10"
      >
        <div class="flex w-full flex-wrap items-center justify-between gap-3">
          <span class="flex items-center gap-2.5">
            <LayoutLogoMark class="size-6.5" />
            <span class="font-display text-text text-xl font-semibold tracking-tight">Scalar</span>
          </span>
          <UiTag tone="success" icon="lucide:badge-check">Certificat authentique</UiTag>
        </div>

        <div class="flex flex-col items-center gap-4">
          <p class="text-ui text-text-muted font-semibold">Certificat de fin de parcours</p>
          <p class="text-body text-text-muted">Scalar certifie que</p>
          <h1 class="font-display text-text text-4xl font-semibold tracking-tight md:text-[3.5rem]">
            {{ certificate.holderName }}
          </h1>
          <span class="bg-code-line h-px w-60" />
          <p class="text-body text-text-muted max-w-140">
            a terminé le parcours
            <strong class="text-text font-semibold">
              {{ certificate.track?.name ?? 'retiré depuis' }}
            </strong>
            et réussi tous ses exercices.
          </p>
        </div>

        <div
          class="flex w-full flex-col items-center gap-6 md:flex-row md:items-end md:justify-between"
        >
          <p class="flex flex-col gap-1 md:w-48 md:text-left">
            <span class="text-tag text-text-muted">Délivré le</span>
            <span class="text-ui text-text">{{ formatLongDate(certificate.issuedAt) }}</span>
          </p>

          <span
            aria-hidden="true"
            class="border-primary flex size-22 items-center justify-center rounded-full border-[1.5px]"
          >
            <span
              class="border-primary flex size-18 items-center justify-center rounded-full border"
            >
              <LayoutLogoMark class="size-7" />
            </span>
          </span>

          <p class="flex flex-col gap-1 md:w-48 md:text-right">
            <span class="text-tag text-text-muted">Code de vérification</span>
            <span class="text-ui text-text font-mono">{{ certificate.code }}</span>
          </p>
        </div>
      </div>
    </article>

    <UiButton
      v-if="certificate.track"
      variant="secondary"
      :to="`/parcours/${certificate.track.slug}`"
    >
      Découvrir le parcours
    </UiButton>
  </div>
</template>
