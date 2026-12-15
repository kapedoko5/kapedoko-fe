import { describe, expect, test } from 'bun:test'
import {
  cafeMatchesPlanFilter,
  cafePlanCellText,
  deriveShopPlans,
  extendTarget,
  formatAdminPrice,
  formatLimit,
  missingPlanAdminSqlCopy,
  orderedFeatureKeys,
  parseAdminTiers,
  parseClaimContext,
  parseDecimal,
  parseOwnerPage,
  parsePioneerOverview,
  parseProgramSettings,
  parseWhole,
  pioneerReasonLabel,
  pioneerShopIssues,
  pioneerSlotsLeftText,
  pioneerSlotsText,
  planRequestNextStatuses,
  planSourceLabel,
  planStateLabel,
  planStateTone,
  reasonIssue,
  settingsDraftFrom,
  settingsPatches,
  subscriptionArgs,
  subscriptionWindowState,
  tierDraftFrom,
  tierUpdateArgs,
  usageMeters,
  validateExtendDraft,
  validateSettingsDraft,
  validateSubscriptionDraft,
  validateTierDraft,
  type SubscriptionDraft,
} from './admin-plans'

const proRaw = {
  code: 'pro',
  label: 'Pro',
  monthly_price: null,
  currency: 'PHP',
  features: { analytics_full: true, pro_pin: true, card_branding: true, theme: true },
  limits: { stamp_cards: 5, cashier_seats: 3, gallery_photos: 8, monthly_redemptions: null },
  sort_order: 20,
  subscriptions_in_force: 4,
}

const settingsRows = [
  { key: 'pioneer', value: { enabled: true, tier: 'pro', slots_total: 50, free_days: 365, exclude_big_chains: true, one_per_owner: true } },
  { key: 'limits', value: { redemptions_mode: 'soft', near_pct: 80, grace_days: 7 } },
  { key: 'chain', value: { min_cafes: 3 } },
  { key: 'stamp_cards', value: { general_availability: true } },
]

describe('tier parsing and labels', () => {
  test('parses and sorts tiers; null price stays null', () => {
    const tiers = parseAdminTiers([proRaw, { ...proRaw, code: 'starter', label: 'Starter', sort_order: 10 }, { nope: 1 }])
    expect(tiers.map((t) => t.code)).toEqual(['starter', 'pro'])
    expect(tiers[1]!.monthlyPrice).toBeNull()
    expect(tiers[1]!.limits.monthly_redemptions).toBeNull()
    expect(tiers[1]!.subscriptionsInForce).toBe(4)
  })

  test('formats price and limits', () => {
    expect(formatAdminPrice(null)).toBe('Coming soon')
    expect(formatAdminPrice(499)).toBe('₱499/month')
    expect(formatAdminPrice(1299.5)).toBe('₱1,299.50/month')
    expect(formatLimit(null)).toBe('Unlimited')
    expect(formatLimit(0)).toBe('0')
  })

  test('known features come first in a stable order', () => {
    expect(orderedFeatureKeys({ zeta: true, theme: false, analytics_full: true })).toEqual(['analytics_full', 'theme', 'zeta'])
  })
})

