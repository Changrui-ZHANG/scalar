<script setup lang="ts">
// Grille des cartes de /parcours.
// Toute la carte mène à la vue d'ensemble ; le bouton, lui, mène à l'épisode courant.
import type { TrackCard } from '~/types/episode'
import { useProgressStore } from '~/stores/progress'

interface Props {
  cards: readonly TrackCard[]
}

const props = defineProps<Props>()
const progressStore = useProgressStore()

const featured = computed<TrackCard | null>(() => {
  for (const slug of progressStore.startedByRecency) {
    const card = props.cards.find((c) => c.view.track.slug === slug)
    if (card) return card
  }
  return null
})

const others = computed(() => props.cards.filter((card) => card !== featured.value))

// Adresse du bouton : l'épisode courant, sinon la vue d'ensemble.
function buttonPath(card: TrackCard): string {
  if (card.progress.current) {
    return card.progress.current.path
  }
  return `/parcours/${card.view.track.slug}`
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <TrackListFeatured v-if="featured" :card="featured" />

    <div class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="card in others"
        :key="card.view.track.slug"
        class="rounded-panel border-border bg-surface hover:border-primary relative flex flex-col gap-4 border p-6 transition-colors"
      >
        <div class="flex items-center justify-between">
          <span
            class="rounded-control bg-primary-soft text-primary flex size-12 items-center justify-center text-lg font-semibold"
          >
            {{ initials(card.view.track.name) }}
          </span>
          <UiTag v-if="!card.view.track.programmingLanguage" tone="muted" icon="lucide:book-open">
            Leçons seulement
          </UiTag>
        </div>

        <!-- Le lien du titre s'étend à toute la carte (after:absolute) : un seul lien, pas de lien dans un lien -->
        <NuxtLink
          :to="`/parcours/${card.view.track.slug}`"
          class="font-display text-h2 text-text font-normal after:absolute after:inset-0"
        >
          {{ card.view.track.name }}
        </NuxtLink>

        <p class="text-label text-text-muted leading-snug">{{ card.view.track.summary }}</p>

        <TrackListCounts :card="card" />

        <p v-if="card.prerequisite" class="text-small text-text-muted flex items-center gap-1.5">
          <Icon name="lucide:corner-down-right" class="size-3.5" />
          Conseillé après {{ card.prerequisite.name }}
        </p>

        <div class="mt-auto flex flex-col gap-4">
          <UiProgressBar
            v-if="card.progress.status !== 'not_started'"
            :value="card.progress.percent"
            :label="`Progression du parcours ${card.view.track.name}`"
          />
          <!-- relative z-10 : le bouton passe au-dessus du lien de la carte -->
          <div class="relative z-10">
            <UiButton
              dense
              :to="buttonPath(card)"
              :variant="card.progress.status === 'in_progress' ? 'primary' : 'secondary'"
              icon-right="lucide:arrow-right"
            >
              <template v-if="card.progress.status === 'in_progress'">Reprendre</template>
              <template v-else-if="card.progress.status === 'completed'">
                Revoir le parcours
              </template>
              <template v-else>Commencer</template>
            </UiButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
