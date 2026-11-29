<script setup lang="ts">
// Onglets de la colonne Consigne (specs-site.md § 7.1) : Consigne, Leçon, Indices.
// Sur mobile, la barre d'onglets est cachée : ce sont les onglets mobiles qui choisissent.
import type { PublicExercise, VerificationResult } from '@scalar/shared/api'
import type { ExerciseTab } from '~/types/exercise'
import { caseCount } from '~/utils/verification'

const tab = defineModel<ExerciseTab>({ required: true })

interface Props {
  exercise: PublicExercise
  verification: VerificationResult | null
  hasLessons: boolean
  revealedHints: number
}

const { exercise, verification, hasLessons, revealedHints } = defineProps<Props>()

// Onglets affichés : Leçon seulement si elle a du contenu ; Indices toujours, il porte la correction.
const tabs = computed(() => {
  const list: { id: ExerciseTab; label: string; icon: string }[] = []
  list.push({ id: 'instructions', label: 'Consigne', icon: 'lucide:list-checks' })
  if (hasLessons) {
    list.push({ id: 'lesson', label: 'Leçon', icon: 'lucide:book-open' })
  }
  list.push({
    id: 'hints',
    label:
      exercise.hints.length > 0
        ? `Indices · ${revealedHints}/${exercise.hints.length}`
        : 'Correction',
    icon: 'lucide:lightbulb',
  })
  return list
})

// Clavier (specs-site.md § 12) : ← et → passent à l'onglet voisin et y placent le focus.
function onTabKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()

  let index = 0
  for (let i = 0; i < tabs.value.length; i++) {
    if (tabs.value[i]?.id === tab.value) index = i
  }
  if (event.key === 'ArrowRight') index = (index + 1) % tabs.value.length
  if (event.key === 'ArrowLeft') index = (index - 1 + tabs.value.length) % tabs.value.length

  const next = tabs.value[index]
  if (next) {
    tab.value = next.id
    document.getElementById(`exercise-tab-${next.id}`)?.focus()
  }
}

// Bandeau bas : seulement hors de l'onglet Consigne, après une vérification.
const summary = computed(() => {
  if (tab.value === 'instructions' || !verification) return null
  const count = caseCount(verification)
  return { passed: verification.passed, passedCount: count.passed, total: count.total }
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4">
    <div role="tablist" class="border-border hidden gap-5.5 border-b md:flex">
      <button
        v-for="item in tabs"
        :id="`exercise-tab-${item.id}`"
        :key="item.id"
        type="button"
        role="tab"
        :aria-selected="tab === item.id"
        :aria-controls="`exercise-panel-${item.id}`"
        :tabindex="tab === item.id ? 0 : -1"
        class="text-ui -mb-px flex cursor-pointer items-center gap-1.5 border-b-2 pt-2 pb-2.5"
        :class="
          tab === item.id
            ? 'border-primary text-text font-semibold'
            : 'text-text-muted hover:text-text border-transparent font-medium'
        "
        @click="tab = item.id"
        @keydown="onTabKeydown"
      >
        <Icon :name="item.icon" class="size-3.5" :class="tab === item.id ? 'text-primary' : ''" />
        {{ item.label }}
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <div
        v-show="tab === 'instructions'"
        id="exercise-panel-instructions"
        role="tabpanel"
        aria-labelledby="exercise-tab-instructions"
      >
        <slot name="instructions" />
      </div>
      <div
        v-show="tab === 'lesson'"
        id="exercise-panel-lesson"
        role="tabpanel"
        aria-labelledby="exercise-tab-lesson"
      >
        <slot name="lesson" />
      </div>
      <div
        v-show="tab === 'hints'"
        id="exercise-panel-hints"
        role="tabpanel"
        aria-labelledby="exercise-tab-hints"
      >
        <slot name="hints" />
      </div>
    </div>

    <div
      v-if="summary"
      class="rounded-control hidden items-center justify-between px-3.5 py-3 text-sm font-semibold md:flex"
      :class="summary.passed ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'"
    >
      <span class="flex items-center gap-2">
        <Icon v-if="summary.passed" name="lucide:circle-check" class="size-4" />
        <Icon v-else name="lucide:circle-x" class="size-4" />
        Tests : {{ summary.passedCount }} cas sur {{ summary.total }} réussis
      </span>
      <button
        type="button"
        class="text-meta flex cursor-pointer items-center gap-1"
        @click="tab = 'instructions'"
      >
        Voir la consigne
        <Icon name="lucide:arrow-right" class="size-3.5" />
      </button>
    </div>
  </div>
</template>
