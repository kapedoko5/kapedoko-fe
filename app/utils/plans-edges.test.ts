// Edge cases for ticket #88 that the main plan tests do not pin down:
// the Pioneer free-period boundary, the subscription window boundaries
// (mirror of plan_window_state) and the card retention order (mirror of
// plan_card_keep_pass: chosen first, then newest, id as the tie-break).
import { describe, expect, test } from 'bun:test'
import { manilaDaysUntil, pioneerStatusText } from './plans'
import { subscriptionWindowState } from './admin-plans'
import { previewKeepIds, type DowngradeCafe } from './plan-downgrade'

const pioneer = (freeUntil: string) => ({ id: 'p', shopId: 's1', status: 'active', freeUntil, endedAt: null })

describe('Pioneer free period boundary (Manila days)', () => {
  // free_until = 2027-12-14T17:00Z, which is 15 Dec 2027 01:00 in Manila.
  const freeUntil = '2027-12-14T17:00:00Z'

  test('on the last day it still says free until; the next Manila day says ended', () => {
    expect(pioneerStatusText(pioneer(freeUntil), new Date('2027-12-15T15:59:00Z'))).toBe('Pro free until 15 Dec 2027')
    expect(pioneerStatusText(pioneer(freeUntil), new Date('2027-12-15T16:00:00Z'))).toBe('Pro free period ended 15 Dec 2027')
  })

  test('365 free days from the enrolment instant lands on the same Manila clock time a year on', () => {
    const enrolled = new Date('2026-12-15T04:00:00Z') // 12:00 Manila
    const end = new Date(enrolled.getTime() + 365 * 86_400_000).toISOString()
    expect(end).toBe('2027-12-15T04:00:00.000Z')
    expect(manilaDaysUntil(end, enrolled)).toBe(365)
  })

  test('days until is negative once past and null for junk', () => {
    expect(manilaDaysUntil('2026-12-10T00:00:00Z', new Date('2026-12-15T04:00:00Z'))).toBe(-5)
    expect(manilaDaysUntil('not a date', new Date('2026-12-15T04:00:00Z'))).toBeNull()
  })
})

describe('subscription window boundaries', () => {
  const now = new Date('2026-12-15T00:00:00Z')
  const row = (over: Record<string, string | null>) => ({
    status: 'active', starts_at: '2026-01-01T00:00:00Z', ends_at: null as string | null, grace_until: null as string | null, ...over,
  })

  test('ends exactly now is already grace; grace ending exactly now is expired', () => {
    expect(subscriptionWindowState(row({ ends_at: '2026-12-15T00:00:00Z' }), 7, now)).toBe('grace')
    expect(subscriptionWindowState(row({ ends_at: '2026-12-10T00:00:00Z', grace_until: '2026-12-15T00:00:00Z' }), 7, now)).toBe('expired')
  })

  test('no grace_until uses the program grace days; grace_until = ends_at means no grace', () => {
    expect(subscriptionWindowState(row({ ends_at: '2026-12-09T00:00:00Z' }), 7, now)).toBe('grace')
    expect(subscriptionWindowState(row({ ends_at: '2026-12-08T00:00:00Z' }), 7, now)).toBe('expired')
    expect(subscriptionWindowState(row({ ends_at: '2026-12-14T00:00:00Z', grace_until: '2026-12-14T00:00:00Z' }), 7, now)).toBe('expired')
  })

  test('a start exactly now is active, not scheduled', () => {
    expect(subscriptionWindowState(row({ starts_at: '2026-12-15T00:00:00Z' }), 7, now)).toBe('active')
  })
})

describe('card retention order', () => {
  const card = (id: string, createdAt: string | null, extra: Record<string, unknown> = {}) => ({
    id, title: id, createdAt, startsAt: null, endsAt: null, state: 'live', planInactiveAt: null,
    shared: false, shopCount: 1, chosen: false, defaultKeep: false, willKeep: false, ...extra,
  })
  const cafe = (limit: number | null, cards: ReturnType<typeof card>[]) =>
    ({ stampCards: { limit, cards } }) as unknown as DowngradeCafe

  const four = [
    card('a1', '2026-10-01T00:00:00Z'), card('a2', '2026-11-01T00:00:00Z'),
    card('a3', '2026-12-01T00:00:00Z'), card('a4', '2026-12-10T00:00:00Z'),
  ]

  test('default keeps the newest up to the limit, whatever order the server sent', () => {
    expect(previewKeepIds(cafe(1, four), [])).toEqual(['a4'])
    expect(previewKeepIds(cafe(3, [...four].reverse()), [])).toEqual(['a4', 'a3', 'a2'])
  })

  test('equal creation times fall back to id order (a stable, deterministic keep)', () => {
    const tied = [card('b2', '2026-12-01T00:00:00Z'), card('b1', '2026-12-01T00:00:00Z'), card('b3', '2026-12-01T00:00:00Z')]
    expect(previewKeepIds(cafe(2, tied), [])).toEqual(['b1', 'b2'])
  })

  test('a card with no created_at sorts last', () => {
    expect(previewKeepIds(cafe(1, [card('x', null), card('y', '2020-01-01T00:00:00Z')]), [])).toEqual(['y'])
  })

  test('limit 0 keeps nothing, null keeps everything running', () => {
    expect(previewKeepIds(cafe(0, four), [])).toEqual([])
    expect(previewKeepIds(cafe(null, four), [])).toEqual(['a4', 'a3', 'a2', 'a1'])
  })

  test('an owner choice beats age, duplicates in the choice are ignored', () => {
    expect(previewKeepIds(cafe(1, four), ['a1', 'a1'])).toEqual(['a1'])
    expect(previewKeepIds(cafe(2, four), ['a2'])).toEqual(['a2', 'a4'])
  })

  test('paused cards are skipped by the default but can be chosen', () => {
    const paused = [card('p1', '2026-12-10T00:00:00Z', { planInactiveAt: '2026-12-11T00:00:00Z', state: 'inactive' }), card('p2', '2026-11-01T00:00:00Z')]
    expect(previewKeepIds(cafe(1, paused), [])).toEqual(['p2'])
    expect(previewKeepIds(cafe(1, paused), ['p1'])).toEqual(['p1'])
  })
})
