<script setup lang="ts">
interface Props {
  call: string
  received: string
  expected: string
  receivedText: string
}

const { call, received, expected, receivedText } = defineProps<Props>()
</script>

<template>
  <div
    aria-hidden="true"
    class="rounded-control bg-danger-soft flex w-full max-w-110 flex-col gap-2 px-5 py-4 text-left"
  >
    <p class="text-ui text-danger flex items-center gap-2 font-semibold">
      <Icon name="lucide:circle-x" class="size-4.5" />
      0 cas sur 1 réussi
    </p>
    <p class="text-text flex min-w-0 items-center gap-2 font-mono text-sm">
      <Icon name="lucide:x" class="text-danger size-3.5 shrink-0" />
      <span class="truncate">{{ call }}</span>
      <Icon name="lucide:arrow-right" class="text-text-muted size-3 shrink-0" />
      <span class="text-danger shrink-0">{{ received }}</span>
    </p>
    <p class="text-text-muted font-mono text-xs">
      attendu : {{ expected }} · reçu : {{ receivedText }}
    </p>
  </div>
</template>
