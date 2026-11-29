<script setup lang="ts">
import type { TrackRef } from '@scalar/shared/api'
import { fetchTrack } from '~/services/tracks'

const route = useRoute()

// Vue d'ensemble d'un parcours : fil « Parcours › nom » dans l'en-tête.
// Chargé par le layout, pas par la page : le rendu serveur écrit l'en-tête avant la page.
// Refait le GET /tracks/:track de la page : à partager si la vue d'ensemble devient lente.
const overviewSlug = computed(() =>
  route.name === 'parcours-track' ? String(route.params.track) : '',
)
const { data: headerTrack } = await useAsyncData<TrackRef | null>(
  () => `header-track:${overviewSlug.value}`,
  async () => (overviewSlug.value ? (await fetchTrack(overviewSlug.value)).track : null),
)

const searchOpen = useState<boolean>('search-open', () => false)

function openSearch() {
  searchOpen.value = true
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-bg text-text">
    <a
      href="#contenu"
      class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-primary text-on-primary px-4 py-2 rounded-lg font-semibold"
    >
      Aller au contenu
    </a>

    <LayoutHeader :track="headerTrack" @open-search="openSearch" />

    <main id="contenu" class="flex-1">
      <slot />
    </main>

    <LayoutFooter />

    <LayoutSearchDialog />
  </div>
</template>
