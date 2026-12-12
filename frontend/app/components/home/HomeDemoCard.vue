<script setup lang="ts">
// Carte de démonstration de l'accueil : purement décorative,
// statique, cachée aux lecteurs d'écran.
const visibleCases = [
  { call: 'isEven(4)', result: 'true' },
  { call: 'isEven(7)', result: 'false' },
  { call: 'isEven(0)', result: 'true' },
]
</script>

<template>
  <div
    aria-hidden="true"
    class="rounded-panel border-border bg-surface shadow-demo w-full min-w-0 overflow-hidden border select-none"
  >
    <div class="border-border flex items-center justify-between gap-4 border-b py-3 pr-4 pl-5">
      <p class="flex min-w-0 items-center gap-2">
        <span class="text-small text-text-muted truncate">JavaScript · Fonctions</span>
        <span class="text-ui text-text font-semibold">Pair ou impair</span>
      </p>
      <div class="flex shrink-0 items-center gap-2">
        <span
          class="rounded-chip border-border text-small text-text flex items-center gap-1.5 border px-3 py-1.5 font-semibold"
        >
          <Icon name="lucide:play" class="text-text-muted size-3.5" />
          Exécuter
        </span>
        <span
          class="rounded-chip bg-primary text-small text-on-primary flex items-center gap-1.5 px-3 py-1.5 font-semibold"
        >
          <Icon name="lucide:check-check" class="size-3.5" />
          Vérifier
        </span>
      </div>
    </div>

    <div class="border-border flex gap-5 border-b px-5 pt-3">
      <span class="text-small text-text-muted pb-2.5 font-semibold">Consigne</span>
      <span class="text-small text-text-muted pb-2.5 font-semibold">Leçon</span>
      <span class="border-primary text-small text-text border-b-2 pb-2.5 font-semibold">
        main.js
      </span>
    </div>

    <div class="bg-code-bg text-code-text flex flex-col gap-2 px-5 py-5 font-mono text-sm">
      <p class="text-code-comment">// Renvoie true si n est pair</p>
      <p>
        <span class="text-code-keyword">function </span>
        <span class="text-code-function">isEven</span>
        <span>(n) {</span>
      </p>
      <p class="pl-4"><span class="text-code-keyword">return </span>n % 2 === 0</p>
      <p>}</p>
    </div>

    <div class="bg-success-soft flex flex-col gap-2 px-5 pt-4 pb-5">
      <p class="text-label text-success flex items-center gap-2 font-semibold">
        <Icon name="lucide:circle-check" class="size-4.5" />
        5 cas sur 5 réussis
      </p>
      <p
        v-for="testCase in visibleCases"
        :key="testCase.call"
        class="text-meta text-text flex items-center gap-2 font-mono"
      >
        <Icon name="lucide:check" class="text-success size-3.5" />
        {{ testCase.call }}
        <Icon name="lucide:arrow-right" class="text-text-muted size-3" />
        {{ testCase.result }}
      </p>
      <p class="text-meta text-text-muted flex items-center gap-2">
        <Icon name="lucide:check" class="text-success size-3.5" />
        2 cas cachés réussis
      </p>
    </div>
  </div>
</template>
