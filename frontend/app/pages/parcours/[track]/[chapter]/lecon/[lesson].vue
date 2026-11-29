<script setup lang="ts">
// Leçon. Chapitre Premium sans abonnement : le verrou s'affiche à la place du contenu,
// dans l'espace d'apprentissage (en-tête et plan du parcours restent visibles).
definePageMeta({ layout: 'learning' })

const page = await useLessonPage()
</script>

<template>
  <TrackPremiumLock v-if="page.locked" :episode="page.episode.value" />
  <LessonView v-else :page="page" />
</template>
