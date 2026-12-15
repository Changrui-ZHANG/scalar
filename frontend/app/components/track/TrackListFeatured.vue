<script setup lang="ts">
import type { TrackStatus, TrackCard } from '~/types/episode'
import { useProgressStore } from '~/stores/progress'
import { chapterStatus, listEpisodes } from '~/utils/track'

interface Props {
  card: TrackCard
}

const props = defineProps<Props>()
const progressStore = useProgressStore()

const view = computed(() => props.card.view)

const markers = computed(() => {
  const episodes = listEpisodes(view.value)
  const completed = progressStore.completedFor(view.value.track.slug)
  return view.value.chapters.map((chapter) => ({
    slug: chapter.slug,
    title: chapter.title,
    status: chapterStatus(chapter, episodes, completed),
  }))
})

function countMarkers(status: TrackStatus): number {
  return markers.value.filter((marker) => marker.status === status).length
}

const legend = computed(() => [
  { label: `${countMarkers('completed')} ${countMarkers('completed') > 1 ? 'terminés' : 'terminé'}`, color: 'bg-success' },
  { label: `${countMarkers('in_progress')} en cours`, color: 'bg-primary' },
  { label: `${countMarkers('not_started')} à faire`, color: 'bg-surface-muted' },
])

const markerColor: Record<TrackStatus, string> = {
  completed: 'bg-success',
  in_progress: 'bg-primary',
  not_started: 'bg-surface-muted',
}

const current = computed(() => props.card.progress.current)
const buttonPath = computed(() => current.value?.path ?? `/parcours/${view.value.track.slug}`)
</script>

<template>
  <div
    class="rounded-panel border-border bg-surface hover:border-primary relative flex flex-col gap-8 border p-6 transition-colors md:p-8 xl:flex-row xl:gap-12"
  >
    <div class="flex min-w-0 flex-1 flex-col gap-3">
      <span
        class="rounded-control bg-primary-soft text-primary flex size-12 items-center justify-center text-lg font-semibold"
      >
        {{ initials(view.track.name) }}
      </span>
      <NuxtLink
        :to="`/parcours/${view.track.slug}`"
        class="font-display text-h2 text-text font-normal after:absolute after:inset-0"
      >
        {{ view.track.name }}
      </NuxtLink>
      <p class="text-label text-text-muted leading-snug">{{ view.track.summary }}</p>
      <TrackListCounts :card="card" />
    </div>

    <div class="flex flex-col gap-4 xl:w-120 xl:shrink-0">
      <p v-if="current" class="text-ui text-text font-semibold">
        Chapitre {{ current.chapter.number }} sur {{ view.chapters.length }} ·
        {{ current.chapter.title }}
      </p>

      <ol class="flex gap-1" aria-hidden="true">
        <li
          v-for="marker in markers"
          :key="marker.slug"
          class="h-2 flex-1 rounded-xs"
          :class="markerColor[marker.status]"
          :title="marker.title"
        />
      </ol>

      <p class="text-small text-text-muted flex flex-wrap gap-x-4 gap-y-1">
        <span v-for="item in legend" :key="item.color" class="flex items-center gap-1.5">
          <span class="size-2 rounded-xs" :class="item.color" />
          {{ item.label }}
        </span>
      </p>

      <div class="relative z-10">
        <UiButton :to="buttonPath" icon-right="lucide:arrow-right">
          {{ card.progress.status === 'completed' ? 'Revoir le parcours' : 'Reprendre' }}
        </UiButton>
      </div>
    </div>
  </div>
</template>
