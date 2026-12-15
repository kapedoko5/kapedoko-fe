import { describe, expect, test } from 'bun:test'
import {
  WALLET_PEEK_MAX,
  WALLET_PEEK_MIN,
  WALLET_PILE_STRIP,
  stampGridRows,
  stampProgressLabel,
  walletCardHeight,
  walletOpenLayout,
  walletStackLayout,
} from './loyalty-wallet'

describe('closed stack', () => {
  test('card height follows the credit-card ratio', () => {
    expect(walletCardHeight(343)).toBe(216)
    expect(walletCardHeight(-5)).toBe(0)
  })

  test('empty and single stacks', () => {
    expect(walletStackLayout({ count: 0, viewportHeight: 700, cardWidth: 343 })).toEqual({ cardHeight: 216, peek: 0, offsets: [], height: 0 })
    expect(walletStackLayout({ count: 1, viewportHeight: 700, cardWidth: 343 })).toEqual({ cardHeight: 216, peek: 0, offsets: [0], height: 216 })
  })

  test('roomy screens use the full strip', () => {
    const layout = walletStackLayout({ count: 4, viewportHeight: 800, cardWidth: 343 })
    expect(layout.peek).toBe(WALLET_PEEK_MAX)
    expect(layout.offsets).toEqual([0, 56, 112, 168])
    expect(layout.height).toBe(168 + 216)
  })

  test('strips shrink to fit, but never below the minimum', () => {
    const fit = walletStackLayout({ count: 10, viewportHeight: 600, cardWidth: 343 })
    expect(fit.peek).toBe(Math.floor((600 - 216) / 9))
    expect(fit.height).toBeLessThanOrEqual(600)
    const crowded = walletStackLayout({ count: 30, viewportHeight: 600, cardWidth: 343 })
    expect(crowded.peek).toBe(WALLET_PEEK_MIN)
    expect(crowded.offsets.at(-1)).toBe(29 * WALLET_PEEK_MIN)
  })

  test('bad input degrades safely', () => {
    expect(walletStackLayout({ count: Number.NaN, viewportHeight: 600, cardWidth: 343 }).offsets).toEqual([])
    expect(walletStackLayout({ count: 3, viewportHeight: Number.NaN, cardWidth: 343 }).peek).toBe(WALLET_PEEK_MIN)
  })
})

describe('open card', () => {
  test('lifts the chosen card and piles the rest in order', () => {
    const layout = walletOpenLayout({ count: 4, openIndex: 2, viewportHeight: 800, cardWidth: 343 })
    const pileHeight = 2 * WALLET_PILE_STRIP + WALLET_PEEK_MIN
    const pileTop = 800 - pileHeight
    expect(layout.offsets).toEqual([pileTop, pileTop + WALLET_PILE_STRIP, 0, pileTop + 2 * WALLET_PILE_STRIP])
    expect(layout.height).toBe(800)
  })

  test('short screens keep the pile under the open card', () => {
    const layout = walletOpenLayout({ count: 3, openIndex: 0, viewportHeight: 100, cardWidth: 343 })
    expect(layout.offsets[0]).toBe(0)
    expect(layout.offsets[1]).toBe(216 + WALLET_PILE_STRIP)
  })

  test('single card and clamped index', () => {
    expect(walletOpenLayout({ count: 1, openIndex: 0, viewportHeight: 800, cardWidth: 343 })).toEqual({ cardHeight: 216, offsets: [0], height: 216 })
    expect(walletOpenLayout({ count: 2, openIndex: 9, viewportHeight: 800, cardWidth: 343 }).offsets[1]).toBe(0)
    expect(walletOpenLayout({ count: 0, openIndex: 0, viewportHeight: 800, cardWidth: 343 }).offsets).toEqual([])
  })
})

describe('stamp grid', () => {
  const rewards = [
    { at_stamp: 5, title: 'Free pastry' },
    { at_stamp: 8, title: 'Free coffee' },
  ]

  test('five per row, filled up to the count, milestones marked', () => {
    const rows = stampGridRows(10, 6, rewards)
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.length)).toEqual([5, 5])
    expect(rows.flat().filter((slot) => slot.filled).map((slot) => slot.index)).toEqual([1, 2, 3, 4, 5, 6])
    expect(rows[0]![4]).toEqual({ index: 5, filled: true, milestone: 'Free pastry' })
    expect(rows[1]![2]).toEqual({ index: 8, filled: false, milestone: 'Free coffee' })
    expect(rows[1]![4]).toEqual({ index: 10, filled: false, milestone: null })
  })

  test('uneven last row', () => {
    expect(stampGridRows(12, 0, []).map((row) => row.length)).toEqual([5, 5, 2])
  })

  test('clamps odd input', () => {
    expect(stampGridRows(4, 9, []).flat().every((slot) => slot.filled)).toBe(true)
    expect(stampGridRows(4, -2, []).flat().some((slot) => slot.filled)).toBe(false)
    expect(stampGridRows(0, 0, [])).toEqual([])
    expect(stampGridRows(10, 0, [{ at_stamp: 30, title: 'Off card' }]).flat().some((slot) => slot.milestone)).toBe(false)
  })

  test('progress label', () => {
    expect(stampProgressLabel(4, 10)).toBe('4 of 10')
    expect(stampProgressLabel(14, 10)).toBe('10 of 10')
  })
})
