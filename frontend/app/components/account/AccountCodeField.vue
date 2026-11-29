<script setup lang="ts">
// Champ du code à 6 chiffres de l'application d'authentification (Google Authenticator…).
const code = defineModel<string>({ required: true })
</script>

<template>
  <label class="flex flex-col gap-1.5">
    <span class="text-ui text-text font-semibold">Code de l’application</span>
    <input
      v-model="code"
      type="text"
      name="code"
      inputmode="numeric"
      autocomplete="one-time-code"
      pattern="[0-9]{6}"
      maxlength="6"
      placeholder="123456"
      required
      class="rounded-control border-border bg-surface text-text focus:border-primary h-11 border px-3.5 font-mono tracking-[0.3em] outline-none"
    >
    <span class="text-small text-text-muted">Les 6 chiffres affichés pour Scalar.</span>
  </label>
</template>