describe('tier form', () => {
  const tier = parseAdminTiers([proRaw])[0]!

  test('draft mirrors the tier; null limit is unlimited', () => {
    const draft = tierDraftFrom(tier)
    expect(draft.price).toBe('')
    expect(draft.limits.monthly_redemptions).toEqual({ unlimited: true, value: '' })
    expect(draft.limits.stamp_cards).toEqual({ unlimited: false, value: '5' })
    expect(tierUpdateArgs(tier, draft)).toBeNull()
  })

  test('validation matches the server rules', () => {
    const draft = tierDraftFrom(tier)
    expect(validateTierDraft(draft)).toEqual({})
    expect(validateTierDraft({ ...draft, label: ' P ' }).label).toBeTruthy()
    expect(validateTierDraft({ ...draft, price: '12.345' }).price).toBeTruthy()
    expect(validateTierDraft({ ...draft, price: '1000001' }).price).toBeTruthy()
    expect(validateTierDraft({ ...draft, price: '499.50' }).price).toBeUndefined()
    const badLimit = { ...draft, limits: { ...draft.limits, stamp_cards: { unlimited: false, value: '2.5' } } }
    expect(validateTierDraft(badLimit)['limit:stamp_cards']).toBeTruthy()
  })

  test('sends only what changed', () => {
    const draft = tierDraftFrom(tier)
    draft.price = '499'
    draft.features.theme = false
    draft.limits.stamp_cards = { unlimited: true, value: '' }
    draft.limits.monthly_redemptions = { unlimited: false, value: '200' }
    expect(tierUpdateArgs(tier, draft)).toEqual({
      p_code: 'pro',
      p_label: null,
      p_monthly_price: 499,
      p_currency: null,
      p_features: { theme: false },
      p_limits: { stamp_cards: null, monthly_redemptions: 200 },
      p_clear_price: false,
    })
  })

  test('emptying a set price clears it to coming soon', () => {
    const priced = { ...tier, monthlyPrice: 499 }
    const draft = tierDraftFrom(priced)
    expect(draft.price).toBe('499')
    draft.price = ''
    expect(tierUpdateArgs(priced, draft)?.p_clear_price).toBe(true)
    expect(tierUpdateArgs(priced, draft)?.p_monthly_price).toBeNull()
  })
})

describe('program settings form', () => {
  const saved = parseProgramSettings(settingsRows)

  test('parses with defaults', () => {
    expect(saved.pioneer.slotsTotal).toBe(50)
    expect(saved.pioneer.discountPct).toBeNull()
    expect(saved.limits.graceDays).toBe(7)
    expect(parseProgramSettings([]).pioneer.excludeBigChains).toBe(true)
  })

  test('validates ranges, grace min 7 and slots held', () => {
    const draft = settingsDraftFrom(saved)
    expect(validateSettingsDraft(draft, { slotsUsed: 10, paidTiers: ['pro', 'chain'] })).toEqual({})
    expect(validateSettingsDraft({ ...draft, graceDays: '5' }).graceDays).toBe('Grace must be at least 7 days.')
    expect(validateSettingsDraft({ ...draft, graceDays: 'x' }).graceDays).toBeTruthy()
    expect(validateSettingsDraft({ ...draft, slotsTotal: '9' }, { slotsUsed: 10 }).slotsTotal).toMatch(/10 slots/)
    expect(validateSettingsDraft({ ...draft, freeDays: '0' }).freeDays).toBeTruthy()
    expect(validateSettingsDraft({ ...draft, nearPct: '101' }).nearPct).toBeTruthy()
    expect(validateSettingsDraft({ ...draft, chainMinCafes: '1' }).chainMinCafes).toBeTruthy()
    expect(validateSettingsDraft({ ...draft, discountPct: '120' }).discountPct).toBeTruthy()
    expect(validateSettingsDraft({ ...draft, pioneerTier: 'starter' }).pioneerTier).toBeTruthy()
  })

  test('patches group changed fields per section', () => {
    const draft = settingsDraftFrom(saved)
    expect(settingsPatches(saved, draft)).toEqual([])
    draft.slotsTotal = '60'
    draft.discountPct = '10'
    draft.graceDays = '14'
    draft.stampCardsGa = false
    expect(settingsPatches(saved, draft)).toEqual([
      { key: 'pioneer', value: { slots_total: 60, discount_pct: 10 } },
      { key: 'limits', value: { grace_days: 14 } },
      { key: 'stamp_cards', value: { general_availability: false } },
    ])
    const withDiscount = parseProgramSettings([{ key: 'pioneer', value: { ...settingsRows[0]!.value, discount_pct: 10 } }])
    const cleared = settingsDraftFrom(withDiscount)
    cleared.discountPct = ''
    expect(settingsPatches(withDiscount, cleared)[0]).toEqual({ key: 'pioneer', value: { discount_pct: null } })
  })

  test('number parsing', () => {
    expect(parseWhole('12')).toBe(12)
    expect(parseWhole(' 7 ')).toBe(7)
    expect(parseWhole('7.0')).toBeNull()
    expect(parseWhole('-1')).toBeNull()
    expect(parseDecimal('12.34')).toBe(12.34)
    expect(parseDecimal('12.345')).toBeNull()
  })
})

