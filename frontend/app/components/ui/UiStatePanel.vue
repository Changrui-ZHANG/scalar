<script setup lang="ts">
// Panneau d'état centré : icône, titre, texte, boutons (slot actions).
interface Props {
  icon?: string
  title: string
  text: string
}

const { icon = undefined, title, text } = defineProps<Props>()
</script>

<template>
  <div class="flex flex-col items-center gap-4.5 text-center">
    <slot name="visual">
      <div
        v-if="icon"
        class="rounded-tile bg-surface-muted flex size-16 items-center justify-center"
      >
        <Icon :name="icon" class="text-text-muted size-7" />
      </div>
    </slot>
    <h1 class="font-display text-text md:text-h1 text-3xl font-semibold tracking-tight">
      {{ title }}
    </h1>
    <p class="text-body text-text-muted max-w-130 leading-snug">{{ text }}</p>
    <div v-if="$slots.actions" class="flex flex-wrap justify-center gap-3 pt-2">
      <slot name="actions" />
    </div>
  </div>
</template>
