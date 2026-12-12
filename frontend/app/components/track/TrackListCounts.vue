<script setup lang="ts">
import type { TrackCard } from '~/types/episode'

interface Props {
  card: TrackCard
}

const props = defineProps<Props>()

const chapters = computed(() => props.card.view.chapters)
const lessons = computed(() => chapters.value.reduce((total, c) => total + c.lessons.length, 0))
const exercises = computed(() => chapters.value.reduce((total, c) => total + c.exercises.length, 0))
</script>

<template>
  <p class="text-small text-text-muted flex flex-wrap gap-x-3.5 gap-y-1">
    <span>{{ countLabel(chapters.length, 'chapitre', 'chapitres') }}</span>
    <span>{{ countLabel(lessons, 'leçon', 'leçons') }}</span>
    <span v-if="exercises > 0">{{ countLabel(exercises, 'exercice', 'exercices') }}</span>
  </p>
</template>