describe('owners', () => {
  const row = {
    owner_id: 'u1',
    email: 'ana@example.com',
    display_name: 'Ana',
    role: 'cafe-owner',
    cafe_count: 1,
    best_tier: 'pro',
    has_open_request: true,
    cafes: [{
      shop_id: 's1', name: 'Tasa', shop_status: 'approved', is_chain: false,
      plan: { tier: 'pro', label: 'Pro', state: 'grace', in_grace: true, source: 'paid' },
      limits: { stamp_cards: 5, cashier_seats: 3, gallery_photos: 8, monthly_redemptions: null },
      usage: { stamp_cards: 4, cashier_seats: 3, gallery_photos: 9, monthly_redemptions: 40 },
      pioneer: null,
    }],
    subscriptions: [{ id: 'sub1', owner_id: 'u1', tier: 'pro', source: 'paid', status: 'active', state: 'grace', shops: [{ shop_id: 's1', name: 'Tasa', covered: true }] }],
    open_requests: [{ id: 'r1', owner_id: 'u1', requested_tier: 'chain', status: 'open' }],
    pioneer: [],
    total_count: 31,
  }

  test('parses a page with total', () => {
    const page = parseOwnerPage([row])
    expect(page.total).toBe(31)
    expect(page.owners[0]!.cafes[0]!.plan.inGrace).toBe(true)
    expect(page.owners[0]!.subscriptions[0]!.shops[0]!.covered).toBe(true)
    expect(page.owners[0]!.openRequests[0]!.requestedTierLabel).toBe('Chain')
    expect(parseOwnerPage([]).total).toBe(0)
  })

  test('usage meters compare usage with limits', () => {
    const cafe = parseOwnerPage([row]).owners[0]!.cafes[0]!
    const meters = usageMeters(cafe.limits, cafe.usage, 80)
    expect(meters.map((m) => m.status)).toEqual(['near', 'at', 'over', 'unlimited'])
    expect(meters[0]!.text).toBe('4 of 5')
    expect(meters[3]!.text).toBe('40 used · unlimited')
    expect(usageMeters({ cashier_seats: 0 }, {})[1]!.text).toBe('None included')
  })

  test('state, source and request labels', () => {
    expect(planStateLabel('grace')).toBe('In grace')
    expect(planStateTone('grace')).toBe('pending')
    expect(planStateTone('expired')).toBe('ended')
    expect(planSourceLabel('comp')).toBe('Complimentary')
    expect(planRequestNextStatuses('open')).toEqual(['open', 'contacted', 'approved', 'declined'])
    expect(planRequestNextStatuses('contacted')).not.toContain('open')
    expect(planRequestNextStatuses('approved')).toEqual([])
  })
})

