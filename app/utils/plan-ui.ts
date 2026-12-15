// Owner-facing plan copy and view helpers (pure; no Nuxt / Supabase imports).
// Built on ./plans. Wording rules: the plan pin is the "Pro pin", never
// "Partner"; never promise anything "forever"; no prices in native shells.
import {
  formatPlanDate,
  formatPlanPrice,
  limitState,
  planLabel,
  PRO_PIN_LABEL,
  type CafePlan,
  type LimitKey,
  type LimitState,
  type LimitStatus,
  type PlanTier,
} from './plans'

export const OWNER_PLAN_PATH = '/owner/plan'
export const PLAN_REQUEST_MESSAGE_MAX = 500
export const UPGRADE_TIERS = ['pro', 'chain'] as const
export type UpgradeTier = (typeof UPGRADE_TIERS)[number]

const isObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

// --- Limits / meters ---

export const PLAN_LIMIT_ROWS: { key: LimitKey; label: string }[] = [
  { key: 'stamp_cards', label: 'Active stamp cards' },
  { key: 'cashier_seats', label: 'Cashier seats' },
  { key: 'gallery_photos', label: 'Gallery photos' },
  { key: 'monthly_redemptions', label: 'Rewards redeemed this month' },
]

export type PlanMeter = {
  key: LimitKey
  label: string
  state: LimitState
  /** "2 of 5", "4 · Unlimited", "Not included". */
  text: string
  /** Bar fill 0–100; 0 for unlimited. */
  pct: number
  /** "Almost full" / "At limit" / "Over limit" / null. */
  flag: string | null
}

export function limitFlag(status: LimitStatus): string | null {
  if (status === 'near') return 'Almost full'
  if (status === 'at') return 'At limit'
  if (status === 'over') return 'Over limit'
  return null
}

export function meterText(state: LimitState): string {
  if (state.limit === null) return `${state.used} · Unlimited`
  if (state.limit === 0 && state.used === 0) return 'Not included'
  return `${state.used} of ${state.limit}`
}

export function meterPct(state: LimitState): number {
  if (state.limit === null) return 0
  if (state.limit === 0) return state.used > 0 ? 100 : 0
  return Math.min(100, Math.round((state.used / state.limit) * 100))
}

export function planMeters(plan: Pick<CafePlan, 'limits' | 'usage'>, nearPct?: number): PlanMeter[] {
  return PLAN_LIMIT_ROWS.map(({ key, label }) => {
    const limit = Object.prototype.hasOwnProperty.call(plan.limits, key) ? plan.limits[key] ?? null : null
    const state = limitState(limit, plan.usage[key] ?? 0, nearPct)
    return { key, label, state, text: meterText(state), pct: meterPct(state), flag: limitFlag(state.status) }
  })
}

/** Worst meter status across a cafe, for a compact per-cafe row. */
export function worstLimitStatus(meters: PlanMeter[]): LimitStatus {
  const rank: Record<LimitStatus, number> = { unlimited: 0, ok: 0, near: 1, at: 2, over: 3 }
  return meters.reduce<LimitStatus>(
    (worst, m) => (rank[m.state.status] > rank[worst] ? m.state.status : worst),
    'ok',
  )
}

// --- Which plan unlocks a feature ---

const FEATURE_NAMES: Record<string, string> = {
  analytics: 'Analytics',
  analytics_basic: 'Basic analytics',
  analytics_full: 'Full analytics',
  analytics_cross_branch: 'Cross-branch analytics',
  card_branding: 'Custom card branding',
  multi_branch_card: 'Sharing one card across cafes',
  priority_search: 'Priority in search',
  pro_pin: PRO_PIN_LABEL,
  theme: 'Theme',
  ad_poster: 'Ad Poster',
  featured_photos: 'Extra gallery photos',
  qr_poster: 'QR poster',
}

/** Fallback when the catalog is not loaded (matches the seeded tiers). */
const FEATURE_MIN_TIER: Record<string, string> = {
  analytics_basic: 'starter',
  analytics_cross_branch: 'chain',
  multi_branch_card: 'chain',
}

