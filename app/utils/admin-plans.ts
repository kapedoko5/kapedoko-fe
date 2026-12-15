// Pure helpers for the admin plan screens (no Nuxt / Supabase imports).
// Shapes follow the admin_* functions in db/20261219_plan_admin_rpcs.sql.
// Validation mirrors the server rules so most mistakes are caught before
// the RPC; the server stays the source of truth and its message is shown
// when it still refuses.
import { limitState, planLabel, type FeatureBag, type LimitBag, type LimitKey, type LimitStatus } from './plans'

// ---------------------------------------------------------------------------
// Parsing primitives
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const text = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const bool = (v: unknown): boolean => v === true
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}
const num = (v: unknown, fallback: number): number => numOrNull(v) ?? fallback
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

function featureBag(v: unknown): FeatureBag {
  const out: FeatureBag = {}
  if (!isObj(v)) return out
  for (const [k, val] of Object.entries(v)) out[k] = val === true
  return out
}

function limitBag(v: unknown): LimitBag {
  const out: LimitBag = {}
  if (!isObj(v)) return out
  for (const [k, val] of Object.entries(v)) out[k] = numOrNull(val)
  return out
}

function usageBag(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!isObj(v)) return out
  for (const [k, val] of Object.entries(v)) out[k] = num(val, 0)
  return out
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export const PLAN_LIMIT_KEYS: readonly LimitKey[] = ['stamp_cards', 'cashier_seats', 'gallery_photos', 'monthly_redemptions']

export const PLAN_LIMIT_LABELS: Record<LimitKey, string> = {
  stamp_cards: 'Active stamp cards',
  cashier_seats: 'Cashier seats',
  gallery_photos: 'Gallery photos',
  monthly_redemptions: 'Redemptions a month',
}

/** Admin labels. The plan pin is "Pro pin"; "Partner" stays for admin placements. */
export const PLAN_FEATURE_LABELS: Record<string, string> = {
  analytics_basic: 'Basic analytics (30-day totals)',
  analytics_full: 'Full analytics',
  analytics: 'Analytics board',
  analytics_cross_branch: 'Cross-branch analytics',
  card_branding: 'Branding on stamp cards',
  multi_branch_card: 'One card across branches',
  priority_search: 'Priority in search',
  pro_pin: 'Pro pin on Map',
  theme: 'Cafe theme',
  ad_poster: 'Ad poster',
  featured_photos: 'Featured photos',
  qr_poster: 'QR poster generator',
}

export function planFeatureLabel(key: string): string {
  return PLAN_FEATURE_LABELS[key] ?? key.replace(/_/g, ' ')
}

export function planLimitLabel(key: string): string {
  return (PLAN_LIMIT_LABELS as Record<string, string>)[key] ?? key.replace(/_/g, ' ')
}

/** Ordered keys: known features first (in label order), then any extra the server has. */
export function orderedFeatureKeys(features: FeatureBag): string[] {
  const known = Object.keys(PLAN_FEATURE_LABELS).filter((k) => k in features)
  const extra = Object.keys(features).filter((k) => !(k in PLAN_FEATURE_LABELS)).sort()
  return [...known, ...extra]
}

export function formatLimit(limit: number | null | undefined): string {
  return limit == null ? 'Unlimited' : String(limit)
}

