<script setup lang="ts">
// Symbole du logo, dessiné dans la page plutôt que par <img> :
// une image ne reçoit pas la couleur du texte, le SVG en ligne si (currentColor).
// - complete : 3 carrés emboîtés (en-tête desktop)
// - mobile : 2 carrés (en-tête tablette et mobile, barres mobiles)
interface Props {
  variant?: 'complete' | 'mobile'
}

const { variant = 'mobile' } = defineProps<Props>()
</script>

<template>
  <svg viewBox="0 0 160 160" fill="none" aria-hidden="true" class="text-primary">
    <template v-if="variant === 'complete'">
      <rect
        x="25.5"
        y="25.5"
        width="109"
        height="109"
        rx="22"
        stroke="var(--logo-large)"
        stroke-width="11"
      />
      <path
        d="M41.5 61.5H85.5A13 13 0 0 1 98.5 74.5V118.5A16 16 0 0 1 82.5 134.5H47.5A22 22 0 0 1 25.5 112.5V77.5A16 16 0 0 1 41.5 61.5Z"
        stroke="var(--logo-medium)"
        stroke-width="11"
      />
      <path
        d="M30 92H58A10 10 0 0 1 68 102V130A10 10 0 0 1 58 140H44A24 24 0 0 1 20 116V102A10 10 0 0 1 30 92Z"
        fill="var(--logo-small)"
      />
    </template>
    <template v-else>
      <rect
        x="22"
        y="22"
        width="116"
        height="116"
        rx="28"
        stroke="currentColor"
        stroke-width="16"
      />
      <rect x="41" y="79" width="46" height="46" rx="9" fill="currentColor" />
    </template>
  </svg>
</template>
