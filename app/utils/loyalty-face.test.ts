import { describe, expect, test } from 'bun:test'
import {
  blendHex,
  LOYALTY_FACE_INK_HEX,
  loyaltyCafeLine,
  loyaltyCoverCrop,
  loyaltyFaceBackdropHex,
  loyaltyFaceFillHex,
  loyaltyStampMarkHex,
  loyaltyViewFromDraft,
  rgbToHex,
} from './loyalty-face'
import { newLoyaltyDraft } from './owner-loyalty'

describe('loyalty face helpers', () => {
  test('picks a plain face that reads with the text color', () => {
    expect(loyaltyFaceFillHex('#FFFFFF')).toBe(LOYALTY_FACE_INK_HEX)
    expect(loyaltyFaceFillHex('#1C1917')).toBe('#FAF8F5')
    expect(loyaltyFaceFillHex('nope')).toBe(LOYALTY_FACE_INK_HEX)
  })

  test('blends and formats hex colors', () => {
    expect(blendHex('#FFFFFF', '#000000', 0.5)).toBe('#808080')
    expect(blendHex('#FFFFFF', '#000000', 0)).toBe('#FFFFFF')
    expect(blendHex('#FFFFFF', '#000000', 2)).toBe('#000000')
    expect(rgbToHex(255, 0, 16.4)).toBe('#FF0010')
    expect(rgbToHex(-4, 300, Number.NaN)).toBe('#00FF00')
  })

  test('works out the backdrop behind the card text', () => {
    expect(loyaltyFaceBackdropHex({ textHex: '#FFFFFF', hasImage: false, imageHex: null, scrim: false })).toBe(LOYALTY_FACE_INK_HEX)
    expect(loyaltyFaceBackdropHex({ textHex: '#FFFFFF', hasImage: true, imageHex: null, scrim: true })).toBeNull()
    expect(loyaltyFaceBackdropHex({ textHex: '#FFFFFF', hasImage: true, imageHex: '#ffffff', scrim: false })).toBe('#FFFFFF')
    const scrimmed = loyaltyFaceBackdropHex({ textHex: '#FFFFFF', hasImage: true, imageHex: '#FFFFFF', scrim: true })
    expect(scrimmed).not.toBe('#FFFFFF')
    expect(scrimmed).toMatch(/^#[0-9A-F]{6}$/)
  })

  test('marks filled stamps with ink or white', () => {
    expect(loyaltyStampMarkHex('#D9793B')).toBe(LOYALTY_FACE_INK_HEX)
    expect(loyaltyStampMarkHex('#1F2A44')).toBe('#FFFFFF')
  })

  test('names one cafe or the first plus a count', () => {
    expect(loyaltyCafeLine([])).toBeNull()
    expect(loyaltyCafeLine(['Kape Uno'])).toBe('Kape Uno')
    expect(loyaltyCafeLine(['Kape Uno', 'Kape Dos', ' '])).toBe('Kape Uno + 1 more')
  })

  test('maps the centered 1.586 crop of an image', () => {
    expect(loyaltyCoverCrop(1586, 1000)).toEqual({ left: 0, top: 0, width: 100, height: 100 })
    const wide = loyaltyCoverCrop(3172, 1000)
    expect(wide.width).toBe(50)
    expect(wide.left).toBe(25)
    const tall = loyaltyCoverCrop(1000, 1000)
    expect(tall.width).toBe(100)
    expect(tall.height).toBeCloseTo(63.05, 1)
    expect(loyaltyCoverCrop(0, 0)).toEqual({ left: 0, top: 0, width: 100, height: 100 })
  })

  test('builds a preview view from a draft', () => {
    const draft = newLoyaltyDraft(new Date('2026-12-12T04:10:00Z'))
    draft.rewards = [
      { atStamp: 10, title: 'Free latte', details: '' },
      { atStamp: 99, title: 'Out of range', details: '' },
    ]
    const view = loyaltyViewFromDraft(draft, { cafeNames: ['Kape Uno', 'Kape Dos'] })
    expect(view.name).toBe('Your stamp card')
    expect(view.stamps).toBe(4)
    expect(view.cafeName).toBe('Kape Uno + 1 more')
    expect(view.rewards).toEqual([{ at_stamp: 10, title: 'Free latte', details: null }])
  })
})
