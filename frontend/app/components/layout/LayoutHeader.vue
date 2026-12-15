<script setup lang="ts">
import type { TrackRef } from '@scalar/shared/api'

interface Props {
  track?: TrackRef | null
  // Chapitre de la leçon ou de l'exercice affiché, ajouté au fil d'Ariane.
  chapter?: { slug: string; title: string } | null
  planToggle?: boolean
}

defineProps<Props>()

const emit = defineEmits<{
  togglePlan: []
  openSearch: []
}>()

const route = useRoute()
const mobileMenuOpen = ref(false)

const isActive = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
</script>

<template>
  <header class="border-border bg-surface sticky top-0 z-30 h-14 border-b px-4 md:h-15 md:px-6">
    <div class="flex h-full items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <button
          v-if="planToggle"
          type="button"
          aria-label="Afficher le plan du parcours"
          class="border-border bg-surface text-text hover:bg-surface-muted rounded-row inline-flex size-9 cursor-pointer items-center justify-center border xl:hidden"
          @click="emit('togglePlan')"
        >
          <Icon name="lucide:panel-left" class="size-5" />
        </button>

        <NuxtLink
          to="/"
          class="text-text flex items-center gap-2.5 transition-opacity hover:opacity-90 xl:gap-3"
        >
          <LayoutLogoMark variant="complete" class="hidden size-9 xl:block" />
          <LayoutLogoMark variant="mobile" class="size-6.5 xl:hidden" />
          <span class="flex flex-col">
            <span class="font-display text-text text-xl leading-tight font-semibold tracking-tight">
              Scalar
            </span>
            <span class="text-text-muted hidden text-xs xl:block">
              Une connaissance suffisante. Un rappel suffisant.
            </span>
          </span>
        </NuxtLink>
      </div>

      <!-- Centre : fil « Parcours › nom » (vue d'ensemble et espace d'apprentissage) -->
      <nav v-if="track" aria-label="Fil d’Ariane" class="hidden min-w-0 items-center gap-2 md:flex">
        <NuxtLink
          to="/parcours"
          class="text-text-muted hover:text-text shrink-0 text-sm transition-colors"
        >
          Parcours
        </NuxtLink>
        <Icon
          name="lucide:chevron-right"
          class="text-text-muted size-3.5 shrink-0"
          aria-hidden="true"
        />
        <NuxtLink
          :to="`/parcours/${track.slug}`"
          :aria-current="route.path === `/parcours/${track.slug}` ? 'page' : undefined"
          class="text-text hover:text-primary truncate text-sm font-semibold transition-colors"
        >
          {{ track.name }}
        </NuxtLink>
        <template v-if="chapter">
          <Icon
            name="lucide:chevron-right"
            class="text-text-muted size-3.5 shrink-0"
            aria-hidden="true"
          />
          <NuxtLink
            :to="`/parcours/${track.slug}#${chapter.slug}`"
            class="text-text-muted hover:text-text truncate text-sm transition-colors"
          >
            {{ chapter.title }}
          </NuxtLink>
        </template>
      </nav>

      <div class="flex items-center gap-2 md:gap-4">
        <LayoutSearchButton @open-search="emit('openSearch')" />

        <nav class="hidden items-center gap-6 md:flex">
          <NuxtLink
            to="/parcours"
            :aria-current="isActive('/parcours') ? 'page' : undefined"
            class="text-ui transition-colors"
            :class="
              isActive('/parcours')
                ? 'text-text font-semibold'
                : 'text-text-muted hover:text-text font-semibold'
            "
          >
            Parcours
          </NuxtLink>
          <NuxtLink
            to="/exercices"
            :aria-current="isActive('/exercices') ? 'page' : undefined"
            class="text-ui transition-colors"
            :class="
              isActive('/exercices')
                ? 'text-text font-semibold'
                : 'text-text-muted hover:text-text font-semibold'
            "
          >
            Bac à sable
          </NuxtLink>
          <NuxtLink
            to="/premium"
            :aria-current="isActive('/premium') ? 'page' : undefined"
            class="text-ui transition-colors"
            :class="
              isActive('/premium')
                ? 'text-text font-semibold'
                : 'text-text-muted hover:text-text font-semibold'
            "
          >
            Premium
          </NuxtLink>
        </nav>

        <LayoutAccount />

        <LayoutThemeToggle />

        <button
          type="button"
          aria-label="Ouvrir le menu"
          class="text-text-muted hover:bg-surface-muted hover:text-text inline-flex size-11 cursor-pointer items-center justify-center rounded-[10px] md:hidden"
          @click="mobileMenuOpen = true"
        >
          <Icon name="lucide:menu" class="size-6" />
        </button>
      </div>
    </div>

    <LayoutMobileMenu v-model="mobileMenuOpen" />
  </header>
</template>
