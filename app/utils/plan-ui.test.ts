import { describe, expect, test } from 'bun:test'
import {
  cafeLimitViews,
  cafePlanDatesText,
  cafePlanStateLabel,
  cafesWithFreeSeat,
  cardCafeGate,
  compactUsageLine,
  deskPlanCta,
  deskPlanHeadline,
  hasRoomSomewhere,
  lockedFeatureCopy,
  meterPct,
  meterText,
  openRequestCreatedAt,
  openRequestText,
  parseOwnerSubscriptions,
  planFeatureName,
  planMeters,
  redemptionNote,
  seatBlockReason,
  seatMeter,
  stampCardBannerLines,
  stampCardsFullCopy,
  subscriptionDatesText,
  subscriptionSourceLabel,
  subscriptionStateLabel,
  tierFeatureLines,
  tierPriceText,
  unlockingTier,
  unlockingTierForLimit,
  upgradeMessageError,
  upgradeRequestErrorCopy,
  upgradeTierOptions,
  worstLimitStatus,
} from './plan-ui'
import { limitState, type CafePlan, type PlanTier } from './plans'

const plan = (over: Partial<CafePlan> = {}): CafePlan => ({
  shopId: 's1', name: 'Kape A', tier: 'starter', label: 'Starter', state: 'starter', inGrace: false, source: null,
  startsAt: null, endsAt: null, graceUntil: null, planFeatures: {}, features: {},
  limits: { stamp_cards: 1, cashier_seats: 0, gallery_photos: 3, monthly_redemptions: null },
  usage: { stamp_cards: 1, cashier_seats: 0, gallery_photos: 2, monthly_redemptions: 7 },
  ...over,
})

const tiers: PlanTier[] = [
  { code: 'chain', label: 'Chain', monthlyPrice: 2499, currency: 'PHP', sortOrder: 30,
    features: { analytics_basic: true, analytics_full: true, analytics_cross_branch: true, card_branding: true, multi_branch_card: true, pro_pin: true, priority_search: true, theme: true, ad_poster: true, qr_poster: true },
    limits: { stamp_cards: null, cashier_seats: null, gallery_photos: 8, monthly_redemptions: null } },
  { code: 'starter', label: 'Starter', monthlyPrice: null, currency: 'PHP', sortOrder: 10,
    features: { analytics_basic: true, card_branding: false, theme: false },
    limits: { stamp_cards: 1, cashier_seats: 0, gallery_photos: 3, monthly_redemptions: null } },
  { code: 'pro', label: 'Pro', monthlyPrice: null, currency: 'PHP', sortOrder: 20,
    features: { analytics_basic: true, analytics_full: true, card_branding: true, pro_pin: true, priority_search: true, theme: true, ad_poster: true, qr_poster: true },
    limits: { stamp_cards: 5, cashier_seats: 3, gallery_photos: 8, monthly_redemptions: null } },
]

describe('meters', () => {
  test('text and fill for every limit shape', () => {
    expect(meterText(limitState(5, 2))).toBe('2 of 5')
    expect(meterText(limitState(null, 4))).toBe('4 · Unlimited')
    expect(meterText(limitState(0, 0))).toBe('Not included')
    expect(meterText(limitState(0, 2))).toBe('2 of 0')
    expect(meterPct(limitState(4, 1))).toBe(25)
    expect(meterPct(limitState(null, 9))).toBe(0)
    expect(meterPct(limitState(2, 5))).toBe(100)
    expect(meterPct(limitState(0, 1))).toBe(100)
  })

  test('planMeters covers the four limits with flags', () => {
    const meters = planMeters(plan())
    expect(meters.map((m) => m.key)).toEqual(['stamp_cards', 'cashier_seats', 'gallery_photos', 'monthly_redemptions'])
    expect(meters[0]!.flag).toBe('At limit')
    expect(meters[1]!.text).toBe('Not included')
    expect(meters[2]!.state.status).toBe('ok')
    expect(meters[3]!.text).toBe('7 · Unlimited')
    expect(worstLimitStatus(meters)).toBe('at')
    expect(worstLimitStatus(planMeters(plan({ usage: { gallery_photos: 9 } })))).toBe('over')
  })

  test('missing limit keys read as unlimited', () => {
    const meters = planMeters(plan({ limits: {} }))
    expect(meters.every((m) => m.state.status === 'unlimited')).toBe(true)
  })

  test('compact usage line for multi-cafe desks', () => {
    expect(compactUsageLine(planMeters(plan()))).toBe('Cards 1 of 1 · Seats not included · Photos 2 of 3')
    expect(compactUsageLine(planMeters(plan({ limits: { stamp_cards: null, cashier_seats: 3, gallery_photos: 8 } }))))
      .toBe('Cards 1, unlimited · Seats 0 of 3 · Photos 2 of 8')
  })
})

