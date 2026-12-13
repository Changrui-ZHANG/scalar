<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'

// Compte d'apprenant créé par un admin : il se connecte ensuite sur le site avec cet email
// et ce mot de passe. Jamais un admin : ce rôle se donne seulement sur le serveur.
const emit = defineEmits<{ created: [account: AdminAccount] }>()

const open = ref(false)
const form = useTemplateRef('form')
const store = useAccountsStore()
const toast = useToast()
const saving = ref(false)
const copied = ref(false)

const EMPTY: UserInput = { email: '', password: '' }
const state = reactive<UserInput>({ ...EMPTY })

// Lettres et chiffres sans les caractères qui se confondent (0/O, 1/l/I) : facile à dicter.
const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const GENERATED_LENGTH = 16

function generatePassword() {
  const random = new Uint32Array(GENERATED_LENGTH)
  crypto.getRandomValues(random)
  let password = ''
  for (const value of random) {
    password += PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]
  }
  state.password = password
  copied.value = false
}

async function copyPassword() {
  await navigator.clipboard.writeText(state.password)
  copied.value = true
}

function onOpenChange(value: boolean) {
  open.value = value
  if (value) {
    Object.assign(state, EMPTY)
    copied.value = false
  }
}

async function onSubmit(event: FormSubmitEvent<UserInput>) {
  saving.value = true
  const result = await store.createUser(event.data)
  saving.value = false
  if (!result.ok) {
    // 409 : email déjà pris ; 400 : refusé par le serveur. Les deux concernent un champ.
    const field = /mot de passe/i.test(result.message) ? 'password' : 'email'
    if (result.status === 400 || result.status === 409) {
      form.value?.setErrors([{ name: field, message: result.message }])
    } else {
      toast.add({ title: result.message, color: 'error' })
    }
    return
  }
  open.value = false
  toast.add({ title: `Compte ${result.data.email} créé.`, color: 'success' })
  emit('created', result.data)
}
</script>

<template>
  <UModal
    :open="open"
    title="Ajouter un apprenant"
    description="Il se connectera sur le site avec cet email et ce mot de passe. Transmettez-lui le mot de passe : il ne sera plus affiché ensuite."
    @update:open="onOpenChange"
  >
    <UButton label="Ajouter un apprenant" icon="i-lucide-user-plus" />

    <template #body>
      <UForm
        id="create-user-form"
        ref="form"
        :schema="userInputSchema"
        :state="state"
        class="grid gap-5"
        @submit="onSubmit"
      >
        <UFormField label="Email" name="email" required>
          <UInput
            v-model="state.email"
            type="email"
            autocomplete="off"
            placeholder="Ex. : ada@exemple.fr"
            class="w-full"
          />
        </UFormField>

        <UFormField label="Mot de passe" name="password" required help="8 caractères au moins.">
          <div class="flex gap-2">
            <!-- En clair : l'admin doit pouvoir le relire et le transmettre. -->
            <UInput v-model="state.password" autocomplete="new-password" class="w-full font-mono" />
            <UButton
              label="Générer"
              icon="i-lucide-dices"
              color="neutral"
              variant="outline"
              @click="generatePassword"
            />
            <UButton
              :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
              color="neutral"
              variant="outline"
              :aria-label="copied ? 'Mot de passe copié' : 'Copier le mot de passe'"
              :disabled="state.password === ''"
              @click="copyPassword"
            />
          </div>
        </UFormField>
      </UForm>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton label="Annuler" color="neutral" variant="outline" @click="onOpenChange(false)" />
        <UButton type="submit" form="create-user-form" label="Créer le compte" :loading="saving" />
      </div>
    </template>
  </UModal>
</template>
