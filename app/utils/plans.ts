// Pure plan helpers (no Nuxt / Supabase imports). Shapes follow
// public.my_owner_plan() and public.get_plan_catalog() in
// db/20261216_plan_entitlements.sql.
import type { PlacementFeatures } from './placement-features'

export type PlanTierCode = 'starter' | 'pro' | 'chain'
export type PlanState = 'active' | 'grace' | 'expired' | string
export type LimitKey = 'stamp_cards' | 'cashier_seats' | 'gallery_photos' | 'monthly_redemptions'
export type FeatureBag = Record<string, boolean>
export type LimitBag = Record<string, number | null>

export type CafePlan = {
  shopId: string
  name: string
  tier: PlanTierCode
  label: string
  state: PlanState
  inGrace: boolean
  source: string | null
  startsAt: string | null
  endsAt: string | null
  graceUntil: string | null
  planFeatures: FeatureBag
  /** Placement OR plan, as computed by the server. */
  features: FeatureBag
  limits: LimitBag
  usage: Record<string, number>
}

export type PioneerEnrollment = {
  id: string
  shopId: string | null
  status: string
  freeUntil: string | null
  endedAt: string | null
}

export type OwnerPlan = {
  cafes: CafePlan[]
  pioneer: PioneerEnrollment[]
  openRequest: { id: string; requestedTier: string; shopId: string | null; status: string } | null
  chain: { minCafes: number; cafeCount: number; qualifies: boolean }
}

export type PlanTier = {
  code: string
  label: string
  monthlyPrice: number | null
  currency: string
  features: FeatureBag
  limits: LimitBag
  sortOrder: number
}

export type PlanCatalog = {
  tiers: PlanTier[]
  settings: {
    graceDays: number; nearPct: number; chainMinCafes: number; pioneerEnabled: boolean; pioneerFreeDays: number; pioneerSlots: number
    /** Pioneer slots held (active + graduated). null when the server does not send it (pre-20261220). */
    pioneerSlotsUsed?: number | null
  }
}

export const PLAN_TIME_ZONE = 'Asia/Manila'
const DEFAULT_NEAR_PCT = 80

const isObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : fallback
}

function featureBag(v: unknown): FeatureBag {
  const out: FeatureBag = {}
  if (!isObj(v)) return out
  for (const [k, val] of Object.entries(v)) out[k] = val === true
  return out
}

function limitBag(v: unknown): LimitBag {
  const out: LimitBag = {}
  if (!isObj(v)) return out
  for (const [k, val] of Object.entries(v)) {
    out[k] = val === null || val === undefined ? null : num(val, 0)
  }
  return out
}

function tierCode(v: unknown): PlanTierCode {
  return v === 'pro' || v === 'chain' ? v : 'starter'
}

export function planLabel(tier: string | null | undefined): string {
  if (tier === 'pro') return 'Pro'
  if (tier === 'chain') return 'Chain'
  return 'Starter'
}

/** Owner-facing name of the plan-derived pin. "Partner" is admin placements only. */
export const PRO_PIN_LABEL = 'Pro pin'
export const PARTNER_PIN_LABEL = 'Partner'

export function parseOwnerPlan(raw: unknown): OwnerPlan | null {
  if (!isObj(raw)) return null
  const cafes: CafePlan[] = (Array.isArray(raw.cafes) ? raw.cafes : []).filter(isObj).map((c) => {
    const plan = isObj(c.plan) ? c.plan : {}
    const tier = tierCode(plan.tier)
    const usage: Record<string, number> = {}
    if (isObj(c.usage)) for (const [k, v] of Object.entries(c.usage)) usage[k] = num(v, 0)
    return {
      shopId: String(c.shop_id ?? ''),
      name: String(c.name ?? ''),
      tier,
      label: str(plan.label) ?? planLabel(tier),
      state: (str(plan.state) ?? 'active') as PlanState,
      inGrace: plan.in_grace === true || plan.state === 'grace',
      source: str(plan.source),
      startsAt: str(plan.starts_at),
      endsAt: str(plan.ends_at),
      graceUntil: str(plan.grace_until),
      planFeatures: featureBag(c.plan_features),
      features: featureBag(c.features),
      limits: limitBag(c.limits),
      usage,
    }
  }).filter((c) => c.shopId)
  const pioneer: PioneerEnrollment[] = (Array.isArray(raw.pioneer) ? raw.pioneer : []).filter(isObj).map((p) => ({
    id: String(p.id ?? ''),
    shopId: str(p.shop_id),
    status: String(p.status ?? ''),
    freeUntil: str(p.free_until),
    endedAt: str(p.ended_at),
  }))
  const r = isObj(raw.open_request) ? raw.open_request : null
  const chain = isObj(raw.chain) ? raw.chain : {}
  return {
    cafes,
    pioneer,
    openRequest: r
      ? { id: String(r.id ?? ''), requestedTier: String(r.requested_tier ?? ''), shopId: str(r.shop_id), status: String(r.status ?? '') }
      : null,
    chain: {
      minCafes: num(chain.min_cafes, 3),
      cafeCount: num(chain.cafe_count, 0),
      qualifies: chain.qualifies === true,
    },
  }
}

