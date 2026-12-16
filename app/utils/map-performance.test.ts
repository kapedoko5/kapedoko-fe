import { describe, expect, test } from 'bun:test'
import { isLowSpecDevice, LITE_MAP_PIN_LIMIT } from './map-performance'

describe('isLowSpecDevice', () => {
  test('returns false when there is no navigator (SSR)', () => {
    expect(isLowSpecDevice(null)).toBe(false)
  })

  test('flags low memory devices', () => {
    expect(isLowSpecDevice({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe(true)
    expect(isLowSpecDevice({ deviceMemory: 4 })).toBe(true)
  })

  test('flags devices with few cores when memory is unknown (Safari)', () => {
    expect(isLowSpecDevice({ hardwareConcurrency: 4 })).toBe(true)
    expect(isLowSpecDevice({ hardwareConcurrency: 2 })).toBe(true)
  })

  test('flags data-saver mode', () => {
    expect(isLowSpecDevice({ deviceMemory: 8, connection: { saveData: true } })).toBe(true)
  })

  test('keeps the full profile on capable devices', () => {
    expect(isLowSpecDevice({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe(false)
    expect(isLowSpecDevice({})).toBe(false)
  })

  test('exposes a positive pin limit', () => {
    expect(LITE_MAP_PIN_LIMIT).toBeGreaterThan(0)
  })
})