describe('subscription form', () => {
  const now = new Date('2026-12-15T00:00:00Z')
  const base: SubscriptionDraft = {
    tier: 'pro', source: 'comp', shopIds: ['s1'], startsAt: '', endsAt: '2027-12-15T00:00', graceUntil: '',
    lockedPrice: '', discountPct: '', billingRef: '', notes: '',
  }

  test('accepts a good draft and builds args', () => {
    expect(validateSubscriptionDraft(base, now)).toEqual({})
    const args = subscriptionArgs('u1', { ...base, shopIds: ['s1', 's1'], billingRef: '  INV  42 ' })
    expect(args.p_shop_ids).toEqual(['s1'])
    expect(args.p_billing_ref).toBe('INV 42')
    expect(args.p_starts_at).toBeNull()
    expect(args.p_subscription_id).toBeNull()
  })

  test('mirrors the server refusals', () => {
    expect(validateSubscriptionDraft({ ...base, tier: 'starter' }, now).tier).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, shopIds: [] }, now).shopIds).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, endsAt: '2026-01-01T00:00' }, now).endsAt).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, startsAt: '2028-01-01T00:00' }, now).endsAt).toMatch(/after the start/)
    expect(validateSubscriptionDraft({ ...base, graceUntil: '2027-12-01T00:00' }, now).graceUntil).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, endsAt: '', graceUntil: '2027-12-01T00:00' }, now).graceUntil).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, discountPct: '101' }, now).discountPct).toBeTruthy()
    expect(validateSubscriptionDraft({ ...base, lockedPrice: '9.999' }, now).lockedPrice).toBeTruthy()
  })

  test('extend and reasons', () => {
    const now2 = new Date('2026-12-15T00:00:00Z')
    expect(validateExtendDraft({ mode: 'days', days: '30', date: '', note: '' }, { currentEnd: null, now: now2 })).toBeNull()
    expect(validateExtendDraft({ mode: 'days', days: '0', date: '', note: '' }, { currentEnd: null, now: now2 })).toBeTruthy()
    expect(validateExtendDraft({ mode: 'date', days: '', date: '2027-02-01T00:00', note: '' }, { currentEnd: '2027-03-01T00:00:00Z', mustBeLater: true, now: now2 })).toMatch(/later/)
    expect(extendTarget({ mode: 'days', days: '30', date: '', note: '' })).toEqual({ date: null, days: 30 })
    expect(reasonIssue('no', 280)).toBeTruthy()
    expect(reasonIssue('Closed the cafe', 280)).toBeNull()
  })
})

describe('pioneer', () => {
  test('slot copy uses the server total', () => {
    expect(pioneerSlotsText(12, 60)).toBe('12 of 60 used')
    expect(pioneerSlotsLeftText(0)).toBe('No slots left')
    expect(pioneerSlotsLeftText(1)).toBe('1 slot left')
  })

  test('parses the overview', () => {
    const o = parsePioneerOverview({
      settings: { enabled: true, slots_total: 60 },
      slots_total: 60,
      slots_used: 2,
      slots_remaining: 58,
      enrollments: [{ id: 'e1', shop_id: 's1', shop_name: 'Tasa', status: 'active', holds_slot: true, slot_number: 1, owner_id: 'u1' }],
    })
    expect(o.slotsTotal).toBe(60)
    expect(o.enrollments[0]!.slotNumber).toBe(1)
  })

  test('enroll picker issues mirror the server checks', () => {
    const settings = { enabled: true, excludeBigChains: true, onePerOwner: true }
    const enrollments = [{ shopId: 's9', ownerId: 'u1', holdsSlot: true }]
    expect(pioneerShopIssues({ shop: { id: 's1', status: 'approved' }, verifiedOwnerId: 'u2', enrollments, settings, slotsRemaining: 3 })).toEqual([])
    expect(pioneerShopIssues({ shop: { id: 's1', status: 'approved', is_chain: true }, verifiedOwnerId: 'u1', enrollments, settings, slotsRemaining: 0 }))
      .toEqual(['no_slots', 'big_chain', 'owner_has_slot'])
    expect(pioneerShopIssues({ shop: { id: 's9', status: 'hidden' }, verifiedOwnerId: null, enrollments, settings: { ...settings, enabled: false }, slotsRemaining: 1 }))
      .toEqual(['program_disabled', 'shop_not_approved', 'no_verified_owner', 'already_enrolled'])
    expect(pioneerReasonLabel('big_chain')).toMatch(/Big chain \(national\)/)
    expect(pioneerReasonLabel('mystery_code')).toBe('mystery code')
  })

  test('claim context', () => {
    const ctx = parseClaimContext({
      claim_id: 'c1', claim_status: 'pending', shop_id: 's1', shop_name: 'Tasa', is_chain: false, claimant_id: 'u1',
      other_cafes: [{ claim_id: 'c2', claim_status: 'verified', shop_id: 's2', name: 'Tala', plan_tier: 'starter' }],
      pioneer: { enabled: true, slots_total: 50, slots_used: 50, slots_remaining: 0 },
      pioneer_eligible: false,
      pioneer_ineligible_reasons: ['no_slots'],
    })
    expect(ctx?.eligible).toBe(false)
    expect(ctx?.reasons).toEqual(['no_slots'])
    expect(ctx?.otherCafes[0]!.name).toBe('Tala')
    expect(parseClaimContext(null)).toBeNull()
  })
})

