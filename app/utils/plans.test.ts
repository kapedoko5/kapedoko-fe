import { describe, expect, test } from 'bun:test'
import {
  formatPlanDate, formatPlanPrice, graceDaysLeft, graceText, isInGrace, limitState, manilaDaysUntil,
  mergeFeatures, parseOwnerPlan, parsePlanCatalog, pioneerStatusText, planLabel,
  PRO_PIN_LABEL, type CafePlan,
} from './plans'

const cafe = (over: Partial<CafePlan> = {}): CafePlan => ({
  shopId: 's1', name: 'A', tier: 'pro', label: 'Pro', state: 'grace', inGrace: true, source: null,
  startsAt: null, endsAt: null, graceUntil: '2027-01-10T00:00:00Z', planFeatures: {}, features: {}, limits: {}, usage: {},
  ...over,
})

describe('parse', () => {
  test('owner plan normalizes and tolerates junk', () => {
    expect(parseOwnerPlan(null)).toBeNull()
    const p = parseOwnerPlan({
      cafes: [{ shop_id: 's1', name: 'A', plan: { tier: 'pro', label: 'Pro', state: 'active' },
        plan_features: { theme: true }, features: { theme: true, ad_poster: true },
        limits: { stamp_cards: 5, cashier_seats: null }, usage: { stamp_cards: '2' } }, { name: 'no id' }],
      pioneer: [{ id: 'p', shop_id: 's1', status: 'active', free_until: '2027-12-15T00:00:00Z' }],
      open_request: { id: 'r', requested_tier: 'chain', status: 'open' },
      chain: { min_cafes: 3, cafe_count: 1, qualifies: false },
    })!
    expect(p.cafes).toHaveLength(1)
    expect(p.cafes[0]!.limits).toEqual({ stamp_cards: 5, cashier_seats: null })
    expect(p.cafes[0]!.usage.stamp_cards).toBe(2)
    expect(p.openRequest?.requestedTier).toBe('chain')
    expect(parseOwnerPlan({})!.cafes).toEqual([])
  })
  test('catalog keeps null price', () => {
    const c = parsePlanCatalog({
      tiers: [{ code: 'pro', label: 'Pro', monthly_price: null, currency: 'PHP', features: {}, limits: {}, sort_order: 2 }],
      settings: { grace_days: 7, near_pct: 80, pioneer: { enabled: true, free_days: 365, slots_total: 50 } },
    })!
    expect(c.tiers[0]!.monthlyPrice).toBeNull()
    expect(c.settings.pioneerEnabled).toBe(true)
    expect(c.settings.pioneerSlotsUsed).toBeNull()
  })
  test('catalog reads pioneer slots_used when sent', () => {
    const at = (v: unknown) => parsePlanCatalog({ tiers: [], settings: { pioneer: { slots_total: 50, slots_used: v } } })!.settings.pioneerSlotsUsed
    expect(at(37)).toBe(37)
    expect(at('12')).toBe(12)
    expect(at(0)).toBe(0)
    expect(at(-1)).toBeNull()
    expect(at('x')).toBeNull()
    expect(at(null)).toBeNull()
  })
})

describe('mergeFeatures', () => {
  test('placement OR plan', () => {
    expect(mergeFeatures({ theme: true, analytics: false }, { analytics: true, ad_poster: false })).toEqual({
      theme: true, analytics: true, ad_poster: false,
    })
    expect(mergeFeatures(null, undefined)).toEqual({})
  })
})

describe('limitState', () => {
  test('boundaries', () => {
    expect(limitState(5, 3).status).toBe('ok')
    expect(limitState(5, 4).status).toBe('near')
    expect(limitState(5, 5)).toMatchObject({ status: 'at', remaining: 0 })
    expect(limitState(5, 6)).toMatchObject({ status: 'over', remaining: 0 })
    expect(limitState(10, 8).status).toBe('near')
    expect(limitState(10, 7).status).toBe('ok')
  })
  test('zero limit and unlimited', () => {
    expect(limitState(0, 0).status).toBe('at')
    expect(limitState(0, 1).status).toBe('over')
    expect(limitState(null, 999)).toMatchObject({ status: 'unlimited', remaining: null })
    expect(limitState(undefined, 0).status).toBe('unlimited')
  })
})

describe('dates and Pioneer', () => {
  test('Manila date, not UTC', () => {
    // 2027-12-14T17:00Z is 15 Dec 01:00 in Manila.
    expect(formatPlanDate('2027-12-14T17:00:00Z')).toBe('15 Dec 2027')
    expect(formatPlanDate('2027-12-15T15:59:00Z')).toBe('15 Dec 2027')
    expect(formatPlanDate('2027-12-15T16:00:00Z')).toBe('16 Dec 2027')
    expect(manilaDaysUntil('2027-12-15T00:00:00Z', new Date('2027-12-14T16:30:00Z'))).toBe(0)
  })
  test('status text', () => {
    const now = new Date('2026-12-15T00:00:00Z')
    const p = { id: 'p', shopId: 's1', status: 'active', freeUntil: '2027-12-14T17:00:00Z', endedAt: null }
    expect(pioneerStatusText(p, now)).toBe('Pro free until 15 Dec 2027')
    expect(pioneerStatusText({ ...p, status: 'ended' }, now)).toBeNull()
    expect(pioneerStatusText(null)).toBeNull()
    expect(pioneerStatusText(p, new Date('2028-03-01T00:00:00Z'))).toContain('ended')
  })
  test('grace helpers', () => {
    const now = new Date('2027-01-07T00:00:00Z')
    expect(isInGrace(cafe())).toBe(true)
    expect(isInGrace(cafe({ inGrace: false, state: 'active' }))).toBe(false)
    expect(graceDaysLeft(cafe(), now)).toBe(3)
    expect(graceDaysLeft(cafe({ graceUntil: null }), now)).toBeNull()
    expect(graceText(cafe({ inGrace: false, state: 'active' }), now)).toBeNull()
  })
})

describe('price', () => {
  test('coming soon, formatted, hidden on native', () => {
    expect(formatPlanPrice(null)).toBe('Coming soon')
    expect(formatPlanPrice(499, 'PHP')).toBe('₱499/month')
    expect(formatPlanPrice(499, 'PHP', { isNativeApp: true })).toBeNull()
    expect(formatPlanPrice(null, 'PHP', { isNativeApp: true })).toBeNull()
  })
})

describe('copy', () => {
  test('labels and no "forever"', () => {
    expect(planLabel('pro')).toBe('Pro')
    expect(planLabel('chain')).toBe('Chain')
    expect(planLabel(undefined)).toBe('Starter')
    expect(PRO_PIN_LABEL).toBe('Pro pin')
    const copy = [
      formatPlanPrice(null), formatPlanPrice(100), PRO_PIN_LABEL, planLabel('pro'),
      pioneerStatusText({ id: 'p', shopId: 's', status: 'active', freeUntil: '2027-12-15T00:00:00Z', endedAt: null }, new Date('2026-12-15')),
      graceText(cafe(), new Date('2027-01-07')),
    ]
    for (const c of copy) expect(String(c).toLowerCase()).not.toContain('forever')
  })
})
