import { distanceMeters } from './geo'

export interface MapCity {
  id: string
  name: string
  province: string
  lat: number
  lng: number
}

const c = (id: string, name: string, province: string, lat: number, lng: number): MapCity => ({
  id,
  name,
  province,
  lat,
  lng,
})

export const MAP_CITIES: readonly MapCity[] = [
  // Metro Manila
  c('makati', 'Makati', 'Metro Manila', 14.5547, 121.0244),
  c('taguig', 'Taguig', 'Metro Manila', 14.5176, 121.0509),
  c('manila', 'Manila', 'Metro Manila', 14.5995, 120.9842),
  c('quezon-city', 'Quezon City', 'Metro Manila', 14.676, 121.0437),
  c('mandaluyong', 'Mandaluyong', 'Metro Manila', 14.5794, 121.0359),
  c('pasig', 'Pasig', 'Metro Manila', 14.5764, 121.0851),
  c('san-juan', 'San Juan', 'Metro Manila', 14.6019, 121.0355),
  c('pasay', 'Pasay', 'Metro Manila', 14.5378, 121.0014),
  c('paranaque', 'Parañaque', 'Metro Manila', 14.4793, 121.0198),
  c('las-pinas', 'Las Piñas', 'Metro Manila', 14.4445, 120.9939),
  c('muntinlupa', 'Muntinlupa', 'Metro Manila', 14.4081, 121.0415),
  c('marikina', 'Marikina', 'Metro Manila', 14.6507, 121.1029),
  c('caloocan', 'Caloocan', 'Metro Manila', 14.6488, 120.9668),
  c('valenzuela', 'Valenzuela', 'Metro Manila', 14.7011, 120.983),
  // Rizal / Cavite / Laguna / Bulacan / Batangas / Pampanga
  c('antipolo', 'Antipolo', 'Rizal', 14.5863, 121.1758),
  c('cainta', 'Cainta', 'Rizal', 14.5778, 121.1222),
  c('dasmarinas', 'Dasmariñas', 'Cavite', 14.3294, 120.9367),
  c('bacoor', 'Bacoor', 'Cavite', 14.4624, 120.9645),
  c('imus', 'Imus', 'Cavite', 14.4297, 120.9367),
  c('tagaytay', 'Tagaytay', 'Cavite', 14.1153, 120.9621),
  c('san-pedro', 'San Pedro', 'Laguna', 14.3595, 121.0473),
  c('binan', 'Biñan', 'Laguna', 14.3333, 121.0833),
  c('santa-rosa', 'Santa Rosa', 'Laguna', 14.3123, 121.1114),
  c('calamba', 'Calamba', 'Laguna', 14.2117, 121.1653),
  c('malolos', 'Malolos', 'Bulacan', 14.8443, 120.8103),
  c('meycauayan', 'Meycauayan', 'Bulacan', 14.7369, 120.9608),
  c('batangas-city', 'Batangas City', 'Batangas', 13.7565, 121.0583),
  c('lipa', 'Lipa', 'Batangas', 13.9411, 121.1631),
  c('angeles', 'Angeles', 'Pampanga', 15.145, 120.5887),
  c('san-fernando-pampanga', 'San Fernando', 'Pampanga', 15.0286, 120.6898),
  // Luzon
  c('baguio', 'Baguio', 'Benguet', 16.4023, 120.596),
  c('olongapo', 'Olongapo', 'Zambales', 14.8292, 120.2828),
  c('tarlac-city', 'Tarlac City', 'Tarlac', 15.4755, 120.5963),
  c('cabanatuan', 'Cabanatuan', 'Nueva Ecija', 15.4859, 120.9677),
  c('naga', 'Naga', 'Camarines Sur', 13.6218, 123.1948),
  c('legazpi', 'Legazpi', 'Albay', 13.1391, 123.7438),
  c('dagupan', 'Dagupan', 'Pangasinan', 16.0433, 120.3333),
  c('laoag', 'Laoag', 'Ilocos Norte', 18.1978, 120.5936),
  c('puerto-princesa', 'Puerto Princesa', 'Palawan', 9.7392, 118.7353),
  // Visayas
  c('cebu-city', 'Cebu City', 'Cebu', 10.3157, 123.8854),
  c('mandaue', 'Mandaue', 'Cebu', 10.3236, 123.9223),
  c('lapu-lapu', 'Lapu-Lapu', 'Cebu', 10.3103, 123.9494),
  c('talisay-cebu', 'Talisay', 'Cebu', 10.2447, 123.8494),
  c('iloilo-city', 'Iloilo City', 'Iloilo', 10.7202, 122.5621),
  c('bacolod', 'Bacolod', 'Negros Occidental', 10.6713, 122.9511),
  c('dumaguete', 'Dumaguete', 'Negros Oriental', 9.3068, 123.3054),
  c('tacloban', 'Tacloban', 'Leyte', 11.2543, 124.9632),
  c('tagbilaran', 'Tagbilaran', 'Bohol', 9.6496, 123.8541),
  // Mindanao
  c('davao-city', 'Davao City', 'Davao del Sur', 7.1907, 125.4553),
  c('cagayan-de-oro', 'Cagayan de Oro', 'Misamis Oriental', 8.4542, 124.6319),
  c('general-santos', 'General Santos', 'South Cotabato', 6.1164, 125.1716),
  c('zamboanga-city', 'Zamboanga City', 'Zamboanga del Sur', 6.9214, 122.079),
  c('butuan', 'Butuan', 'Agusan del Norte', 8.9475, 125.5406),
]