export function planFeatureName(feature: string): string {
  return FEATURE_NAMES[feature] ?? feature.replace(/_/g, ' ')
}

/** Lowest tier (by sort order) that turns the feature on. */
export function unlockingTier(feature: string, tiers: PlanTier[] | null | undefined): { code: string; label: string } {
  const sorted = [...(tiers ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
  const hit = sorted.find((t) => t.features[feature] === true)
  if (hit) return { code: hit.code, label: hit.label }
  const code = FEATURE_MIN_TIER[feature] ?? 'pro'
  return { code, label: planLabel(code) }
}

/** Lowest tier whose limit for `key` is above zero (null = unlimited counts). */
export function unlockingTierForLimit(key: LimitKey, tiers: PlanTier[] | null | undefined): { code: string; label: string } {
  const sorted = [...(tiers ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
  const hit = sorted.find((t) => Object.prototype.hasOwnProperty.call(t.limits, key) && (t.limits[key] === null || (t.limits[key] ?? 0) > 0))
  return hit ? { code: hit.code, label: hit.label } : { code: 'pro', label: 'Pro' }
}

export function lockedFeatureCopy(featureLabel: string, tierLabel: string, cafeNames: string[] = []): string {
  const base = `${featureLabel} comes with the ${tierLabel} plan.`
  if (!cafeNames.length) return base
  const list = cafeNames.length <= 2 ? cafeNames.join(' and ') : `${cafeNames.slice(0, 2).join(', ')} and ${cafeNames.length - 2} more`
  return `${base} ${list} ${cafeNames.length === 1 ? 'is' : 'are'} not on it yet.`
}

// --- Tier comparison (plain words) ---

function countLine(limit: number | null | undefined, one: string, many: string, none: string): string {
  if (limit === null || limit === undefined) return `Unlimited ${many}`
  if (limit === 0) return none
  return `${limit} ${limit === 1 ? one : many}`
}

export function tierFeatureLines(tier: Pick<PlanTier, 'features' | 'limits'>): string[] {
  const f = tier.features
  const l = tier.limits
  const lines: string[] = []
  lines.push(countLine(l.stamp_cards, 'active stamp card', 'active stamp cards', 'No stamp cards'))
  lines.push(countLine(l.cashier_seats, 'cashier seat', 'cashier seats', 'No cashier staff (you work the counter)'))
  if (typeof l.gallery_photos === 'number') lines.push(`${l.gallery_photos} gallery photos`)
  else if (l.gallery_photos === null) lines.push('Unlimited gallery photos')
  if (typeof l.monthly_redemptions === 'number') lines.push(`${l.monthly_redemptions} rewards redeemed a month`)
  if (f.analytics_full) lines.push(f.analytics_cross_branch ? 'Full analytics, per cafe and across cafes' : 'Full analytics')
  else if (f.analytics_basic) lines.push('Basic analytics (30-day totals)')
  if (f.pro_pin) lines.push(`${PRO_PIN_LABEL} on the map`)
  if (f.priority_search) lines.push('Priority in search')
  if (f.card_branding) lines.push('Custom card branding (image and colors)')
  if (f.multi_branch_card) lines.push('One stamp card shared across your cafes')
  if (f.theme) lines.push('Theme for your cafe page')
  if (f.ad_poster) lines.push('Ad Poster on your cafe page')
  if (f.qr_poster) lines.push('QR poster generator')
  return lines
}

export function tierPriceText(tier: Pick<PlanTier, 'code' | 'monthlyPrice' | 'currency'>, isNativeApp: boolean): string | null {
  if (isNativeApp) return null
  if (tier.code === 'starter' && (tier.monthlyPrice === null || tier.monthlyPrice === 0)) return 'Free'
  return formatPlanPrice(tier.monthlyPrice, tier.currency, { isNativeApp })
}

// --- Subscriptions (my_owner_plan().subscriptions) ---

export type OwnerSubscription = {
  id: string
  tier: string
  label: string
  source: string | null
  status: string
  state: string
  startsAt: string | null
  endsAt: string | null
  graceUntil: string | null
  coveredShopIds: string[]
}

export function parseOwnerSubscriptions(raw: unknown): OwnerSubscription[] {
  if (!isObj(raw) || !Array.isArray(raw.subscriptions)) return []
  return raw.subscriptions.filter(isObj).map((s) => {
    const tier = String(s.tier ?? '')
    const ids = Array.isArray(s.covered_shop_ids) ? s.covered_shop_ids : Array.isArray(s.shop_ids) ? s.shop_ids : []
    return {
      id: String(s.id ?? ''),
      tier,
      label: planLabel(tier),
      source: str(s.source),
      status: String(s.status ?? ''),
      state: String(s.state ?? s.status ?? ''),
      startsAt: str(s.starts_at),
      endsAt: str(s.ends_at),
      graceUntil: str(s.grace_until),
      coveredShopIds: ids.map(String),
    }
  }).filter((s) => s.id)
}

/** created_at of the open request; parseOwnerPlan drops it. */
export function openRequestCreatedAt(raw: unknown): string | null {
  if (!isObj(raw) || !isObj(raw.open_request)) return null
  return str(raw.open_request.created_at)
}

export function subscriptionSourceLabel(source: string | null): string {
  if (source === 'pioneer') return 'Pioneer'
  if (source === 'paid') return 'Paid'
  if (source === 'comp') return 'Complimentary'
  if (source === 'trial') return 'Trial'
  return 'Plan'
}

export function subscriptionStateLabel(state: string): string {
  if (state === 'active') return 'Active'
  if (state === 'grace') return 'Ending soon'
  if (state === 'scheduled') return 'Starts later'
  if (state === 'expired') return 'Ended'
  if (state === 'cancelled') return 'Cancelled'
  return state ? state[0]!.toUpperCase() + state.slice(1) : 'Unknown'
}

/** admin-status modifier for a subscription state. */
export function subscriptionStateTone(state: string): string {
  if (state === 'active') return 'active'
  if (state === 'grace' || state === 'scheduled') return 'pending'
  return 'ended'
}

export function subscriptionDatesText(sub: Pick<OwnerSubscription, 'startsAt' | 'endsAt' | 'graceUntil' | 'state'>): string {
  const from = sub.startsAt ? formatPlanDate(sub.startsAt) : ''
  const to = sub.endsAt ? formatPlanDate(sub.endsAt) : ''
  let text = from && to ? `${from} to ${to}` : from ? `From ${from}, no end date set` : to ? `Until ${to}` : 'No dates set'
  if (sub.state === 'grace' && sub.graceUntil) text += ` · Access until ${formatPlanDate(sub.graceUntil)}`
  return text
}

/** One line for a cafe's plan dates. Never says "forever". */
export function cafePlanDatesText(plan: Pick<CafePlan, 'tier' | 'endsAt' | 'graceUntil' | 'state'>): string | null {
  if (plan.tier === 'starter') return null
  if (plan.state === 'grace' && plan.graceUntil) return `Access until ${formatPlanDate(plan.graceUntil)}`
  if (plan.endsAt) return `Until ${formatPlanDate(plan.endsAt)}`
  return 'No end date set'
}

// --- Upgrade request ---

export function upgradeTierOptions(tiers: PlanTier[] | null | undefined): { code: string; label: string }[] {
  const byCode = new Map((tiers ?? []).map((t) => [t.code, t.label]))
  return UPGRADE_TIERS.map((code) => ({ code, label: byCode.get(code) ?? planLabel(code) }))
}

export function upgradeMessageError(message: string): string | null {
  return message.trim().length > PLAN_REQUEST_MESSAGE_MAX
    ? `Keep the message to ${PLAN_REQUEST_MESSAGE_MAX} characters.`
    : null
}

/** Friendly copy for request_plan_upgrade errors; server text passes through otherwise. */
export function upgradeRequestErrorCopy(message: string | null | undefined): string {
  const m = (message ?? '').trim()
  const lower = m.toLowerCase()
  if (!m) return 'Could not send your upgrade request. Try again.'
  if (lower.includes('request_plan_upgrade') && (lower.includes('could not find') || lower.includes('does not exist') || lower.includes('schema cache'))) {
    return 'Upgrade requests are not open yet. Try again later, or message the KapeDoko team.'
  }
  if (lower.includes('plan_requests_one_open') || lower.includes('duplicate key') || lower.includes('already have an open')) {
    return 'You already have an upgrade request open. The KapeDoko team will reach out.'
  }
  if (lower.includes('plan_requests_text_len')) return `Keep the message to ${PLAN_REQUEST_MESSAGE_MAX} characters.`
  return m
}

export function openRequestText(
  req: { requestedTier: string; status: string; shopId: string | null } | null | undefined,
  shopName?: (id: string) => string,
  createdAt?: string | null,
): string | null {
  if (!req) return null
  const tier = planLabel(req.requestedTier)
  const cafe = req.shopId && shopName ? ` for ${shopName(req.shopId)}` : ''
  const when = createdAt ? `, sent ${formatPlanDate(createdAt)}` : ''
  const stage = req.status === 'contacted' ? 'The team has reached out.' : 'The KapeDoko team will reach out.'
  return `${tier} request${cafe}${when}. ${stage}`
}

// --- Stamp cards ---

export type CafeLimitView = { shopId: string; name: string; label: string; state: LimitState }

export function cafeLimitViews(
  cafes: { id: string; name: string }[],
  planFor: (id: string) => CafePlan | null,
  key: LimitKey,
  nearPct?: number,
): CafeLimitView[] {
  return cafes.map((c) => {
    const plan = planFor(c.id)
    const limit = plan && Object.prototype.hasOwnProperty.call(plan.limits, key) ? plan.limits[key] ?? null : null
    return { shopId: c.id, name: c.name, label: plan?.label ?? 'Starter', state: limitState(plan ? limit : null, plan?.usage[key] ?? 0, nearPct) }
  })
}

/** "1 of 1 active cards on Starter" (one cafe) or per-cafe lines. */
export function stampCardBannerLines(views: CafeLimitView[]): string[] {
  const line = (v: CafeLimitView, withName: boolean) => {
    const prefix = withName ? `${v.name}: ` : ''
    if (v.state.limit === null) return `${prefix}${v.state.used} active ${v.state.used === 1 ? 'card' : 'cards'}, unlimited on ${v.label}`
    return `${prefix}${v.state.used} of ${v.state.limit} active ${v.state.limit === 1 ? 'card' : 'cards'} on ${v.label}`
  }
  if (views.length === 1) return [line(views[0]!, false)]
  return views.map((v) => line(v, true))
}

/** True while at least one cafe still has room (unknown plans count as room). */
export function hasRoomSomewhere(views: CafeLimitView[]): boolean {
  if (!views.length) return true
  return views.some((v) => v.state.limit === null || v.state.used < v.state.limit)
}

export function stampCardsFullCopy(views: CafeLimitView[]): string {
  const label = views[0]?.label ?? 'Starter'
  const sameLabel = views.every((v) => v.label === label)
  return views.length === 1 || sameLabel
    ? `You are using every active card your ${label} plan allows. End a card or upgrade to add another.`
    : 'Every cafe is using all the active cards its plan allows. End a card or upgrade to add another.'
}

/**
 * Multi-cafe stamp cards need `multi_branch_card` (Chain). `shareableIds` are
 * owned cafes with the feature. Cafes already on the card never block an edit.
 */
export function cardCafeGate(input: { cafeIds: string[]; shareableIds: string[]; cardShopIds: string[] }): {
  multiAllowed: boolean
  allAllowed: boolean
  blockedIds: string[]
} {
  const shareable = new Set(input.shareableIds)
  const onCard = new Set(input.cardShopIds)
  const ownedOnCard = input.cafeIds.filter((id) => onCard.has(id)).length
  const usable = input.cafeIds.filter((id) => shareable.has(id) || onCard.has(id))
  const multiAllowed = input.cafeIds.length > 1 && (usable.length >= 2 || ownedOnCard > 1)
  return {
    multiAllowed,
    allAllowed: multiAllowed && input.cafeIds.every((id) => shareable.has(id) || onCard.has(id)),
    blockedIds: multiAllowed ? input.cafeIds.filter((id) => !shareable.has(id) && !onCard.has(id)) : [],
  }
}

// --- Cashier seats ---

export function seatMeter(view: CafeLimitView, label: string): PlanMeter {
  return {
    key: 'cashier_seats',
    label,
    state: view.state,
    text: view.state.limit === null
      ? `${view.state.used} · Unlimited`
      : view.state.limit === 0 ? 'Not included' : `${view.state.used} of ${view.state.limit} used`,
    pct: meterPct(view.state),
    flag: limitFlag(view.state.status),
  }
}

/** Why a cafe cannot take another invite, or null when it can. */
export function seatBlockReason(view: CafeLimitView): string | null {
  if (view.state.limit === null) return null
  if (view.state.limit === 0) return `No cashier seats on ${view.label}`
  if (view.state.used >= view.state.limit) return 'All seats used'
  return null
}

/** Cafes where an invite can still go out. */
export function cafesWithFreeSeat(views: CafeLimitView[]): string[] {
  return views.filter((v) => v.state.limit === null || v.state.used < v.state.limit).map((v) => v.shopId)
}

// --- Counter (owner only) ---

export function redemptionNote(
  r: { used: number; limit: number | null; near_pct?: number; state?: string } | null | undefined,
): { title: string; body: string } | null {
  if (!r || r.limit === null || r.limit === undefined) return null
  const state = limitState(r.limit, Number(r.used) || 0, r.near_pct ?? undefined)
  const server = r.state ?? ''
  const reached = state.status === 'at' || state.status === 'over' || server === 'reached'
  if (!reached && state.status !== 'near' && server !== 'near') return null
  const count = `${state.used} of ${state.limit} rewards redeemed this month.`
  return reached
    ? { title: 'Owner note: monthly reward limit reached', body: `${count} Rewards still redeem. See your plan on the owner desk.` }
    : { title: 'Owner note: close to the monthly reward limit', body: `${count} Rewards still redeem.` }
}

// --- Desk ---

export function pioneerLine(text: string | null): string | null {
  return text ? `Pioneer · ${text}` : null
}

/** Plan name for the desk card: the shared label, or "Mixed plans". */
export function deskPlanHeadline(cafes: Pick<CafePlan, 'label'>[]): string {
  if (!cafes.length) return 'Starter'
  const first = cafes[0]!.label
  return cafes.every((c) => c.label === first) ? first : 'Mixed plans'
}

export function cafePlanStateLabel(plan: Pick<CafePlan, 'tier' | 'state' | 'inGrace'>): string {
  if (plan.inGrace || plan.state === 'grace') return 'Ending soon'
  if (plan.tier === 'starter') return 'Free'
  return 'Active'
}

export function cafePlanStateTone(plan: Pick<CafePlan, 'tier' | 'state' | 'inGrace'>): string {
  if (plan.inGrace || plan.state === 'grace') return 'pending'
  return 'active'
}

/** Short per-cafe usage for multi-cafe desks: "Cards 1 of 1 · Seats not included". */
export function compactUsageLine(meters: PlanMeter[]): string {
  const pick = (key: LimitKey, name: string) => {
    const m = meters.find((x) => x.key === key)
    if (!m) return null
    if (m.state.limit === 0 && m.state.used === 0) return `${name} not included`
    return `${name} ${m.state.limit === null ? `${m.state.used}, unlimited` : `${m.state.used} of ${m.state.limit}`}`
  }
  return [pick('stamp_cards', 'Cards'), pick('cashier_seats', 'Seats'), pick('gallery_photos', 'Photos')]
    .filter(Boolean)
    .join(' · ')
}

/** Desk call to action: Starter anywhere means there is something to upgrade. */
export function deskPlanCta(cafes: Pick<CafePlan, 'tier'>[], isNativeApp = false): string {
  if (isNativeApp) return 'See your plan'
  return cafes.some((c) => c.tier === 'starter') ? 'See plans and upgrade' : 'See your plan'
}