export function parsePlanCatalog(raw: unknown): PlanCatalog | null {
  if (!isObj(raw)) return null
  const s = isObj(raw.settings) ? raw.settings : {}
  const pioneer = isObj(s.pioneer) ? s.pioneer : {}
  const tiers: PlanTier[] = (Array.isArray(raw.tiers) ? raw.tiers : []).filter(isObj).map((t) => ({
    code: String(t.code ?? ''),
    label: str(t.label) ?? planLabel(String(t.code ?? '')),
    monthlyPrice: t.monthly_price == null ? null : num(t.monthly_price, NaN),
    currency: str(t.currency) ?? 'PHP',
    features: featureBag(t.features),
    limits: limitBag(t.limits),
    sortOrder: num(t.sort_order, 0),
  })).map((t) => ({ ...t, monthlyPrice: t.monthlyPrice !== null && Number.isNaN(t.monthlyPrice) ? null : t.monthlyPrice }))
  return {
    tiers,
    settings: {
      graceDays: num(s.grace_days, 7),
      nearPct: num(s.near_pct, DEFAULT_NEAR_PCT),
      chainMinCafes: num(s.chain_min_cafes, 3),
      pioneerEnabled: pioneer.enabled === true,
      pioneerFreeDays: num(pioneer.free_days, 365),
      pioneerSlots: num(pioneer.slots_total, 50),
      pioneerSlotsUsed: pioneer.slots_used == null ? null : (() => {
        const used = num(pioneer.slots_used, NaN)
        return Number.isFinite(used) && used >= 0 ? Math.floor(used) : null
      })(),
    },
  }
}

/** Placement flags OR plan flags. Either side may be missing. */
export function mergeFeatures(
  placement: Partial<PlacementFeatures> | FeatureBag | null | undefined,
  plan: FeatureBag | null | undefined,
): FeatureBag {
  const out: FeatureBag = {}
  for (const bag of [placement, plan]) {
    if (!bag) continue
    for (const [k, v] of Object.entries(bag)) out[k] = out[k] === true || v === true
  }
  return out
}

export type LimitStatus = 'ok' | 'near' | 'at' | 'over' | 'unlimited'
export type LimitState = { status: LimitStatus; limit: number | null; used: number; remaining: number | null }

/** limit null = unlimited. A limit of 0 is "at" with nothing used, "over" otherwise. */
export function limitState(limit: number | null | undefined, used: number, nearPct = DEFAULT_NEAR_PCT): LimitState {
  const u = Math.max(0, used || 0)
  if (limit == null) return { status: 'unlimited', limit: null, used: u, remaining: null }
  const remaining = Math.max(limit - u, 0)
  if (u > limit) return { status: 'over', limit, used: u, remaining }
  if (u === limit) return { status: 'at', limit, used: u, remaining }
  const status = u * 100 >= limit * nearPct ? 'near' : 'ok'
  return { status, limit, used: u, remaining }
}

// --- Dates (Asia/Manila) ---

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function manilaParts(iso: string | Date): { y: number; m: number; d: number } | null {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: PLAN_TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return { y: get('year'), m: get('month'), d: get('day') }
}

/** "15 Dec 2027", read in Manila time. */
export function formatPlanDate(iso: string | Date): string {
  const p = manilaParts(iso)
  return p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : ''
}

/** Whole Manila calendar days from `now` to `iso` (negative when past). */
export function manilaDaysUntil(iso: string, now: Date = new Date()): number | null {
  const a = manilaParts(now)
  const b = manilaParts(iso)
  if (!a || !b) return null
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000)
}

/** Latest active Pioneer enrollment (optionally for one cafe). */
export function activePioneer(list: PioneerEnrollment[], shopId?: string): PioneerEnrollment | null {
  return list.find((p) => p.status === 'active' && (!shopId || p.shopId === shopId)) ?? null
}

export function pioneerStatusText(p: PioneerEnrollment | null | undefined, now: Date = new Date()): string | null {
  if (!p || p.status !== 'active' || !p.freeUntil) return null
  const days = manilaDaysUntil(p.freeUntil, now)
  if (days === null) return null
  if (days < 0) return `Pro free period ended ${formatPlanDate(p.freeUntil)}`
  return `Pro free until ${formatPlanDate(p.freeUntil)}`
}

// --- Grace ---

export function isInGrace(plan: Pick<CafePlan, 'inGrace' | 'state'> | null | undefined): boolean {
  return Boolean(plan && (plan.inGrace || plan.state === 'grace'))
}

export function graceDaysLeft(plan: Pick<CafePlan, 'graceUntil'> | null | undefined, now: Date = new Date()): number | null {
  if (!plan?.graceUntil) return null
  const d = manilaDaysUntil(plan.graceUntil, now)
  return d === null ? null : Math.max(d, 0)
}

export function graceText(plan: CafePlan | null | undefined, now: Date = new Date()): string | null {
  if (!plan || !isInGrace(plan)) return null
  const until = plan.graceUntil ? ` until ${formatPlanDate(plan.graceUntil)}` : ''
  return `${plan.label} access is ending. Choose which stamp cards to keep${until}.`
}

// --- Price ---

export function formatPlanPrice(
  price: number | null | undefined,
  currency = 'PHP',
  opts: { isNativeApp?: boolean } = {},
): string | null {
  if (opts.isNativeApp) return null
  if (price == null) return 'Coming soon'
  const symbol = currency === 'PHP' ? '₱' : `${currency} `
  const body = Number.isInteger(price) ? String(price) : price.toFixed(2)
  return `${symbol}${body}/month`
}