const MAX_TABS = 12
/** A city's cafes must be within this range of the city to count as theirs. */
const ADDRESS_MATCH_MAX_M = 25_000
const COORD_MATCH_MAX_M = 20_000

export interface ShopLocation {
  address: string
  latitude: number
  longitude: number
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bmetro manila\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const CITY_ALIASES = MAP_CITIES.map((city) => ({
  city,
  names: [...new Set([normalize(city.name), normalize(city.name.replace(/ City$/, ''))])],
}))

/** City for one shop: a city named in the address (if it sits where the pin is), else the
 *  nearest known city. Null when the shop isn't near any listed city. */
export function assignShopCity(shop: ShopLocation): MapCity | null {
  const point = { lat: shop.latitude, lng: shop.longitude }
  const haystack = ` ${normalize(shop.address)} `

  let best: { city: MapCity; d: number } | null = null
  for (const { city, names } of CITY_ALIASES) {
    if (!names.some((name) => haystack.includes(` ${name} `))) continue
    const d = distanceMeters(point, city)
    if (d <= ADDRESS_MATCH_MAX_M && (!best || d < best.d)) best = { city, d }
  }
  if (best) return best.city

  for (const city of MAP_CITIES) {
    const d = distanceMeters(point, city)
    if (d <= COORD_MATCH_MAX_M && (!best || d < best.d)) best = { city, d }
  }
  return best?.city ?? null
}

export interface CityTab extends MapCity {
  count: number
}

/** Cities that actually have cafes, nearest to `origin` first. The fly-to point is the middle
 *  of that city's cafes rather than the city center. */
export function buildCityTabs(
  shops: readonly ShopLocation[],
  origin: { lat: number; lng: number },
): CityTab[] {
  const groups = new Map<string, { city: MapCity; count: number; lat: number; lng: number }>()
  for (const shop of shops) {
    const city = assignShopCity(shop)
    if (!city) continue
    const group = groups.get(city.id) ?? { city, count: 0, lat: 0, lng: 0 }
    group.count += 1
    group.lat += shop.latitude
    group.lng += shop.longitude
    groups.set(city.id, group)
  }

  return [...groups.values()]
    .map((g) => ({
      ...g.city,
      lat: g.lat / g.count,
      lng: g.lng / g.count,
      count: g.count,
    }))
    .sort((a, b) => distanceMeters(origin, a) - distanceMeters(origin, b))
    .slice(0, MAX_TABS)
}
