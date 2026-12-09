import { fetchApprovedShopLocations, type ApprovedShopLocation } from '~/utils/approved-shops'
import { buildCityTabs } from '~/utils/map-cities'

/** City tabs built from the cities that have approved cafes, nearest to `origin` first. */
export function useCafeCities(origin: Ref<{ lat: number; lng: number }>) {
  const supabase = useSupabaseClient()
  const shops = useState<ApprovedShopLocation[]>('cafe-city-shops', () => [])
  const loaded = useState('cafe-city-shops-loaded', () => false)

  const load = async () => {
    if (loaded.value) return
    try {
      shops.value = await fetchApprovedShopLocations(supabase)
      loaded.value = true
    } catch {
      // Tabs are an extra; the map still works without them.
    }
  }

  const cities = computed(() =>
    buildCityTabs(shops.value, {
      // Rounded so GPS jitter doesn't reshuffle the tabs.
      lat: Math.round(origin.value.lat * 100) / 100,
      lng: Math.round(origin.value.lng * 100) / 100,
    }),
  )

  return { cities, load }
}
