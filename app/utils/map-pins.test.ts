import { describe, expect, test } from 'bun:test'
import { CUP_PIN_FILL, CUP_PIN_SVG, LOCAL_PIN_FILL, LOCAL_PIN_SVG } from './map-pins'

describe('map pin artwork', () => {
  test('local pin is a plain brand-teal circle with no badge', () => {
    expect(LOCAL_PIN_FILL).toBe('#1F6F6B')
    expect(LOCAL_PIN_SVG).toContain('<circle')
    expect(LOCAL_PIN_SVG).toContain(`fill="${LOCAL_PIN_FILL}"`)
    expect(LOCAL_PIN_SVG).not.toContain('#D9793B')
    expect(LOCAL_PIN_SVG.match(/<circle/g)?.length).toBe(1)
    expect(LOCAL_PIN_SVG).toContain('viewBox="0 0 40 40"')
    expect(LOCAL_PIN_SVG).toContain('aria-hidden="true"')
  })

  test('big chain pin keeps the espresso cup', () => {
    expect(CUP_PIN_SVG).toContain('<circle')
    expect(CUP_PIN_SVG.toLowerCase()).toContain(CUP_PIN_FILL.toLowerCase())
    expect(CUP_PIN_SVG).not.toContain('#1F6F6B')
  })
})