/** "Coming soon" when there is no price; never hidden on admin screens. */
export function formatAdminPrice(price: number | null | undefined, currency = 'PHP'): string {
  if (price == null) return 'Coming soon'
  const symbol = currency === 'PHP' ? '₱' : `${currency} `
  const body = Number.isInteger(price) ? price.toLocaleString('en-PH') : price.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${symbol}${body}/month`
}

export type SubscriptionSource = 'pioneer' | 'paid' | 'comp' | 'trial'
export const ASSIGNABLE_SOURCES: readonly Exclude<SubscriptionSource, 'pioneer'>[] = ['paid', 'comp', 'trial']

export function planSourceLabel(source: string | null | undefined): string {
  if (source === 'pioneer') return 'Pioneer'
  if (source === 'paid') return 'Paid'
  if (source === 'comp') return 'Complimentary'
  if (source === 'trial') return 'Trial'
  return source ? source : 'None'
}

/** State of a subscription window (plan_window_state) or of a cafe's plan. */
export function planStateLabel(state: string | null | undefined): string {
  switch (state) {
    case 'active': return 'Active'
    case 'grace': return 'In grace'
    case 'scheduled': return 'Scheduled'
    case 'expired': return 'Expired'
    case 'cancelled': return 'Cancelled'
    case 'starter': return 'Starter'
    default: return state || 'Unknown'
  }
}

/** Suffix for the existing `.admin-status--*` classes in desk.css. */
export function planStateTone(state: string | null | undefined): string {
  switch (state) {
    case 'active': return 'active'
    case 'grace': return 'pending'
    case 'scheduled': return 'scheduled'
    case 'expired': return 'ended'
    case 'cancelled': return 'rejected'
    default: return 'idle'
  }
}

export type PioneerStatus = 'active' | 'graduated' | 'forfeited' | 'revoked'

export function pioneerStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'active': return 'Active'
    case 'graduated': return 'Graduated'
    case 'forfeited': return 'Forfeited'
    case 'revoked': return 'Revoked'
    default: return status || 'None'
  }
}

export function pioneerStatusTone(status: string | null | undefined): string {
  switch (status) {
    case 'active': return 'active'
    case 'graduated': return 'verified'
    case 'forfeited': return 'ended'
    case 'revoked': return 'rejected'
    default: return 'idle'
  }
}

export type PioneerEndStatus = Exclude<PioneerStatus, 'active'>

export const PIONEER_END_CHOICES: readonly { id: PioneerEndStatus; label: string; hint: string }[] = [
  { id: 'graduated', label: 'Graduate', hint: 'The free period is over and they stay one of the Pioneers. Keeps the slot.' },
  { id: 'forfeited', label: 'Forfeit', hint: 'They gave up the slot or no longer run the cafe. Frees the slot.' },
  { id: 'revoked', label: 'Revoke', hint: 'Taken away for a breach of the Pioneer terms. Frees the slot.' },
]

/** "12 of 50 used". Total always comes from the server setting. */
export function pioneerSlotsText(used: number, total: number): string {
  return `${Math.max(0, used)} of ${Math.max(0, total)} used`
}

export function pioneerSlotsLeftText(remaining: number): string {
  if (remaining <= 0) return 'No slots left'
  return remaining === 1 ? '1 slot left' : `${remaining} slots left`
}

export type PioneerIneligibleReason =
  | 'program_disabled'
  | 'no_slots'
  | 'shop_not_approved'
  | 'claim_rejected'
  | 'shop_has_other_owner'
  | 'already_enrolled'
  | 'big_chain'
  | 'owner_has_slot'
  | 'no_verified_owner'

const REASON_COPY: Record<PioneerIneligibleReason, string> = {
  program_disabled: 'The Pioneer program is switched off in Plans & settings.',
  no_slots: 'All Pioneer slots are taken.',
  shop_not_approved: 'The cafe is not listed (approved) yet.',
  claim_rejected: 'This claim was rejected.',
  shop_has_other_owner: 'Another account already owns this cafe.',
  already_enrolled: 'This cafe already has a Pioneer record. A cafe can be enrolled once.',
  big_chain: 'Big chain (national) cafes cannot be Pioneers.',
  owner_has_slot: 'This owner already has a Pioneer slot (one per owner).',
  no_verified_owner: 'The cafe has no verified owner yet. Verify a claim first.',
}

export function pioneerReasonLabel(code: string): string {
  return (REASON_COPY as Record<string, string>)[code] ?? code.replace(/_/g, ' ')
}

export type PlanRequestStatus = 'open' | 'contacted' | 'approved' | 'declined' | 'cancelled'

export function planRequestStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'open': return 'Open'
    case 'contacted': return 'Contacted'
    case 'approved': return 'Approved'
    case 'declined': return 'Declined'
    case 'cancelled': return 'Cancelled by owner'
    default: return status || 'Unknown'
  }
}

export function planRequestStatusTone(status: string | null | undefined): string {
  switch (status) {
    case 'open': return 'pending'
    case 'contacted': return 'scheduled'
    case 'approved': return 'approved'
    case 'declined': return 'rejected'
    default: return 'ended'
  }
}

/** Statuses an admin can move a request to (same status = notes only). */
export function planRequestNextStatuses(status: string): PlanRequestStatus[] {
  if (status === 'open') return ['open', 'contacted', 'approved', 'declined']
  if (status === 'contacted') return ['contacted', 'approved', 'declined']
  return []
}

// ---------------------------------------------------------------------------
// Number parsing (form strings)
// ---------------------------------------------------------------------------

/** Whole number from a form field, or null when it is not one. */
export function parseWhole(value: string | number | null | undefined): number | null {
  const s = String(value ?? '').trim()
  if (!/^\d+$/.test(s)) return null
  const n = Number(s)
  return Number.isSafeInteger(n) ? n : null
}

/** Money / percent with at most `decimals` places, or null. */
export function parseDecimal(value: string | number | null | undefined, decimals = 2): number | null {
  const s = String(value ?? '').trim()
  const re = new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`)
  if (!re.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------
// Tiers
// ---------------------------------------------------------------------------

export type AdminPlanTier = {
  code: string
  label: string
  monthlyPrice: number | null
  currency: string
  features: FeatureBag
  limits: LimitBag
  sortOrder: number
  subscriptionsInForce: number
  updatedAt: string | null
}

export function parseAdminTier(raw: unknown): AdminPlanTier | null {
  if (!isObj(raw) || !str(raw.code)) return null
  const code = String(raw.code)
  return {
    code,
    label: str(raw.label) ?? planLabel(code),
    monthlyPrice: numOrNull(raw.monthly_price),
    currency: str(raw.currency) ?? 'PHP',
    features: featureBag(raw.features),
    limits: limitBag(raw.limits),
    sortOrder: num(raw.sort_order, 0),
    subscriptionsInForce: num(raw.subscriptions_in_force, 0),
    updatedAt: str(raw.updated_at),
  }
}

export function parseAdminTiers(raw: unknown): AdminPlanTier[] {
  return arr(raw).map(parseAdminTier).filter((t): t is AdminPlanTier => Boolean(t))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
}

export type TierLimitDraft = { unlimited: boolean; value: string }

export type TierDraft = {
  label: string
  /** '' = no price ("Coming soon"). */
  price: string
  features: FeatureBag
  limits: Record<string, TierLimitDraft>
}

export function tierDraftFrom(tier: AdminPlanTier): TierDraft {
  const limits: Record<string, TierLimitDraft> = {}
  const keys = [...new Set([...PLAN_LIMIT_KEYS, ...Object.keys(tier.limits)])]
  for (const key of keys) {
    const value = tier.limits[key]
    limits[key] = value == null ? { unlimited: true, value: '' } : { unlimited: false, value: String(value) }
  }
  return {
    label: tier.label,
    price: tier.monthlyPrice == null ? '' : String(tier.monthlyPrice),
    features: { ...tier.features },
    limits,
  }
}

export type TierDraftErrors = Partial<Record<'label' | 'price' | `limit:${string}`, string>>

export function validateTierDraft(draft: TierDraft): TierDraftErrors {
  const errors: TierDraftErrors = {}
  const label = collapse(draft.label)
  if (label.length < 2 || label.length > 40) errors.label = 'Plan name must be 2 to 40 characters.'
  if (draft.price.trim() !== '') {
    const price = parseDecimal(draft.price)
    if (price === null) errors.price = 'Use a number with at most 2 decimals, or clear the price.'
    else if (price > 1_000_000) errors.price = 'Monthly price must be from 0 to 1,000,000.'
  }
  for (const [key, limit] of Object.entries(draft.limits)) {
    if (limit.unlimited) continue
    const value = parseWhole(limit.value)
    if (value === null || value > 100_000) {
      errors[`limit:${key}`] = 'Use a whole number from 0 to 100000, or tick Unlimited.'
    }
  }
  return errors
}

export type TierUpdateArgs = {
  p_code: string
  p_label: string | null
  p_monthly_price: number | null
  p_currency: null
  p_features: FeatureBag | null
  p_limits: LimitBag | null
  p_clear_price: boolean
}

/** Only changed fields are sent; null keeps the stored value. Null when nothing changed. */
export function tierUpdateArgs(tier: AdminPlanTier, draft: TierDraft): TierUpdateArgs | null {
  const label = collapse(draft.label)
  const priceText = draft.price.trim()
  const price = priceText === '' ? null : parseDecimal(priceText)
  const clearPrice = priceText === '' && tier.monthlyPrice != null
  const priceChanged = price !== null && price !== tier.monthlyPrice

  const features: FeatureBag = {}
  for (const [key, on] of Object.entries(draft.features)) {
    if ((tier.features[key] === true) !== on) features[key] = on
  }
  const limits: LimitBag = {}
  for (const [key, limit] of Object.entries(draft.limits)) {
    const next = limit.unlimited ? null : parseWhole(limit.value)
    if (!limit.unlimited && next === null) continue
    // A key the tier never stored reads as unlimited; leave it alone unless a number is set.
    if (!(key in tier.limits) && next === null) continue
    if ((tier.limits[key] ?? null) !== next) limits[key] = next
  }

  const args: TierUpdateArgs = {
    p_code: tier.code,
    p_label: label !== tier.label ? label : null,
    p_monthly_price: priceChanged ? price : null,
    p_currency: null,
    p_features: Object.keys(features).length ? features : null,
    p_limits: Object.keys(limits).length ? limits : null,
    p_clear_price: clearPrice,
  }
  const changed = args.p_label !== null || args.p_monthly_price !== null || args.p_clear_price
    || args.p_features !== null || args.p_limits !== null
  return changed ? args : null
}

// ---------------------------------------------------------------------------
// Program settings
// ---------------------------------------------------------------------------

export type ProgramSettings = {
  pioneer: {
    enabled: boolean
    tier: string
    slotsTotal: number
    freeDays: number
    discountPct: number | null
    excludeBigChains: boolean
    onePerOwner: boolean
  }
  limits: { redemptionsMode: string; nearPct: number; graceDays: number }
  chain: { minCafes: number }
  stampCards: { generalAvailability: boolean }
  updatedAt: Record<string, string | null>
}

/** Rows of admin_list_program_settings -> one object, with the seeded defaults as fallbacks. */
export function parseProgramSettings(rows: unknown): ProgramSettings {
  const byKey = new Map<string, Obj>()
  const updatedAt: Record<string, string | null> = {}
  for (const row of arr(rows)) {
    if (!isObj(row) || !str(row.key)) continue
    byKey.set(String(row.key), isObj(row.value) ? row.value : {})
    updatedAt[String(row.key)] = str(row.updated_at)
  }
  const p = byKey.get('pioneer') ?? {}
  const l = byKey.get('limits') ?? {}
  const c = byKey.get('chain') ?? {}
  const s = byKey.get('stamp_cards') ?? {}
  return {
    pioneer: {
      enabled: bool(p.enabled),
      tier: str(p.tier) ?? 'pro',
      slotsTotal: num(p.slots_total, 50),
      freeDays: num(p.free_days, 365),
      discountPct: numOrNull(p.discount_pct),
      excludeBigChains: p.exclude_big_chains === undefined ? true : bool(p.exclude_big_chains),
      onePerOwner: p.one_per_owner === undefined ? true : bool(p.one_per_owner),
    },
    limits: {
      redemptionsMode: str(l.redemptions_mode) ?? 'soft',
      nearPct: num(l.near_pct, 80),
      graceDays: num(l.grace_days, 7),
    },
    chain: { minCafes: num(c.min_cafes, 3) },
    stampCards: { generalAvailability: s.general_availability === undefined ? true : bool(s.general_availability) },
    updatedAt,
  }
}

export type SettingsDraft = {
  pioneerEnabled: boolean
  pioneerTier: string
  slotsTotal: string
  freeDays: string
  /** '' = no default discount. */
  discountPct: string
  excludeBigChains: boolean
  onePerOwner: boolean
  nearPct: string
  graceDays: string
  chainMinCafes: string
  stampCardsGa: boolean
}

export function settingsDraftFrom(s: ProgramSettings): SettingsDraft {
  return {
    pioneerEnabled: s.pioneer.enabled,
    pioneerTier: s.pioneer.tier,
    slotsTotal: String(s.pioneer.slotsTotal),
    freeDays: String(s.pioneer.freeDays),
    discountPct: s.pioneer.discountPct == null ? '' : String(s.pioneer.discountPct),
    excludeBigChains: s.pioneer.excludeBigChains,
    onePerOwner: s.pioneer.onePerOwner,
    nearPct: String(s.limits.nearPct),
    graceDays: String(s.limits.graceDays),
    chainMinCafes: String(s.chain.minCafes),
    stampCardsGa: s.stampCards.generalAvailability,
  }
}

export type SettingsField = keyof SettingsDraft
export type SettingsErrors = Partial<Record<SettingsField, string>>

function rangeIssue(value: string, lo: number, hi: number): string | null {
  const n = parseWhole(value)
  if (n === null || n < lo || n > hi) return `Use a whole number from ${lo} to ${hi}.`
  return null
}

/**
 * Same ranges as plan_admin_setting_value. `slotsUsed` blocks a total below
 * the slots already held; `paidTiers` are the plan codes a Pioneer may get.
 */
export function validateSettingsDraft(
  draft: SettingsDraft,
  ctx: { slotsUsed?: number; paidTiers?: readonly string[] } = {},
): SettingsErrors {
  const errors: SettingsErrors = {}
  const slots = rangeIssue(draft.slotsTotal, 0, 10_000)
  if (slots) errors.slotsTotal = slots
  else if (ctx.slotsUsed != null && (parseWhole(draft.slotsTotal) ?? 0) < ctx.slotsUsed) {
    errors.slotsTotal = `Cannot go below the ${ctx.slotsUsed} slots already held.`
  }
  const days = rangeIssue(draft.freeDays, 1, 3650)
  if (days) errors.freeDays = days
  if (draft.discountPct.trim() !== '') {
    const d = parseDecimal(draft.discountPct)
    if (d === null || d > 100) errors.discountPct = 'Use a number from 0 to 100, or leave it blank.'
  }
  if (draft.pioneerTier === 'starter' || (ctx.paidTiers && !ctx.paidTiers.includes(draft.pioneerTier))) {
    errors.pioneerTier = 'Choose a paid plan.'
  }
  const near = rangeIssue(draft.nearPct, 1, 100)
  if (near) errors.nearPct = near
  const grace = rangeIssue(draft.graceDays, 7, 365)
  if (grace) errors.graceDays = parseWhole(draft.graceDays) !== null && (parseWhole(draft.graceDays) ?? 0) < 7
    ? 'Grace must be at least 7 days.'
    : grace
  const chain = rangeIssue(draft.chainMinCafes, 2, 1000)
  if (chain) errors.chainMinCafes = chain
  return errors
}

export type SettingsPatch = { key: 'pioneer' | 'limits' | 'chain' | 'stamp_cards'; value: Record<string, unknown> }

/** One admin_set_program_setting(section, object) call per changed section. */
export function settingsPatches(saved: ProgramSettings, draft: SettingsDraft): SettingsPatch[] {
  const pioneer: Record<string, unknown> = {}
  if (draft.pioneerEnabled !== saved.pioneer.enabled) pioneer.enabled = draft.pioneerEnabled
  if (draft.pioneerTier !== saved.pioneer.tier) pioneer.tier = draft.pioneerTier
  const slots = parseWhole(draft.slotsTotal)
  if (slots !== null && slots !== saved.pioneer.slotsTotal) pioneer.slots_total = slots
  const days = parseWhole(draft.freeDays)
  if (days !== null && days !== saved.pioneer.freeDays) pioneer.free_days = days
  const discount = draft.discountPct.trim() === '' ? null : parseDecimal(draft.discountPct)
  if ((draft.discountPct.trim() === '' || discount !== null) && discount !== saved.pioneer.discountPct) {
    pioneer.discount_pct = discount
  }
  if (draft.excludeBigChains !== saved.pioneer.excludeBigChains) pioneer.exclude_big_chains = draft.excludeBigChains
  if (draft.onePerOwner !== saved.pioneer.onePerOwner) pioneer.one_per_owner = draft.onePerOwner

  const limits: Record<string, unknown> = {}
  const near = parseWhole(draft.nearPct)
  if (near !== null && near !== saved.limits.nearPct) limits.near_pct = near
  const grace = parseWhole(draft.graceDays)
  if (grace !== null && grace !== saved.limits.graceDays) limits.grace_days = grace

  const chain: Record<string, unknown> = {}
  const min = parseWhole(draft.chainMinCafes)
  if (min !== null && min !== saved.chain.minCafes) chain.min_cafes = min

  const stamp: Record<string, unknown> = {}
  if (draft.stampCardsGa !== saved.stampCards.generalAvailability) stamp.general_availability = draft.stampCardsGa

  const out: SettingsPatch[] = []
  if (Object.keys(pioneer).length) out.push({ key: 'pioneer', value: pioneer })
  if (Object.keys(limits).length) out.push({ key: 'limits', value: limits })
  if (Object.keys(chain).length) out.push({ key: 'chain', value: chain })
  if (Object.keys(stamp).length) out.push({ key: 'stamp_cards', value: stamp })
  return out
}

// ---------------------------------------------------------------------------
// Owners, subscriptions, requests
// ---------------------------------------------------------------------------

export type AdminCafePlan = {
  tier: string
  label: string
  state: string
  inGrace: boolean
  subscriptionId: string | null
  source: string | null
  startsAt: string | null
  endsAt: string | null
  graceUntil: string | null
}

export type AdminOwnerCafe = {
  shopId: string
  name: string
  shopStatus: string
  isChain: boolean
  plan: AdminCafePlan
  limits: LimitBag
  usage: Record<string, number>
  pioneer: { id: string; status: string; freeUntil: string | null } | null
}

export type AdminSubscription = {
  id: string
  ownerId: string
  tier: string
  tierLabel: string
  source: string
  status: string
  state: string
  startsAt: string | null
  endsAt: string | null
  graceUntil: string | null
  effectiveGraceUntil: string | null
  lockedMonthlyPrice: number | null
  discountPct: number | null
  billingRef: string | null
  adminNotes: string | null
  cancelledAt: string | null
  createdAt: string | null
  shops: { shopId: string; name: string; covered: boolean }[]
  pioneerEnrollmentIds: string[]
}

export type AdminPlanRequest = {
  id: string
  ownerId: string
  email: string | null
  displayName: string | null
  requestedTier: string
  requestedTierLabel: string
  shopId: string | null
  shopName: string | null
  currentTier: string | null
  message: string | null
  status: string
  adminNotes: string | null
  handledByName: string | null
  handledAt: string | null
  subscriptionId: string | null
  createdAt: string | null
}

export type AdminOwnerPioneer = {
  id: string
  shopId: string | null
  status: string
  enrolledAt: string | null
  freeUntil: string | null
  discountPct: number | null
  endedAt: string | null
  endReason: string | null
}

export type AdminOwner = {
  ownerId: string
  email: string | null
  displayName: string | null
  role: string | null
  cafeCount: number
  bestTier: string
  hasOpenRequest: boolean
  cafes: AdminOwnerCafe[]
  subscriptions: AdminSubscription[]
  openRequests: AdminPlanRequest[]
  pioneer: AdminOwnerPioneer[]
}

function parseCafePlan(raw: unknown): AdminCafePlan {
  const p = isObj(raw) ? raw : {}
  const tier = str(p.tier) ?? 'starter'
  return {
    tier,
    label: str(p.label) ?? planLabel(tier),
    state: str(p.state) ?? 'starter',
    inGrace: bool(p.in_grace) || p.state === 'grace',
    subscriptionId: str(p.subscription_id),
    source: str(p.source),
    startsAt: str(p.starts_at),
    endsAt: str(p.ends_at),
    graceUntil: str(p.grace_until),
  }
}

export function parseSubscription(raw: unknown): AdminSubscription | null {
  if (!isObj(raw) || !str(raw.id)) return null
  const tier = text(raw.tier)
  return {
    id: String(raw.id),
    ownerId: text(raw.owner_id),
    tier,
    tierLabel: str(raw.tier_label) ?? planLabel(tier),
    source: text(raw.source),
    status: text(raw.status),
    state: str(raw.state) ?? 'active',
    startsAt: str(raw.starts_at),
    endsAt: str(raw.ends_at),
    graceUntil: str(raw.grace_until),
    effectiveGraceUntil: str(raw.effective_grace_until),
    lockedMonthlyPrice: numOrNull(raw.locked_monthly_price),
    discountPct: numOrNull(raw.discount_pct),
    billingRef: str(raw.billing_ref),
    adminNotes: str(raw.admin_notes),
    cancelledAt: str(raw.cancelled_at),
    createdAt: str(raw.created_at),
    shops: arr(raw.shops).filter(isObj).map((s) => ({
      shopId: text(s.shop_id),
      name: text(s.name),
      covered: bool(s.covered),
    })),
    pioneerEnrollmentIds: arr(raw.pioneer_enrollment_ids).map(text).filter(Boolean),
  }
}

export function parsePlanRequest(raw: unknown): AdminPlanRequest | null {
  if (!isObj(raw) || !str(raw.id)) return null
  const tier = text(raw.requested_tier)
  return {
    id: String(raw.id),
    ownerId: text(raw.owner_id),
    email: str(raw.email),
    displayName: str(raw.display_name),
    requestedTier: tier,
    requestedTierLabel: str(raw.requested_tier_label) ?? planLabel(tier),
    shopId: str(raw.shop_id),
    shopName: str(raw.shop_name),
    currentTier: str(raw.current_tier),
    message: str(raw.message),
    status: text(raw.status),
    adminNotes: str(raw.admin_notes),
    handledByName: str(raw.handled_by_name),
    handledAt: str(raw.handled_at),
    subscriptionId: str(raw.subscription_id),
    createdAt: str(raw.created_at),
  }
}

export type AdminOwnerPage = { owners: AdminOwner[]; total: number }

/** Rows of admin_list_owner_subscriptions. total_count repeats on every row. */
export function parseOwnerPage(rows: unknown): AdminOwnerPage {
  let total = 0
  const owners: AdminOwner[] = []
  for (const row of arr(rows)) {
    if (!isObj(row) || !str(row.owner_id)) continue
    total = num(row.total_count, total)
    owners.push({
      ownerId: String(row.owner_id),
      email: str(row.email),
      displayName: str(row.display_name),
      role: str(row.role),
      cafeCount: num(row.cafe_count, 0),
      bestTier: str(row.best_tier) ?? 'starter',
      hasOpenRequest: bool(row.has_open_request),
      cafes: arr(row.cafes).filter(isObj).map((c) => ({
        shopId: text(c.shop_id),
        name: text(c.name),
        shopStatus: text(c.shop_status),
        isChain: bool(c.is_chain),
        plan: parseCafePlan(c.plan),
        limits: limitBag(c.limits),
        usage: usageBag(c.usage),
        pioneer: isObj(c.pioneer)
          ? { id: text(c.pioneer.id), status: text(c.pioneer.status), freeUntil: str(c.pioneer.free_until) }
          : null,
      })),
      subscriptions: arr(row.subscriptions).map(parseSubscription).filter((s): s is AdminSubscription => Boolean(s)),
      openRequests: arr(row.open_requests).map(parsePlanRequest).filter((r): r is AdminPlanRequest => Boolean(r)),
      pioneer: arr(row.pioneer).filter(isObj).map((p) => ({
        id: text(p.id),
        shopId: str(p.shop_id),
        status: text(p.status),
        enrolledAt: str(p.enrolled_at),
        freeUntil: str(p.free_until),
        discountPct: numOrNull(p.discount_pct),
        endedAt: str(p.ended_at),
        endReason: str(p.end_reason),
      })),
    })
  }
  return { owners, total: Math.max(total, owners.length) }
}

export function ownerName(owner: { displayName: string | null; email: string | null }): string {
  return owner.displayName || owner.email || 'Unnamed account'
}

export type UsageMeter = {
  key: string
  label: string
  used: number
  limit: number | null
  status: LimitStatus
  /** 0..100 fill for a bar; 0 when unlimited. */
  pct: number
  text: string
}

/** Usage meters vs limits for one cafe. A limit of 0 reads "None included". */
export function usageMeters(
  limits: LimitBag,
  usage: Record<string, number>,
  nearPct = 80,
): UsageMeter[] {
  return PLAN_LIMIT_KEYS.map((key) => {
    const limit = key in limits ? limits[key] ?? null : null
    const used = usage[key] ?? 0
    const state = limitState(limit, used, nearPct)
    const pct = limit == null ? 0 : limit === 0 ? (used > 0 ? 100 : 0) : Math.min(100, Math.round((used / limit) * 100))
    const textCopy = limit == null
      ? `${used} used · unlimited`
      : limit === 0 && used === 0
        ? 'None included'
        : `${used} of ${limit}`
    return { key, label: planLimitLabel(key), used, limit, status: state.status, pct, text: textCopy }
  })
}

// --- Subscription form (assign / override) ---

export type SubscriptionDraft = {
  tier: string
  source: Exclude<SubscriptionSource, 'pioneer'>
  shopIds: string[]
  /** datetime-local strings; '' = not set. */
  startsAt: string
  endsAt: string
  graceUntil: string
  lockedPrice: string
  discountPct: string
  billingRef: string
  notes: string
}

const localMs = (value: string): number | null => {
  if (!value.trim()) return null
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}

const isoOrNull = (value: string): string | null => {
  const ms = localMs(value)
  return ms === null ? null : new Date(ms).toISOString()
}

export type SubscriptionErrors = Partial<Record<keyof SubscriptionDraft, string>>

export function validateSubscriptionDraft(draft: SubscriptionDraft, now: Date = new Date()): SubscriptionErrors {
  const errors: SubscriptionErrors = {}
  if (!draft.tier || draft.tier === 'starter') errors.tier = 'Choose a paid plan. Starter needs no subscription.'
  if (!ASSIGNABLE_SOURCES.includes(draft.source)) errors.source = 'Source must be paid, complimentary or trial.'
  if (draft.shopIds.length === 0) errors.shopIds = 'Choose at least one cafe this owner manages.'
  if (draft.shopIds.length > 500) errors.shopIds = 'A subscription can cover at most 500 cafes.'
  const starts = localMs(draft.startsAt)
  if (draft.startsAt.trim() && starts === null) errors.startsAt = 'Use a valid date and time.'
  const ends = localMs(draft.endsAt)
  if (draft.endsAt.trim() && ends === null) errors.endsAt = 'Use a valid date and time.'
  if (ends !== null) {
    const startMs = starts ?? now.getTime()
    if (ends <= startMs) errors.endsAt = 'End date must be after the start date.'
    else if (ends <= now.getTime()) errors.endsAt = 'End date must be in the future. Use Cancel to end a plan.'
  }
  const grace = localMs(draft.graceUntil)
  if (draft.graceUntil.trim()) {
    if (grace === null) errors.graceUntil = 'Use a valid date and time.'
    else if (ends === null || grace < ends) errors.graceUntil = 'Grace end must be on or after the end date.'
  }
  if (draft.lockedPrice.trim()) {
    const price = parseDecimal(draft.lockedPrice)
    if (price === null || price > 1_000_000) errors.lockedPrice = 'Use 0 to 1,000,000 with at most 2 decimals.'
  }
  if (draft.discountPct.trim()) {
    const d = parseDecimal(draft.discountPct)
    if (d === null || d > 100) errors.discountPct = 'Discount must be from 0 to 100 percent.'
  }
  if (collapse(draft.billingRef).length > 120) errors.billingRef = 'Billing reference can be at most 120 characters.'
  if (draft.notes.trim().length > 2000) errors.notes = 'Notes can be at most 2000 characters.'
  return errors
}

export function subscriptionArgs(ownerId: string, draft: SubscriptionDraft, subscriptionId: string | null = null) {
  return {
    p_owner_id: ownerId,
    p_tier: draft.tier,
    p_source: draft.source,
    p_shop_ids: [...new Set(draft.shopIds)],
    p_starts_at: isoOrNull(draft.startsAt),
    p_ends_at: isoOrNull(draft.endsAt),
    p_grace_until: isoOrNull(draft.graceUntil),
    p_locked_monthly_price: draft.lockedPrice.trim() ? parseDecimal(draft.lockedPrice) : null,
    p_discount_pct: draft.discountPct.trim() ? parseDecimal(draft.discountPct) : null,
    p_billing_ref: collapse(draft.billingRef) || null,
    p_notes: draft.notes.trim() || null,
    p_subscription_id: subscriptionId,
  }
}

// --- Extend (subscription or Pioneer) ---

export type ExtendDraft = { mode: 'days' | 'date'; days: string; date: string; note: string; billingRef?: string }

export function validateExtendDraft(
  draft: ExtendDraft,
  ctx: { currentEnd: string | null; mustBeLater?: boolean; now?: Date },
): string | null {
  const now = (ctx.now ?? new Date()).getTime()
  if ((draft.billingRef ?? '').trim().length > 120) return 'Billing reference can be at most 120 characters.'
  if (draft.note.trim().length > 2000) return 'Notes can be at most 2000 characters.'
  if (draft.mode === 'days') {
    const days = parseWhole(draft.days)
    if (days === null || days < 1 || days > 3650) return 'Days to add must be from 1 to 3650.'
    return null
  }
  const target = localMs(draft.date)
  if (target === null) return 'Choose the new end date.'
  if (target <= now) return 'The new end date must be in the future.'
  if (ctx.mustBeLater && ctx.currentEnd) {
    const current = new Date(ctx.currentEnd).getTime()
    if (Number.isFinite(current) && target <= current) return 'The new end date must be later than the current one.'
  }
  return null
}

/** { endsAt | addDays } for the extend RPCs. */
export function extendTarget(draft: ExtendDraft): { date: string | null; days: number | null } {
  if (draft.mode === 'days') return { date: null, days: parseWhole(draft.days) }
  return { date: isoOrNull(draft.date), days: null }
}

/** Reason rule shared by cancel (3..500) and end Pioneer (3..280). */
export function reasonIssue(reason: string, max: number): string | null {
  const clean = collapse(reason)
  if (clean.length < 3) return `Add a reason (3 to ${max} characters).`
  if (clean.length > max) return `Keep the reason under ${max} characters.`
  return null
}

// ---------------------------------------------------------------------------
// Pioneer
// ---------------------------------------------------------------------------

export type AdminPioneerEnrollment = {
  id: string
  shopId: string
  shopName: string
  shopStatus: string | null
  isChain: boolean
  ownerId: string | null
  ownerEmail: string | null
  ownerDisplayName: string | null
  ownerStillVerified: boolean
  status: string
  holdsSlot: boolean
  slotNumber: number | null
  enrolledAt: string | null
  freeUntil: string | null
  discountPct: number | null
  subscriptionId: string | null
  endedAt: string | null
  endReason: string | null
  adminNotes: string | null
}

export function parsePioneerEnrollment(raw: unknown): AdminPioneerEnrollment | null {
  if (!isObj(raw) || !str(raw.id)) return null
  return {
    id: String(raw.id),
    shopId: text(raw.shop_id),
    shopName: text(raw.shop_name) || 'Unknown cafe',
    shopStatus: str(raw.shop_status),
    isChain: bool(raw.is_chain),
    ownerId: str(raw.owner_id),
    ownerEmail: str(raw.owner_email),
    ownerDisplayName: str(raw.owner_display_name),
    ownerStillVerified: bool(raw.owner_still_verified),
    status: text(raw.status),
    holdsSlot: bool(raw.holds_slot),
    slotNumber: numOrNull(raw.slot_number),
    enrolledAt: str(raw.enrolled_at),
    freeUntil: str(raw.free_until),
    discountPct: numOrNull(raw.discount_pct),
    subscriptionId: str(raw.subscription_id),
    endedAt: str(raw.ended_at),
    endReason: str(raw.end_reason),
    adminNotes: str(raw.admin_notes),
  }
}

export type PioneerOverview = {
  settings: ProgramSettings['pioneer']
  slotsTotal: number
  slotsUsed: number
  slotsRemaining: number
  enrollments: AdminPioneerEnrollment[]
}

export function parsePioneerOverview(raw: unknown): PioneerOverview {
  const o = isObj(raw) ? raw : {}
  const settings = parseProgramSettings([{ key: 'pioneer', value: o.settings }]).pioneer
  const total = num(o.slots_total, settings.slotsTotal)
  const used = num(o.slots_used, 0)
  return {
    settings,
    slotsTotal: total,
    slotsUsed: used,
    slotsRemaining: num(o.slots_remaining, Math.max(total - used, 0)),
    enrollments: arr(o.enrollments).map(parsePioneerEnrollment).filter((e): e is AdminPioneerEnrollment => Boolean(e)),
  }
}

/**
 * Client-side mirror of the admin_enroll_pioneer checks for the enroll picker.
 * The server re-checks everything under its slot lock.
 */
export function pioneerShopIssues(input: {
  shop: { id: string; status: string; is_chain?: boolean | null } | null | undefined
  verifiedOwnerId: string | null | undefined
  enrollments: readonly { shopId: string; ownerId: string | null; holdsSlot: boolean }[]
  settings: Pick<ProgramSettings['pioneer'], 'enabled' | 'excludeBigChains' | 'onePerOwner'>
  slotsRemaining: number
}): PioneerIneligibleReason[] {
  const reasons: PioneerIneligibleReason[] = []
  const { shop, verifiedOwnerId, enrollments, settings } = input
  if (!settings.enabled) reasons.push('program_disabled')
  if (input.slotsRemaining <= 0) reasons.push('no_slots')
  if (!shop) return reasons
  if (shop.status !== 'approved') reasons.push('shop_not_approved')
  if (!verifiedOwnerId) reasons.push('no_verified_owner')
  if (enrollments.some((e) => e.shopId === shop.id)) reasons.push('already_enrolled')
  if (settings.excludeBigChains && shop.is_chain === true) reasons.push('big_chain')
  if (settings.onePerOwner && verifiedOwnerId && enrollments.some((e) => e.ownerId === verifiedOwnerId && e.holdsSlot)) {
    reasons.push('owner_has_slot')
  }
  return reasons
}

// ---------------------------------------------------------------------------
// Claims page context
// ---------------------------------------------------------------------------

export type ClaimContext = {
  claimId: string
  claimStatus: string
  shopId: string
  shopName: string
  shopStatus: string | null
  isChain: boolean
  claimantId: string
  claimantEmail: string | null
  claimantDisplayName: string | null
  claimantVerifiedCafeCount: number
  otherCafes: {
    claimId: string
    claimStatus: string
    shopId: string
    name: string
    shopStatus: string
    isChain: boolean
    pioneerStatus: string | null
    planTier: string | null
  }[]
  claimantHasPioneerSlot: boolean
  shopPioneer: AdminPioneerEnrollment | null
  pioneer: {
    enabled: boolean
    tier: string | null
    freeDays: number
    discountPct: number | null
    slotsTotal: number
    slotsUsed: number
    slotsRemaining: number
  }
  eligible: boolean
  reasons: string[]
}

export function parseClaimContext(raw: unknown): ClaimContext | null {
  if (!isObj(raw) || !str(raw.claim_id)) return null
  const p = isObj(raw.pioneer) ? raw.pioneer : {}
  const reasons = arr(raw.pioneer_ineligible_reasons).map(text).filter(Boolean)
  return {
    claimId: String(raw.claim_id),
    claimStatus: text(raw.claim_status),
    shopId: text(raw.shop_id),
    shopName: text(raw.shop_name),
    shopStatus: str(raw.shop_status),
    isChain: bool(raw.is_chain),
    claimantId: text(raw.claimant_id),
    claimantEmail: str(raw.claimant_email),
    claimantDisplayName: str(raw.claimant_display_name),
    claimantVerifiedCafeCount: num(raw.claimant_verified_cafe_count, 0),
    otherCafes: arr(raw.other_cafes).filter(isObj).map((c) => ({
      claimId: text(c.claim_id),
      claimStatus: text(c.claim_status),
      shopId: text(c.shop_id),
      name: text(c.name),
      shopStatus: text(c.shop_status),
      isChain: bool(c.is_chain),
      pioneerStatus: str(c.pioneer_status),
      planTier: str(c.plan_tier),
    })),
    claimantHasPioneerSlot: bool(raw.claimant_has_pioneer_slot),
    shopPioneer: parsePioneerEnrollment(raw.shop_pioneer),
    pioneer: {
      enabled: bool(p.enabled),
      tier: str(p.tier),
      freeDays: num(p.free_days, 365),
      discountPct: numOrNull(p.discount_pct),
      slotsTotal: num(p.slots_total, 0),
      slotsUsed: num(p.slots_used, 0),
      slotsRemaining: num(p.slots_remaining, 0),
    },
    eligible: bool(raw.pioneer_eligible) && reasons.length === 0,
    reasons,
  }
}

// ---------------------------------------------------------------------------
// Plan per cafe for the cafes list (mirror of plan_effective)
// ---------------------------------------------------------------------------

export type SubscriptionRowLite = {
  id: string
  owner_id: string
  tier: string
  source: string | null
  status: string
  starts_at: string
  ends_at: string | null
  grace_until: string | null
}

export type ShopPlanSummary = {
  tier: string
  state: 'starter' | 'active' | 'grace'
  source: string | null
  endsAt: string | null
  pioneerStatus: string | null
}

/** plan_window_state: cancelled | scheduled | active | grace | expired. */
export function subscriptionWindowState(
  row: Pick<SubscriptionRowLite, 'status' | 'starts_at' | 'ends_at' | 'grace_until'>,
  graceDays: number,
  now: Date = new Date(),
): string {
  const t = now.getTime()
  if (row.status !== 'active') return 'cancelled'
  if (new Date(row.starts_at).getTime() > t) return 'scheduled'
  if (!row.ends_at || new Date(row.ends_at).getTime() > t) return 'active'
  const grace = row.grace_until
    ? new Date(row.grace_until).getTime()
    : new Date(row.ends_at).getTime() + graceDays * 86_400_000
  return grace > t ? 'grace' : 'expired'
}

/**
 * Effective plan for every cafe from plain rows, with the same rules as the
 * server's plan_effective: the subscription must be active or in grace and its
 * owner must still be the cafe's verified claimant; active beats grace, then the
 * higher tier, then the later end. Cafes without an entry are Starter.
 */
export function deriveShopPlans(input: {
  subscriptions: readonly SubscriptionRowLite[]
  links: readonly { subscription_id: string; shop_id: string }[]
  verifiedClaims: readonly { shop_id: string; claimant_id: string }[]
  tierOrder: Readonly<Record<string, number>>
  graceDays: number
  pioneers?: readonly { shop_id: string; status: string }[]
  now?: Date
}): Map<string, ShopPlanSummary> {
  const now = input.now ?? new Date()
  const subs = new Map(input.subscriptions.map((s) => [s.id, s]))
  const owners = new Set(input.verifiedClaims.map((c) => `${c.shop_id}|${c.claimant_id}`))
  type Candidate = { sub: SubscriptionRowLite; state: 'active' | 'grace' }
  const best = new Map<string, Candidate>()
  const better = (a: Candidate, b: Candidate) => {
    if (a.state !== b.state) return a.state === 'active'
    const ta = input.tierOrder[a.sub.tier] ?? 0
    const tb = input.tierOrder[b.sub.tier] ?? 0
    if (ta !== tb) return ta > tb
    const ea = a.sub.ends_at ? new Date(a.sub.ends_at).getTime() : Infinity
    const eb = b.sub.ends_at ? new Date(b.sub.ends_at).getTime() : Infinity
    if (ea !== eb) return ea > eb
    return new Date(a.sub.starts_at).getTime() > new Date(b.sub.starts_at).getTime()
  }
  for (const link of input.links) {
    const sub = subs.get(link.subscription_id)
    if (!sub || !owners.has(`${link.shop_id}|${sub.owner_id}`)) continue
    const state = subscriptionWindowState(sub, input.graceDays, now)
    if (state !== 'active' && state !== 'grace') continue
    const candidate: Candidate = { sub, state }
    const current = best.get(link.shop_id)
    if (!current || better(candidate, current)) best.set(link.shop_id, candidate)
  }
  const out = new Map<string, ShopPlanSummary>()
  for (const [shopId, c] of best) {
    out.set(shopId, { tier: c.sub.tier, state: c.state, source: c.sub.source, endsAt: c.sub.ends_at, pioneerStatus: null })
  }
  for (const p of input.pioneers ?? []) {
    const current = out.get(p.shop_id)
    if (current) current.pioneerStatus = p.status
    else out.set(p.shop_id, { tier: 'starter', state: 'starter', source: null, endsAt: null, pioneerStatus: p.status })
  }
  return out
}

export type CafePlanFilter = 'all' | 'starter' | 'pro' | 'chain' | 'pioneer' | 'grace'

export function cafeMatchesPlanFilter(plan: ShopPlanSummary | undefined, filter: CafePlanFilter): boolean {
  if (filter === 'all') return true
  const tier = plan?.tier ?? 'starter'
  if (filter === 'pioneer') return plan?.pioneerStatus === 'active'
  if (filter === 'grace') return plan?.state === 'grace'
  return tier === filter
}

/** Short cell text: "Pro", "Pro · in grace", "Starter", with "Pioneer" when the slot is active. */
export function cafePlanCellText(plan: ShopPlanSummary | undefined, tierLabels: Readonly<Record<string, string>> = {}): string {
  const tier = plan?.tier ?? 'starter'
  const label = tierLabels[tier] ?? planLabel(tier)
  const parts = [label]
  if (plan?.state === 'grace') parts.push('in grace')
  if (plan?.pioneerStatus === 'active') parts.push('Pioneer')
  return parts.join(' · ')
}

export function missingPlanAdminSqlCopy(message: string): string | null {
  const missing = /schema cache|does not exist|could not find the function/i.test(message)
  const ours = /admin_(list_plan|update_plan|list_program|set_program|list_owner|list_plan_requests|assign_sub|extend_sub|cancel_sub|handle_plan|pioneer|enroll_pioneer|extend_pioneer|end_pioneer|verify_claim|claim_context)|plan_tiers|program_settings|owner_subscriptions|pioneer_enrollments/i.test(message)
  if (!missing || !ours) return null
  return 'Apply db/20261215_plan_subscriptions_pioneer.sql, db/20261216_plan_entitlements.sql and db/20261219_plan_admin_rpcs.sql in the SQL editor (in that order), then try again.'
}
