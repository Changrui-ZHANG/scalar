<script setup lang="ts">
// Question à choix du positionnement : une seule réponse, boutons radio.
import type { PublicQuestion } from '~/types/questionnaire'

interface Props {
  question: PublicQuestion
  selected: number | undefined
}

const { question, selected } = defineProps<Props>()

const emit = defineEmits<{
  choose: [optionId: number]
}>()
</script>

<template>
  <fieldset class="flex flex-col gap-3">
    <legend class="sr-only">{{ question.title }}</legend>
    <label
      v-for="option in question.options"
      :key="option.id"
      class="rounded-control text-text flex cursor-pointer items-center gap-3 border p-4 text-base transition-colors"
      :class="
        selected === option.id
          ? 'border-primary bg-primary-soft'
          : 'border-border bg-surface hover:bg-surface-muted'
      "
    >
      <input
        type="radio"
        :name="`question-${question.id}`"
        :value="option.id"
        :checked="selected === option.id"
        class="border-border bg-surface checked:border-primary size-4 shrink-0 appearance-none rounded-full border checked:border-5"
        @change="emit('choose', option.id)"
      >
      <ContentRichText :source="option.label" :language="null" variant="inline" />
    </label>
  </fieldset>
</template>