describe('plan per cafe (mirror of plan_effective)', () => {
  const now = new Date('2026-12-15T00:00:00Z')
  const tierOrder = { starter: 10, pro: 20, chain: 30 }
  const sub = (over: Partial<Parameters<typeof subscriptionWindowState>[0]> & { id: string; owner_id: string; tier: string }) => ({
    source: 'paid', status: 'active', starts_at: '2026-01-01T00:00:00Z', ends_at: null, grace_until: null, ...over,
  })

  test('window state', () => {
    expect(subscriptionWindowState(sub({ id: 'a', owner_id: 'u', tier: 'pro' }), 7, now)).toBe('active')
    expect(subscriptionWindowState(sub({ id: 'a', owner_id: 'u', tier: 'pro', ends_at: '2026-12-10T00:00:00Z' }), 7, now)).toBe('grace')
    expect(subscriptionWindowState(sub({ id: 'a', owner_id: 'u', tier: 'pro', ends_at: '2026-12-01T00:00:00Z' }), 7, now)).toBe('expired')
    expect(subscriptionWindowState(sub({ id: 'a', owner_id: 'u', tier: 'pro', starts_at: '2027-01-01T00:00:00Z' }), 7, now)).toBe('scheduled')
    expect(subscriptionWindowState(sub({ id: 'a', owner_id: 'u', tier: 'pro', status: 'cancelled' }), 7, now)).toBe('cancelled')
  })

  test('needs the verified owner, prefers active then higher tier', () => {
    const plans = deriveShopPlans({
      subscriptions: [
        sub({ id: 'grace-chain', owner_id: 'u1', tier: 'chain', ends_at: '2026-12-12T00:00:00Z' }),
        sub({ id: 'active-pro', owner_id: 'u1', tier: 'pro' }),
        sub({ id: 'old-owner', owner_id: 'u0', tier: 'chain' }),
      ],
      links: [
        { subscription_id: 'grace-chain', shop_id: 's1' },
        { subscription_id: 'active-pro', shop_id: 's1' },
        { subscription_id: 'old-owner', shop_id: 's2' },
      ],
      verifiedClaims: [{ shop_id: 's1', claimant_id: 'u1' }, { shop_id: 's2', claimant_id: 'u5' }],
      tierOrder,
      graceDays: 7,
      pioneers: [{ shop_id: 's1', status: 'active' }],
      now,
    })
    expect(plans.get('s1')).toEqual({ tier: 'pro', state: 'active', source: 'paid', endsAt: null, pioneerStatus: 'active' })
    expect(plans.has('s2')).toBe(false)
    expect(cafePlanCellText(plans.get('s1'))).toBe('Pro · Pioneer')
    expect(cafePlanCellText(undefined)).toBe('Starter')
    expect(cafeMatchesPlanFilter(plans.get('s1'), 'pioneer')).toBe(true)
    expect(cafeMatchesPlanFilter(undefined, 'starter')).toBe(true)
    expect(cafeMatchesPlanFilter(plans.get('s1'), 'chain')).toBe(false)
  })
})

describe('missing SQL copy', () => {
  test('points at the plan migrations only for our functions', () => {
    expect(missingPlanAdminSqlCopy('Could not find the function public.admin_pioneer_overview without parameters in the schema cache')).toMatch(/20261219_plan_admin_rpcs/)
    expect(missingPlanAdminSqlCopy('Admin only')).toBeNull()
  })
})