describe('tiers and locks', () => {
  test('unlocking tier comes from the catalog, lowest first', () => {
    expect(unlockingTier('theme', tiers)).toEqual({ code: 'pro', label: 'Pro' })
    expect(unlockingTier('multi_branch_card', tiers)).toEqual({ code: 'chain', label: 'Chain' })
    expect(unlockingTier('theme', null)).toEqual({ code: 'pro', label: 'Pro' })
    expect(unlockingTier('multi_branch_card', [])).toEqual({ code: 'chain', label: 'Chain' })
    expect(unlockingTierForLimit('cashier_seats', tiers).label).toBe('Pro')
    expect(unlockingTierForLimit('cashier_seats', null).label).toBe('Pro')
  })

  test('locked copy names the plan and the cafes, never a price or partnership', () => {
    expect(lockedFeatureCopy('Ad Poster', 'Pro')).toBe('Ad Poster comes with the Pro plan.')
    expect(lockedFeatureCopy('Theme', 'Pro', ['A'])).toBe('Theme comes with the Pro plan. A is not on it yet.')
    expect(lockedFeatureCopy('Theme', 'Pro', ['A', 'B', 'C', 'D'])).toBe('Theme comes with the Pro plan. A, B and 2 more are not on it yet.')
    expect(lockedFeatureCopy('Theme', 'Pro')).not.toMatch(/partner|₱|forever/i)
  })

  test('feature lines in plain words', () => {
    const starter = tierFeatureLines(tiers[1]!)
    expect(starter).toContain('1 active stamp card')
    expect(starter).toContain('No cashier staff (you work the counter)')
    expect(starter).toContain('Basic analytics (30-day totals)')
    const pro = tierFeatureLines(tiers[2]!)
    expect(pro).toContain('5 active stamp cards')
    expect(pro).toContain('3 cashier seats')
    expect(pro).toContain('Pro pin on the map')
    expect(pro).toContain('Full analytics')
    const chain = tierFeatureLines(tiers[0]!)
    expect(chain).toContain('Unlimited active stamp cards')
    expect(chain).toContain('One stamp card shared across your cafes')
    expect(chain).toContain('Full analytics, per cafe and across cafes')
    for (const line of [...starter, ...pro, ...chain]) expect(line).not.toMatch(/partner|forever/i)
    expect(planFeatureName('pro_pin')).toBe('Pro pin')
  })

  test('prices: coming soon, free starter, hidden in native shells', () => {
    expect(tierPriceText(tiers[2]!, false)).toBe('Coming soon')
    expect(tierPriceText(tiers[0]!, false)).toBe('₱2499/month')
    expect(tierPriceText(tiers[1]!, false)).toBe('Free')
    expect(tierPriceText(tiers[0]!, true)).toBeNull()
    expect(tierPriceText(tiers[1]!, true)).toBeNull()
  })
})

