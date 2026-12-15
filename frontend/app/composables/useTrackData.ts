import type { MaybeRefOrGetter } from 'vue'
import type { TrackView } from '@scalar/shared/api'
import { fetchTrack } from '~/services/tracks'

// Seul accès à la clé `track:<slug>` : Nuxt exige le même chargeur partout pour une même clé.
export function useTrackData(slug: MaybeRefOrGetter<string>) {
  return useAsyncData<TrackView>(
    () => `track:${toValue(slug)}`,
    () => fetchTrack(toValue(slug)),
    { watch: [() => toValue(slug)] },
  )
}
