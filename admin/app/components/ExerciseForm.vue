<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'

const props = defineProps<{
  initial: ExerciseInput
  /** Creation ou edition : la page fournit l'ecriture dans la base. */
  save: (input: ExerciseInput) => Promise<SaveResult<Exercise>>
  submitLabel: string
  cancelTo: string
  /** Coloration du code de depart et de la solution : celle du parcours. */
  codeLanguage: 'javascript' | 'typescript'
  editing?: boolean
  /** L'IA remplit tout ou partie du formulaire a partir du titre, sans rien enregistrer. */
  generate?: (title: string, functionName: string) => Promise<Partial<ExerciseInput> | null>
  /** Exercice deja redige par l'IA : le bouton le signale, et relance la redaction. */
  generatedByAi?: boolean
}>()
const emit = defineEmits<{ saved: [exercise: Exercise] }>()

const form = useTemplateRef('form')
const toast = useToast()
// Copie profonde : les cas de test sont edites sans toucher a `initial`.
const state = reactive<ExerciseInput>(structuredClone(toRaw(props.initial)))
const { markEdited } = useAutoSlug(
  () => state.title,
  (slug) => (state.slug = slug),
  props.editing,
)

async function persist(data: ExerciseInput): Promise<Exercise | null> {
  const result = await props.save(data)
  if (!result.ok) {
    if (result.field) {
      form.value?.setErrors([{ name: result.field, message: result.message }])
    } else {
      toast.add({ title: result.message, color: 'error' })
    }
    return null
  }
  return result.item
}

async function onSubmit(event: FormSubmitEvent<ExerciseInput>) {
  const saved = await persist(event.data)
  if (saved) {
    emit('saved', saved)
  }
}

// La verification porte sur la base : sans cet enregistrement, elle jugerait
// l'ancienne solution alors que l'ecran en montre une autre.
async function saveNow(): Promise<Exercise | null> {
  const data = await form.value?.validate({ nested: true, silent: true, transform: true })
  return data ? persist(data as ExerciseInput) : null
}

const generating = ref(false)

async function onGenerate() {
  generating.value = true
  try {
    const proposal = await props.generate?.(state.title.trim(), state.functionName.trim())
    if (proposal) {
      Object.assign(state, proposal)
      form.value?.clear()
    }
  } finally {
    generating.value = false
  }
}

defineExpose({ saveNow })
</script>

<template>
  <UForm
    ref="form"
    :schema="exerciseInputSchema"
    :state="state"
    class="grid max-w-5xl gap-5"
    @submit="onSubmit"
  >
    <div v-if="generate" class="flex flex-wrap items-center gap-3">
      <UButton
        icon="i-lucide-sparkles"
        :label="generatedByAi ? 'Généré par l’IA : à relire' : 'Générer avec l’IA'"
        :color="generatedByAi ? 'warning' : 'neutral'"
        :variant="generatedByAi ? 'subtle' : 'outline'"
        :loading="generating"
        :disabled="!state.title.trim() || generating"
        @click="onGenerate"
      />
      <p v-if="editing" class="text-muted text-sm">
        L’IA lit le titre et rédige l’énoncé et la solution de « {{ state.functionName }} ». Rien
        n’est enregistré avant « {{ submitLabel }} ».
      </p>
      <p v-else class="text-muted text-sm">
        Tapez un titre : l’IA remplit la consigne, le code et les cas de test. Rien n’est enregistré
        avant « {{ submitLabel }} ».
      </p>
    </div>
    <div class="grid gap-5 sm:grid-cols-2">
      <UFormField label="Titre" name="title" required>
        <UInput v-model="state.title" placeholder="Aire d’un rectangle" class="w-full" />
      </UFormField>
      <UFormField label="Slug" name="slug" required>
        <UInput
          v-model="state.slug"
          placeholder="aire-rectangle"
          class="w-full font-mono"
          @update:model-value="markEdited"
        />
      </UFormField>
    </div>

    <UFormField
      label="Énoncé"
      name="statement"
      required
      help="Markdown : `code`, listes « - », blocs ``` et titres « ## ». L’aperçu montre le rendu sur le site."
    >
      <div class="grid gap-3 lg:grid-cols-2">
        <CodeField
          v-model="state.statement"
          language="markdown"
          label="Énoncé, en Markdown"
          placeholder="Écris une fonction `area(width, height)`…"
        />
        <MarkdownPreview
          :source="state.statement"
          class="border-default rounded-md border border-dashed p-3"
        />
      </div>
    </UFormField>

    <UFormField
      label="Nom de la fonction"
      name="functionName"
      required
      help="La fonction que les cas de test appellent dans le code de l’apprenant."
    >
      <UInput v-model="state.functionName" placeholder="area" class="w-full font-mono" />
    </UFormField>

    <div class="grid gap-5 lg:grid-cols-2">
      <UFormField label="Code de départ" name="starterCode" required>
        <CodeField
          v-model="state.starterCode"
          :language="codeLanguage"
          label="Code de départ"
          placeholder="function area(width, height) {}"
        />
      </UFormField>
      <UFormField label="Solution" name="solutionCode" required>
        <CodeField
          v-model="state.solutionCode"
          :language="codeLanguage"
          label="Solution"
          placeholder="function area(width, height) { return width * height }"
        />
      </UFormField>
    </div>

    <TestCasesField v-model="state.testCases" :function-name="state.functionName" />

    <UFormField
      label="Indices"
      name="hints"
      help="Un indice par ligne, du plus vague au plus précis."
    >
      <UTextarea v-model="state.hints" :rows="3" autoresize class="w-full" />
    </UFormField>

    <StatusRadio v-if="editing" v-model="state.status" allow-archived />

    <slot name="note" />

    <div class="flex gap-3">
      <UButton type="submit" :label="submitLabel" />
      <UButton label="Annuler" color="neutral" variant="ghost" :to="cancelTo" />
    </div>
  </UForm>
</template>
