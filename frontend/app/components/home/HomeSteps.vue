<script setup lang="ts">
// Étapes « 1. Lire », « 2. Coder », « 3. Vérifier » de l'accueil.
const steps = [
  {
    title: '1. Lire',
    text: 'Une leçon courte, avec du code commenté.',
    icon: 'lucide:book-open',
  },
  {
    title: '2. Coder',
    text: 'L’exercice s’ouvre à côté de la leçon : plus d’allers-retours.',
    icon: 'lucide:code-xml',
  },
  {
    title: '3. Vérifier',
    text: 'De vrais tests, dont certains cachés, jugent votre solution.',
    icon: 'lucide:circle-check',
  },
]
const lastIndex = steps.length - 1
</script>

<template>
  <section class="border-border grid w-full grid-cols-1 gap-8 border-t pt-8 md:grid-cols-3">
    <div v-for="(step, index) in steps" :key="step.title" class="flex flex-col gap-3">
      <div class="flex items-center gap-3">
        <span
          class="flex size-8 shrink-0 items-center justify-center rounded-full"
          :class="index === lastIndex ? 'bg-success-soft' : 'border-border bg-surface border'"
        >
          <Icon
            :name="step.icon"
            class="size-4"
            :class="index === lastIndex ? 'text-success' : 'text-text-muted'"
          />
        </span>
        <span v-if="index !== lastIndex" class="bg-border hidden h-px flex-1 md:block" />
      </div>
      <h2 class="font-display text-lede text-text font-normal">{{ step.title }}</h2>
      <p class="text-ui text-text-muted leading-snug">{{ step.text }}</p>
    </div>
  </section>
</template>
