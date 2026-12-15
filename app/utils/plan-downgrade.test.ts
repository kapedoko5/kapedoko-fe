import { describe, expect, test } from 'bun:test'
import {
  cardMetaLine,
  choosableCafes,
  defaultKeepText,
  downgradeBannerCafes,
  downgradeBannerText,
  downgradeErrorCopy,
  graceEndText,
  initialSelection,
  isAtLimit,
  keepLimitText,
  limitReachedText,
  parseChooseResult,
  parseDowngradeStatus,
  pausedCardNote,
  pickerIntroText,
  previewKeepIds,
  saveResultCopy,
  selectionCountText,
  sharedCardNote,
  toggleSelection,
  type DowngradeCafe,
} from './plan-downgrade'

const NOW = new Date('2026-12-15T04:00:00Z') // 15 Dec 2026, 12:00 Manila

function card(id: string, created: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Card ${id}`,
    name: `Card ${id}`,
    created_at: created,
    starts_at: created,
    ends_at: '2027-12-31T00:00:00Z',
    state: 'live',
    plan_inactive_at: null,
    shared: false,
    shop_count: 1,
    chosen: false,
    default_keep: false,
    will_keep: false,
    ...extra,
  }
}

function graceCafe(extra: Record<string, unknown> = {}) {
  return {
    shop_id: 'shop-1',
    name: 'Kape Uno',
    state: 'grace',
    current_tier: 'pro',
    current_tier_label: 'Pro',
    target_tier: 'starter',
    target_tier_label: 'Starter',
    in_grace: true,
    grace_ends_at: '2026-12-21T16:30:00Z', // 22 Dec 2026, 00:30 Manila
    subscription_id: 'sub-1',
    can_choose: true,
    needs_choice: true,
    stamp_cards: {
      limit: 1,
      active: 3,
      paused: 0,
      over_by: 2,
      chosen_ids: [],
      default_keep_ids: ['c3'],
      keep_ids: ['c3'],
      cards: [
        card('c3', '2026-12-10T00:00:00Z', { default_keep: true, will_keep: true }),
        card('c2', '2026-11-10T00:00:00Z', { shared: true, shop_count: 3 }),
        card('c1', '2026-10-10T00:00:00Z'),
      ],
    },
    cashier_seats: { limit: 0, used: 2, over_by: 2 },
    gallery_photos: { limit: 3, used: 5, over_by: 2, hidden_count: 0, hidden_keys: [] },
    last_downgrade: null,
    ...extra,
  }
}

function downgradedCafe(extra: Record<string, unknown> = {}) {
  return graceCafe({
    shop_id: 'shop-2',
    name: 'Kape Dos',
    state: 'downgraded',
    current_tier: 'starter',
    current_tier_label: 'Starter',
    in_grace: false,
    needs_choice: false,
    grace_ends_at: '2026-12-01T16:00:00Z',
    stamp_cards: {
      limit: 1,
      active: 1,
      paused: 2,
      over_by: 0,
      chosen_ids: [],
      default_keep_ids: ['d3'],
      keep_ids: ['d3'],
      cards: [
        card('d3', '2026-11-20T00:00:00Z', { default_keep: true, will_keep: true }),
        card('d2', '2026-11-10T00:00:00Z', { state: 'inactive', plan_inactive_at: '2026-12-02T00:00:00Z' }),
        card('d1', '2026-10-10T00:00:00Z', { state: 'inactive', plan_inactive_at: '2026-12-02T00:00:00Z' }),
      ],
    },
    last_downgrade: {
      subscription_id: 'sub-2',
      applied_at: '2026-12-02T00:00:00Z',
      reapplied_at: null,
      tier_after: 'starter',
      choice: 'default',
      cards_paused: 2,
      staff_removed: 1,
      invites_closed: 0,
      photos_hidden: 2,
    },
    ...extra,
  })
}

function parsedGrace(extra: Record<string, unknown> = {}): DowngradeCafe {
  return parseDowngradeStatus({ cafes: [graceCafe(extra)] })!.cafes[0]!
}

describe('parseDowngradeStatus', () => {
  test('reads the my_downgrade_status shape', () => {
    const status = parseDowngradeStatus({ cafes: [graceCafe(), downgradedCafe()], needs_choice: true, grace_days: 10 })!
    expect(status.graceDays).toBe(10)
    expect(status.needsChoice).toBe(true)
    const [a, b] = status.cafes
    expect(a!.shopId).toBe('shop-1')
    expect(a!.inGrace).toBe(true)
    expect(a!.targetTierLabel).toBe('Starter')
    expect(a!.stampCards.limit).toBe(1)
    expect(a!.stampCards.defaultKeepIds).toEqual(['c3'])
    expect(a!.stampCards.cards[1]!.shared).toBe(true)
    expect(a!.stampCards.cards[1]!.shopCount).toBe(3)
    expect(b!.state).toBe('downgraded')
    expect(b!.stampCards.cards[1]!.state).toBe('inactive')
    expect(b!.lastDowngrade?.cardsPaused).toBe(2)
  })

  test('null limit means unlimited; junk is dropped', () => {
    const status = parseDowngradeStatus({ cafes: [graceCafe({ stamp_cards: { limit: null, cards: [{ title: 'no id' }] } }), null, { name: 'x' }] })!
    expect(status.cafes).toHaveLength(1)
    expect(status.cafes[0]!.stampCards.limit).toBeNull()
    expect(status.cafes[0]!.stampCards.cards).toEqual([])
    expect(parseDowngradeStatus(null)).toBeNull()
    expect(parseDowngradeStatus([])).toBeNull()
  })

  test('choose result carries applied_now', () => {
    const r = parseChooseResult({ ...downgradedCafe(), applied_now: true })
    expect(r.appliedNow).toBe(true)
    expect(r.cafe?.shopId).toBe('shop-2')
    expect(parseChooseResult({ ...graceCafe(), applied_now: false }).appliedNow).toBe(false)
  })
})

describe('which cafes show', () => {
  test('picker lists choosable cafes, those needing a choice first', () => {
    const status = parseDowngradeStatus({
      cafes: [downgradedCafe(), graceCafe(), graceCafe({ shop_id: 'shop-3', can_choose: false })],
    })
    expect(choosableCafes(status).map((c) => c.shopId)).toEqual(['shop-1', 'shop-2'])
    expect(choosableCafes(null)).toEqual([])
  })

  test('banner: grace with needs_choice, or a recent downgrade with paused cards', () => {
    const status = parseDowngradeStatus({
      cafes: [graceCafe(), graceCafe({ shop_id: 'shop-4', needs_choice: false }), downgradedCafe()],
    })
    expect(downgradeBannerCafes(status, NOW).map((c) => c.shopId)).toEqual(['shop-1', 'shop-2'])
    // Long after the downgrade the desk stops nagging.
    expect(downgradeBannerCafes(status, new Date('2027-02-15T00:00:00Z')).map((c) => c.shopId)).toEqual(['shop-1'])
    const nothingPaused = parseDowngradeStatus({
      cafes: [downgradedCafe({ stamp_cards: { limit: 1, paused: 0, cards: [card('x', '2026-11-01T00:00:00Z')] } })],
    })
    expect(downgradeBannerCafes(nothingPaused, NOW)).toEqual([])
  })
})

describe('copy', () => {
  test('limits and counts', () => {
    expect(keepLimitText(1)).toBe('Keep up to 1 card')
    expect(keepLimitText(5)).toBe('Keep up to 5 cards')
    expect(keepLimitText(null)).toBe('Keep every card')
    expect(keepLimitText(0)).toBe('No stamp cards on this plan')
    expect(selectionCountText(1, 5)).toBe('1 of 5 chosen')
    expect(selectionCountText(3, null)).toBe('3 chosen')
    expect(limitReachedText(1)).toContain('Unselect one')
    expect(limitReachedText(null)).toBeNull()
  })

  test('grace end date is read in Manila time', () => {
    const cafe = parsedGrace()
    expect(graceEndText(cafe, NOW)).toBe('Grace ends 22 Dec 2026 · 7 days left')
    expect(graceEndText({ ...cafe, graceEndsAt: '2026-12-15T10:00:00Z' }, NOW)).toBe('Grace ends today, 15 Dec 2026')
    expect(graceEndText({ ...cafe, inGrace: false }, NOW)).toBe('Plan changed 22 Dec 2026')
    expect(graceEndText({ ...cafe, graceEndsAt: null }, NOW)).toBeNull()
  })

  test('banner text names the date and the default, never forever', () => {
    const grace = downgradeBannerText(parsedGrace(), NOW)
    expect(grace).toContain('Pro ends on 22 Dec 2026')
    expect(grace).toContain('Starter keeps up to 1 stamp card')
    expect(grace).toContain('newest cards stay on')
    const after = downgradeBannerText(parseDowngradeStatus({ cafes: [downgradedCafe()] })!.cafes[0]!, NOW)
    expect(after).toContain('2 stamp cards are paused')
    expect(after).toContain('Stamps and rewards are kept')
    for (const text of [grace, after, pickerIntroText(parsedGrace())]) {
      expect(text.toLowerCase()).not.toContain('forever')
      expect(text).not.toContain('₱')
    }
  })

  test('picker intro says when saving applies at once', () => {
    expect(pickerIntroText(parsedGrace())).toContain('Nothing changes until 22 Dec 2026')
    const after = parseDowngradeStatus({ cafes: [downgradedCafe()] })!.cafes[0]!
    expect(pickerIntroText(after)).toContain('Saving applies right away')
  })

  test('default keep names the newest cards', () => {
    expect(defaultKeepText(parsedGrace())).toBe('If you do nothing, the newest card keeps running: Card c3.')
    const two = parsedGrace({ stamp_cards: { ...graceCafe().stamp_cards, limit: 2, default_keep_ids: ['c3', 'c2'] } })
    expect(defaultKeepText(two)).toBe('If you do nothing, the newest cards keep running: Card c3 and Card c2.')
    const none = parsedGrace({ stamp_cards: { ...graceCafe().stamp_cards, limit: 0, default_keep_ids: [] } })
    expect(defaultKeepText(none)).toBe('If you do nothing, every card is paused.')
  })

  test('shared, paused and meta notes', () => {
    expect(sharedCardNote({ shared: true, shopCount: 3 })).toContain('Also on 2 other cafes')
    expect(sharedCardNote({ shared: true, shopCount: 2 })).toContain('Also on 1 other cafe.')
    expect(sharedCardNote({ shared: false, shopCount: 1 })).toBeNull()
    expect(pausedCardNote({ state: 'inactive', planInactiveAt: '2026-12-02T00:00:00Z' })).toContain('keep their stamps')
    expect(pausedCardNote({ state: 'live', planInactiveAt: null })).toBeNull()
    expect(cardMetaLine({ createdAt: '2026-12-10T00:00:00Z' }, { totalStamps: 10, holders: 1, stampsGiven: 4 }))
      .toBe('Created 10 Dec 2026 · 10 stamps · 1 customer · 4 stamps given')
    expect(cardMetaLine({ createdAt: null })).toBe('')
  })

  test('save result copy', () => {
    expect(saveResultCopy({ appliedNow: true, usedDefault: false, graceEndsAt: null }).title).toBe('Choice applied')
    const saved = saveResultCopy({ appliedNow: false, usedDefault: true, graceEndsAt: '2026-12-21T16:30:00Z' })
    expect(saved.title).toBe('Using the default')
    expect(saved.message).toContain('22 Dec 2026')
  })

  test('error copy', () => {
    expect(downgradeErrorCopy('Could not find the function public.choose_downgrade_cards in the schema cache'))
      .toContain('not open yet')
    expect(downgradeErrorCopy('Your Starter plan keeps up to 1 stamp card at Kape Uno. Choose 1 or fewer.'))
      .toBe('Your Starter plan keeps up to 1 stamp card at Kape Uno. Choose 1 or fewer.')
    expect(downgradeErrorCopy('TypeError: Failed to fetch')).toContain('offline')
    expect(downgradeErrorCopy('')).toBe('Could not save your choice. Try again.')
    expect(downgradeErrorCopy('new row violates row-level security policy')).toBe('Could not save your choice. Try again.')
  })
})

describe('selection', () => {
  test('starts from the saved choice, else the default, capped to the limit', () => {
    expect(initialSelection(parsedGrace())).toEqual(['c3'])
    const chosen = parsedGrace({ stamp_cards: { ...graceCafe().stamp_cards, chosen_ids: ['c1', 'c2', 'gone'] } })
    expect(initialSelection(chosen)).toEqual(['c1'])
  })

  test('toggle refuses to go past the limit', () => {
    expect(toggleSelection([], 'a', 1)).toEqual({ selected: ['a'], blocked: false })
    expect(toggleSelection(['a'], 'b', 1)).toEqual({ selected: ['a'], blocked: true })
    expect(toggleSelection(['a'], 'a', 1)).toEqual({ selected: [], blocked: false })
    expect(toggleSelection(['a', 'b'], 'c', null)).toEqual({ selected: ['a', 'b', 'c'], blocked: false })
    expect(toggleSelection([], 'a', 0).blocked).toBe(true)
    expect(isAtLimit(['a'], 1)).toBe(true)
    expect(isAtLimit(['a'], null)).toBe(false)
  })

  test('preview: chosen first, then the newest running cards, up to the limit', () => {
    const cafe = parsedGrace({ stamp_cards: { ...graceCafe().stamp_cards, limit: 2 } })
    expect(previewKeepIds(cafe, [])).toEqual(['c3', 'c2'])
    expect(previewKeepIds(cafe, ['c1'])).toEqual(['c1', 'c3'])
    expect(previewKeepIds(cafe, ['c1', 'c2'])).toEqual(['c1', 'c2'])
    expect(previewKeepIds(cafe, ['unknown'])).toEqual(['c3', 'c2'])
  })

  test('preview after a downgrade: paused cards come back only when chosen', () => {
    const cafe = parseDowngradeStatus({ cafes: [downgradedCafe()] })!.cafes[0]!
    expect(previewKeepIds(cafe, [])).toEqual(['d3'])
    expect(previewKeepIds(cafe, ['d1'])).toEqual(['d1'])
    const roomy = { ...cafe, stampCards: { ...cafe.stampCards, limit: 2 } }
    expect(previewKeepIds(roomy, ['d1'])).toEqual(['d1', 'd3'])
    expect(previewKeepIds({ ...cafe, stampCards: { ...cafe.stampCards, limit: null } }, [])).toEqual(['d3'])
  })
})
