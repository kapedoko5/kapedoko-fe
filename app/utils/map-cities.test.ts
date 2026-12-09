import { describe, expect, test } from 'bun:test'
import { assignShopCity, buildCityTabs } from './map-cities'

const shop = (address: string, latitude: number, longitude: number) => ({ address, latitude, longitude })

describe('assignShopCity', () => {
  test('prefers the city named in the address', () => {
    expect(assignShopCity(shop('Jupiter St, Bel-Air, Makati City, Metro Manila', 14.5648, 121.0273))?.id).toBe('makati')
  })

  test('does not read "Metro Manila" as the city of Manila', () => {
    expect(assignShopCity(shop('Somewhere, Pasig, Metro Manila', 14.5764, 121.0851))?.id).toBe('pasig')
  })

  test('ignores an address city that is far from the pin', () => {
    expect(assignShopCity(shop('Session Road, Baguio City', 14.5547, 121.0244))?.id).toBe('makati')
  })

  test('falls back to the nearest city by coordinates', () => {
    expect(assignShopCity(shop('Unit 4, Some Building', 14.4081, 121.0415))?.id).toBe('muntinlupa')
  })

  test('returns null far from every listed city', () => {
    expect(assignShopCity(shop('Middle of nowhere', 17.5, 122.5))).toBeNull()
  })
})

describe('buildCityTabs', () => {
  const shops = [
    shop('A, Makati City', 14.55, 121.02),
    shop('B, Makati City', 14.56, 121.03),
    shop('C, Cebu City', 10.3157, 123.8854),
  ]

  test('lists only cities with cafes, nearest first, with counts', () => {
    const tabs = buildCityTabs(shops, { lat: 14.6, lng: 121.0 })
    expect(tabs.map((t) => [t.id, t.count])).toEqual([['makati', 2], ['cebu-city', 1]])
  })

  test('re-orders when the user is in another province', () => {
    const tabs = buildCityTabs(shops, { lat: 10.3, lng: 123.9 })
    expect(tabs.map((t) => t.id)).toEqual(['cebu-city', 'makati'])
  })

  test('flies to the middle of the city cafes', () => {
    const [makati] = buildCityTabs(shops, { lat: 14.6, lng: 121.0 })
    expect(makati?.lat).toBeCloseTo(14.555, 3)
  })
})