describe('subscriptions and requests', () => {
  test('parses subscriptions defensively', () => {
    expect(parseOwnerSubscriptions(null)).toEqual([])
    expect(parseOwnerSubscriptions({ subscriptions: 'x' })).toEqual([])
    const subs = parseOwnerSubscriptions({
      subscriptions: [
        { id: 'a', tier: 'pro', source: 'pioneer', status: 'active', state: 'grace', starts_at: '2026-01-01T00:00:00Z',
          ends_at: '2026-12-01T00:00:00Z', grace_until: '2026-12-20T00:00:00Z', shop_ids: ['s1', 's2'], covered_shop_ids: ['s1'] },
        { tier: 'pro' },
      ],
    })
    expect(subs).toHaveLength(1)
    expect(subs[0]).toMatchObject({ label: 'Pro', source: 'pioneer', state: 'grace', coveredShopIds: ['s1'] })
    expect(subscriptionSourceLabel('pioneer')).toBe('Pioneer')
    expect(subscriptionSourceLabel(null)).toBe('Plan')
    expect(subscriptionStateLabel('grace')).toBe('Ending soon')
    expect(subscriptionStateLabel('scheduled')).toBe('Starts later')
    expect(subscriptionDatesText(subs[0]!)).toBe('1 Jan 2026 to 1 Dec 2026 · Access until 20 Dec 2026')
    expect(subscriptionDatesText({ startsAt: '2026-01-01T00:00:00Z', endsAt: null, graceUntil: null, state: 'active' }))
      .toBe('From 1 Jan 2026, no end date set')
  })

  test('cafe plan dates never say forever', () => {
    expect(cafePlanDatesText(plan())).toBeNull()
    expect(cafePlanDatesText(plan({ tier: 'pro', endsAt: '2027-12-15T00:00:00Z' }))).toBe('Until 15 Dec 2027')
    expect(cafePlanDatesText(plan({ tier: 'pro', state: 'grace', graceUntil: '2027-01-10T00:00:00Z' }))).toBe('Access until 10 Jan 2027')
    expect(cafePlanDatesText(plan({ tier: 'pro' }))).toBe('No end date set')
    expect(cafePlanStateLabel(plan())).toBe('Free')
    expect(cafePlanStateLabel(plan({ tier: 'pro', inGrace: true }))).toBe('Ending soon')
  })

  test('upgrade form helpers', () => {
    expect(upgradeTierOptions(tiers)).toEqual([{ code: 'pro', label: 'Pro' }, { code: 'chain', label: 'Chain' }])
    expect(upgradeTierOptions(null).map((t) => t.label)).toEqual(['Pro', 'Chain'])
    expect(upgradeMessageError('x'.repeat(500))).toBeNull()
    expect(upgradeMessageError(`  ${'x'.repeat(500)}  `)).toBeNull()
    expect(upgradeMessageError('x'.repeat(501))).toMatch(/500/)
  })

  test('friendly request errors', () => {
    expect(upgradeRequestErrorCopy('Could not find the function public.request_plan_upgrade(p_message, p_shop_id, p_tier) in the schema cache'))
      .toMatch(/not open yet/)
    expect(upgradeRequestErrorCopy('duplicate key value violates unique constraint "plan_requests_one_open_uidx"'))
      .toMatch(/already have an upgrade request open/)
    expect(upgradeRequestErrorCopy('You already have an open upgrade request.')).toMatch(/already have an upgrade request open/)
    expect(upgradeRequestErrorCopy('Choose Pro or Chain.')).toBe('Choose Pro or Chain.')
    expect(upgradeRequestErrorCopy('')).toMatch(/Try again/)
  })

  test('open request text', () => {
    expect(openRequestText(null)).toBeNull()
    expect(openRequestText({ requestedTier: 'chain', status: 'open', shopId: null })).toBe('Chain request. The KapeDoko team will reach out.')
    expect(openRequestText({ requestedTier: 'pro', status: 'contacted', shopId: 's1' }, () => 'Kape A', '2026-12-14T00:00:00Z'))
      .toBe('Pro request for Kape A, sent 14 Dec 2026. The team has reached out.')
    expect(openRequestCreatedAt({ open_request: { created_at: '2026-12-14T00:00:00Z' } })).toBe('2026-12-14T00:00:00Z')
    expect(openRequestCreatedAt({ open_request: null })).toBeNull()
  })
})

