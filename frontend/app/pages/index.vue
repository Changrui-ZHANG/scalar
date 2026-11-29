<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useTracks } from '~/composables/useTracks'
import { usePageSeo } from '~/composables/usePageSeo'

definePageMeta({ layout: 'default' })

usePageSeo({
  title: [],
  description:
    'Pour reprendre un langage, ou l’apprendre. Des leçons concises et des exercices corrigés automatiquement, sans compte ni détour.',
  type: 'website',
})

const { start, resume } = await useTracks()

// Un seul accueil (specs-site.md § 4) : le rendu serveur propose le premier parcours ;
// au montage, un habitué voit à la place « Continuer » sur son parcours le plus récent.
const isClientMounted = ref(false)

onMounted(() => {
  isClientMounted.value = true
})

const action = computed<{ label: string; path: string } | null>(() => {
  const target = isClientMounted.value ? resume.value : null
  if (target !== null && target.kind !== 'all_done') {
    const verb = target.kind === 'resume' ? 'Continuer' : 'Commencer'
    return { label: `${verb} ${target.card.view.track.name}`, path: target.episode.path }
  }
  return start.value && { label: `Commencer ${start.value.trackName}`, path: start.value.path }
})
</script>

<template>
  <div class="px-4 pt-10 pb-10 md:px-6 xl:pt-16">
    <div class="mx-auto flex max-w-280 flex-col gap-14">
      <HomeHero :action="action" />
      <HomeSteps />
    </div>
  </div>
</template>