describe('stamp cards and seats', () => {
  const cafes = [{ id: 's1', name: 'Kape A' }, { id: 's2', name: 'Kape B' }]
  const plans: Record<string, CafePlan> = {
    s1: plan(),
    s2: plan({ shopId: 's2', name: 'Kape B', tier: 'pro', label: 'Pro', limits: { stamp_cards: 5, cashier_seats: 3 }, usage: { stamp_cards: 2, cashier_seats: 3 } }),
  }
  const planFor = (id: string) => plans[id] ?? null

  test('card banner lines', () => {
    const one = cafeLimitViews([cafes[0]!], planFor, 'stamp_cards')
    expect(stampCardBannerLines(one)).toEqual(['1 of 1 active card on Starter'])
    const both = cafeLimitViews(cafes, planFor, 'stamp_cards')
    expect(stampCardBannerLines(both)).toEqual(['Kape A: 1 of 1 active card on Starter', 'Kape B: 2 of 5 active cards on Pro'])
    const unlimited = cafeLimitViews([cafes[0]!], () => plan({ label: 'Chain', limits: { stamp_cards: null } }), 'stamp_cards')
    expect(stampCardBannerLines(unlimited)).toEqual(['1 active card, unlimited on Chain'])
  })

  test('room for another card', () => {
    expect(hasRoomSomewhere(cafeLimitViews([cafes[0]!], planFor, 'stamp_cards'))).toBe(false)
    expect(hasRoomSomewhere(cafeLimitViews(cafes, planFor, 'stamp_cards'))).toBe(true)
    expect(hasRoomSomewhere([])).toBe(true)
    // Unknown plan data never blocks.
    expect(hasRoomSomewhere(cafeLimitViews(cafes, () => null, 'stamp_cards'))).toBe(true)
    expect(stampCardsFullCopy(cafeLimitViews([cafes[0]!], planFor, 'stamp_cards'))).toMatch(/Starter plan allows/)
  })

  test('seats', () => {
    const views = cafeLimitViews(cafes, planFor, 'cashier_seats')
    expect(cafesWithFreeSeat(views)).toEqual([])
    expect(seatBlockReason(views[0]!)).toBe('No cashier seats on Starter')
    expect(seatBlockReason(views[1]!)).toBe('All seats used')
    expect(seatMeter(views[1]!, 'Kape B').text).toBe('3 of 3 used')
    expect(seatMeter(views[1]!, 'Kape B').flag).toBe('At limit')
    expect(seatMeter(views[0]!, 'Kape A').text).toBe('Not included')
    const chain = cafeLimitViews([cafes[0]!], () => plan({ label: 'Chain', limits: { cashier_seats: null }, usage: { cashier_seats: 4 } }), 'cashier_seats')
    expect(cafesWithFreeSeat(chain)).toEqual(['s1'])
    expect(seatMeter(chain[0]!, 'x').text).toBe('4 · Unlimited')
  })

  test('multi-cafe card gate', () => {
    expect(cardCafeGate({ cafeIds: ['a', 'b'], shareableIds: [], cardShopIds: [] }))
      .toEqual({ multiAllowed: false, allAllowed: false, blockedIds: [] })
    expect(cardCafeGate({ cafeIds: ['a', 'b', 'c'], shareableIds: ['a', 'b'], cardShopIds: [] }))
      .toEqual({ multiAllowed: true, allAllowed: false, blockedIds: ['c'] })
    expect(cardCafeGate({ cafeIds: ['a', 'b'], shareableIds: ['a', 'b'], cardShopIds: [] }))
      .toEqual({ multiAllowed: true, allAllowed: true, blockedIds: [] })
    // An existing shared card stays editable after a downgrade.
    expect(cardCafeGate({ cafeIds: ['a', 'b'], shareableIds: [], cardShopIds: ['a', 'b'] }).multiAllowed).toBe(true)
    expect(cardCafeGate({ cafeIds: ['a'], shareableIds: ['a'], cardShopIds: [] }).multiAllowed).toBe(false)
  })
})

describe('desk and counter', () => {
  test('headline and call to action', () => {
    expect(deskPlanHeadline([plan()])).toBe('Starter')
    expect(deskPlanHeadline([plan(), plan({ label: 'Pro' })])).toBe('Mixed plans')
    expect(deskPlanHeadline([])).toBe('Starter')
    expect(deskPlanCta([plan()])).toBe('See plans and upgrade')
    expect(deskPlanCta([plan({ tier: 'pro' })])).toBe('See your plan')
    expect(deskPlanCta([plan()], true)).toBe('See your plan')
  })

  test('redemption note only near or at the limit, never blocking', () => {
    expect(redemptionNote(undefined)).toBeNull()
    expect(redemptionNote({ used: 5, limit: null, near_pct: 80, state: 'ok' })).toBeNull()
    expect(redemptionNote({ used: 5, limit: 100, near_pct: 80, state: 'ok' })).toBeNull()
    const near = redemptionNote({ used: 80, limit: 100, near_pct: 80, state: 'near' })!
    expect(near.title).toMatch(/close to/)
    expect(near.body).toMatch(/80 of 100/)
    expect(near.body).toMatch(/still redeem/)
    expect(redemptionNote({ used: 100, limit: 100, near_pct: 80, state: 'reached' })!.title).toMatch(/reached/)
    expect(redemptionNote({ used: 120, limit: 100, state: 'reached' })!.title).toMatch(/reached/)
  })
})
