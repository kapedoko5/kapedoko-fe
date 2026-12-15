// Downgrade card picker helpers (pure; no Nuxt / Supabase imports).
// Shapes follow public.my_downgrade_status() and
// public.choose_downgrade_cards() in db/20261218_plan_downgrade.sql.
// Wording rules: never promise anything "forever"; no prices here.
import { formatPlanDate, manilaDaysUntil, planLabel } from './plans'

export const OWNER_PLAN_CARDS_PATH = '/owner/plan/cards'
/** Desk banner keeps showing a finished downgrade with paused cards for this many days. */
export const DOWNGRADE_BANNER_RECENT_DAYS = 30

export type DowngradeCafeState = 'grace' | 'downgraded' | 'ok'
export type DowngradeCardState = 'live' | 'scheduled' | 'inactive' | 'ended'

export type DowngradeCard = {
  id: string
  title: string
  createdAt: string | null
  startsAt: string | null
  endsAt: string | null
  state: DowngradeCardState
  planInactiveAt: string | null
  shared: boolean
  shopCount: number
  chosen: boolean
  defaultKeep: boolean
  willKeep: boolean
}

export type DowngradeCafe = {
  shopId: string
  name: string
  state: DowngradeCafeState
  currentTier: string
  currentTierLabel: string
  targetTier: string
  targetTierLabel: string
  inGrace: boolean
  /** Grace end while in grace; when the plan stopped covering the cafe after. */
  graceEndsAt: string | null
  subscriptionId: string | null
  canChoose: boolean
  needsChoice: boolean
  stampCards: {
    /** null = unlimited. */
    limit: number | null
    active: number
    paused: number
    overBy: number
    chosenIds: string[]
    defaultKeepIds: string[]
    keepIds: string[]
    cards: DowngradeCard[]
  }
  cashierSeats: { limit: number | null; used: number; overBy: number }
  galleryPhotos: { limit: number | null; used: number; overBy: number; hiddenCount: number }
  lastDowngrade: {
    appliedAt: string | null
    reappliedAt: string | null
    tierAfter: string
    choice: string
    cardsPaused: number
    staffRemoved: number
    invitesClosed: number
    photosHidden: number
  } | null
}

export type DowngradeStatus = {
  cafes: DowngradeCafe[]
  needsChoice: boolean
  graceDays: number
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : fallback
}
const limitNum = (v: unknown): number | null => (v === null || v === undefined ? null : num(v, 0))
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? '')).filter(Boolean) : [])

function cardState(v: unknown): DowngradeCardState {
  return v === 'scheduled' || v === 'inactive' || v === 'ended' ? v : 'live'
}

function cafeState(v: unknown): DowngradeCafeState {
  return v === 'grace' || v === 'downgraded' ? v : 'ok'
}

function parseCard(c: Record<string, unknown>): DowngradeCard {
  const shopCount = num(c.shop_count, 1)
  return {
    id: String(c.id ?? ''),
    title: str(c.title) ?? str(c.name) ?? 'Stamp card',
    createdAt: str(c.created_at),
    startsAt: str(c.starts_at),
    endsAt: str(c.ends_at),
    state: cardState(c.state),
    planInactiveAt: str(c.plan_inactive_at),
    shared: c.shared === true || shopCount > 1,
    shopCount,
    chosen: c.chosen === true,
    defaultKeep: c.default_keep === true,
    willKeep: c.will_keep === true,
  }
}

export function parseDowngradeCafe(raw: unknown): DowngradeCafe | null {
  if (!isObj(raw)) return null
  const shopId = String(raw.shop_id ?? '')
  if (!shopId) return null
  const sc = isObj(raw.stamp_cards) ? raw.stamp_cards : {}
  const seats = isObj(raw.cashier_seats) ? raw.cashier_seats : {}
  const photos = isObj(raw.gallery_photos) ? raw.gallery_photos : {}
  const last = isObj(raw.last_downgrade) ? raw.last_downgrade : null
  const currentTier = String(raw.current_tier ?? 'starter')
  const targetTier = String(raw.target_tier ?? currentTier)
  const cards = (Array.isArray(sc.cards) ? sc.cards : []).filter(isObj).map(parseCard).filter((c) => c.id)
  return {
    shopId,
    name: String(raw.name ?? ''),
    state: cafeState(raw.state),
    currentTier,
    currentTierLabel: str(raw.current_tier_label) ?? planLabel(currentTier),
    targetTier,
    targetTierLabel: str(raw.target_tier_label) ?? planLabel(targetTier),
    inGrace: raw.in_grace === true,
    graceEndsAt: str(raw.grace_ends_at),
    subscriptionId: str(raw.subscription_id),
    canChoose: raw.can_choose === true,
    needsChoice: raw.needs_choice === true,
    stampCards: {
      limit: limitNum(sc.limit),
      active: num(sc.active),
      paused: num(sc.paused),
      overBy: num(sc.over_by),
      chosenIds: ids(sc.chosen_ids),
      defaultKeepIds: ids(sc.default_keep_ids),
      keepIds: ids(sc.keep_ids),
      cards,
    },
    cashierSeats: { limit: limitNum(seats.limit), used: num(seats.used), overBy: num(seats.over_by) },
    galleryPhotos: {
      limit: limitNum(photos.limit),
      used: num(photos.used),
      overBy: num(photos.over_by),
      hiddenCount: num(photos.hidden_count),
    },
    lastDowngrade: last
      ? {
          appliedAt: str(last.applied_at),
          reappliedAt: str(last.reapplied_at),
          tierAfter: String(last.tier_after ?? ''),
          choice: String(last.choice ?? 'default'),
          cardsPaused: num(last.cards_paused),
          staffRemoved: num(last.staff_removed),
          invitesClosed: num(last.invites_closed),
          photosHidden: num(last.photos_hidden),
        }
      : null,
  }
}

export function parseDowngradeStatus(raw: unknown): DowngradeStatus | null {
  if (!isObj(raw)) return null
  const cafes = (Array.isArray(raw.cafes) ? raw.cafes : [])
    .map(parseDowngradeCafe)
    .filter((c): c is DowngradeCafe => Boolean(c))
  return {
    cafes,
    needsChoice: raw.needs_choice === true || cafes.some((c) => c.needsChoice),
    graceDays: num(raw.grace_days, 7),
  }
}

/** choose_downgrade_cards() result: the cafe entry plus applied_now. */
export function parseChooseResult(raw: unknown): { cafe: DowngradeCafe | null; appliedNow: boolean } {
  return { cafe: parseDowngradeCafe(raw), appliedNow: isObj(raw) && raw.applied_now === true }
}

// --- Which cafes show a banner / the picker ---

/** Cafes the picker lists: anything the server lets the owner choose for. */
export function choosableCafes(status: DowngradeStatus | null | undefined): DowngradeCafe[] {
  const list = (status?.cafes ?? []).filter((c) => c.canChoose && c.stampCards.cards.length > 0)
  // Cafes that still need a choice first, then by grace end (soonest first).
  return [...list].sort((a, b) => {
    if (a.needsChoice !== b.needsChoice) return a.needsChoice ? -1 : 1
    if (a.inGrace !== b.inGrace) return a.inGrace ? -1 : 1
    return (a.graceEndsAt ?? '').localeCompare(b.graceEndsAt ?? '')
  })
}

/**
 * Banner cafes: in grace and over the new limit (needs_choice), or already
 * downgraded with paused cards in the last `recentDays` days.
 */
export function downgradeBannerCafes(
  status: DowngradeStatus | null | undefined,
  now: Date = new Date(),
  recentDays = DOWNGRADE_BANNER_RECENT_DAYS,
): DowngradeCafe[] {
  return choosableCafes(status).filter((c) => {
    if (c.inGrace) return c.needsChoice
    if (c.state !== 'downgraded' || c.stampCards.paused === 0) return false
    const since = c.lastDowngrade?.appliedAt ?? c.graceEndsAt
    if (!since) return true
    const days = manilaDaysUntil(since, now)
    return days === null || -days <= recentDays
  })
}

// --- Copy ---

export function cardCountText(n: number): string {
  return `${n} stamp ${n === 1 ? 'card' : 'cards'}`
}

/** "Keep up to 1 card" / "Keep up to 5 cards" / "Keep every card". */
export function keepLimitText(limit: number | null): string {
  if (limit === null) return 'Keep every card'
  if (limit === 0) return 'No stamp cards on this plan'
  return `Keep up to ${limit} ${limit === 1 ? 'card' : 'cards'}`
}

/** "1 of 1 chosen". */
export function selectionCountText(selected: number, limit: number | null): string {
  return limit === null ? `${selected} chosen` : `${selected} of ${limit} chosen`
}

/** "Grace ends 22 Dec 2026 · 7 days left" (Manila dates). */
export function graceEndText(cafe: Pick<DowngradeCafe, 'inGrace' | 'graceEndsAt'>, now: Date = new Date()): string | null {
  if (!cafe.graceEndsAt) return null
  const date = formatPlanDate(cafe.graceEndsAt)
  if (!date) return null
  if (!cafe.inGrace) return `Plan changed ${date}`
  const days = manilaDaysUntil(cafe.graceEndsAt, now)
  if (days === null || days < 0) return `Grace ends ${date}`
  if (days === 0) return `Grace ends today, ${date}`
  return `Grace ends ${date} · ${days} ${days === 1 ? 'day' : 'days'} left`
}

export function downgradeBannerText(cafe: DowngradeCafe, now: Date = new Date()): string {
  const limit = cafe.stampCards.limit
  if (cafe.inGrace) {
    const date = cafe.graceEndsAt ? formatPlanDate(cafe.graceEndsAt) : ''
    const when = date ? ` on ${date}` : ' soon'
    const keep = limit === null ? '' : ` keeps ${limit === 0 ? 'no stamp cards' : `up to ${cardCountText(limit)}`}`
    return `${cafe.currentTierLabel} ends${when}. ${cafe.targetTierLabel}${keep}, so choose which cards keep running. If you do nothing, the newest cards stay on.`
  }
  const paused = cafe.stampCards.paused
  const since = graceEndText(cafe, now)
  return `${since ? `${since}. ` : ''}${cardCountText(paused)} ${paused === 1 ? 'is' : 'are'} paused by your plan. Stamps and rewards are kept. You can change which cards run.`
}

export function downgradeBannerCta(cafe: Pick<DowngradeCafe, 'inGrace'>): string {
  return cafe.inGrace ? 'Choose cards to keep' : 'Change which cards run'
}

export function cafeDowngradeStateLabel(cafe: Pick<DowngradeCafe, 'inGrace' | 'state'>): string {
  if (cafe.inGrace) return 'Ending soon'
  if (cafe.state === 'downgraded') return 'Plan changed'
  return 'Up to date'
}

/** admin-status modifier. */
export function cafeDowngradeStateTone(cafe: Pick<DowngradeCafe, 'inGrace' | 'state'>): string {
  if (cafe.inGrace) return 'pending'
  if (cafe.state === 'downgraded') return 'ended'
  return 'active'
}

export function downgradeCardStateLabel(state: DowngradeCardState): string {
  if (state === 'scheduled') return 'Scheduled'
  if (state === 'inactive') return 'Paused by plan'
  if (state === 'ended') return 'Ended'
  return 'Live'
}

/** admin-status modifier for a card. */
export function downgradeCardStateTone(state: DowngradeCardState): string {
  if (state === 'scheduled') return 'scheduled'
  if (state === 'inactive') return 'idle'
  if (state === 'ended') return 'ended'
  return 'live'
}

/** What happens to the cafe when the owner saves (or did nothing). */
export function pickerIntroText(cafe: DowngradeCafe): string {
  if (cafe.inGrace) {
    const date = cafe.graceEndsAt ? formatPlanDate(cafe.graceEndsAt) : ''
    return `Nothing changes until ${date || 'grace ends'}. Then ${cafe.targetTierLabel} keeps the cards you choose and pauses the rest. Paused cards keep their stamps and rewards, and upgrading brings them back.`
  }
  return `Your cafe is on ${cafe.targetTierLabel} now. Saving applies right away: chosen cards run, the rest are paused. Paused cards keep their stamps and rewards, and upgrading brings them back.`
}

/** Shared card note (a Chain card on several cafes). */
export function sharedCardNote(card: Pick<DowngradeCard, 'shared' | 'shopCount'>): string | null {
  if (!card.shared) return null
  const others = Math.max(card.shopCount - 1, 1)
  return `Also on ${others} other ${others === 1 ? 'cafe' : 'cafes'}. A card runs or pauses at every cafe it is on, and it uses a slot at each one.`
}

export function pausedCardNote(card: Pick<DowngradeCard, 'state' | 'planInactiveAt'>): string | null {
  if (card.state !== 'inactive' && !card.planInactiveAt) return null
  return 'Paused by plan. Customers keep their stamps and can still use rewards they earned. Choose it to run it again, or upgrade to restore it.'
}

export type CardStampsInfo = { totalStamps?: number | null; holders?: number | null; stampsGiven?: number | null }

/** "Created 3 Dec 2026 · 10 stamps · 34 customers". */
export function cardMetaLine(card: Pick<DowngradeCard, 'createdAt'>, info?: CardStampsInfo | null): string {
  const parts: string[] = []
  if (card.createdAt) {
    const date = formatPlanDate(card.createdAt)
    if (date) parts.push(`Created ${date}`)
  }
  if (info?.totalStamps) parts.push(`${info.totalStamps} stamps`)
  if (typeof info?.holders === 'number') parts.push(`${info.holders} ${info.holders === 1 ? 'customer' : 'customers'}`)
  if (typeof info?.stampsGiven === 'number' && info.stampsGiven > 0) parts.push(`${info.stampsGiven} stamps given`)
  return parts.join(' · ')
}

/** "If you do nothing: Kape Card and Latte Club keep running." */
export function defaultKeepText(cafe: DowngradeCafe): string {
  const byId = new Map(cafe.stampCards.cards.map((c) => [c.id, c.title]))
  const names = cafe.stampCards.defaultKeepIds.map((id) => byId.get(id)).filter((n): n is string => Boolean(n))
  const lead = cafe.inGrace ? 'If you do nothing' : 'With no choice saved'
  if (!names.length) return `${lead}, every card is paused.`
  const list = names.length === 1
    ? names[0]
    : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${lead}, the newest ${names.length === 1 ? 'card keeps' : 'cards keep'} running: ${list}.`
}

// --- Selection ---

/** Start from the saved choice; with none, from the default keep list. Capped to the limit. */
export function initialSelection(cafe: DowngradeCafe): string[] {
  const known = new Set(cafe.stampCards.cards.map((c) => c.id))
  const base = cafe.stampCards.chosenIds.length ? cafe.stampCards.chosenIds : cafe.stampCards.defaultKeepIds
  const out = [...new Set(base)].filter((id) => known.has(id))
  const limit = cafe.stampCards.limit
  return limit === null ? out : out.slice(0, Math.max(limit, 0))
}

export function isAtLimit(selected: readonly string[], limit: number | null): boolean {
  return limit !== null && selected.length >= limit
}

/** Toggle one card. Adding past the limit is refused (`blocked`). */
export function toggleSelection(
  selected: readonly string[],
  id: string,
  limit: number | null,
): { selected: string[]; blocked: boolean } {
  if (selected.includes(id)) return { selected: selected.filter((x) => x !== id), blocked: false }
  if (isAtLimit(selected, limit)) return { selected: [...selected], blocked: true }
  return { selected: [...selected, id], blocked: false }
}

export function limitReachedText(limit: number | null): string | null {
  if (limit === null) return null
  if (limit === 0) return 'This plan has no stamp cards, so every card is paused.'
  return `You chose ${cardCountText(limit)}, the most this plan keeps. Unselect one to pick another.`
}

/**
 * Cards that will run after saving `selected`, same rule as the server:
 * chosen cards first, then the newest other cards that are not paused, up to
 * the limit. An empty selection is the default (newest first).
 */
export function previewKeepIds(cafe: DowngradeCafe, selected: readonly string[]): string[] {
  const cards = [...cafe.stampCards.cards].sort((a, b) =>
    (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id),
  )
  const known = new Set(cards.map((c) => c.id))
  const chosen = [...new Set(selected)].filter((id) => known.has(id))
  const rest = cards.filter((c) => !chosen.includes(c.id) && !c.planInactiveAt && c.state !== 'inactive').map((c) => c.id)
  const all = [...chosen, ...rest]
  const limit = cafe.stampCards.limit
  return limit === null ? all : all.slice(0, Math.max(limit, 0))
}

export function sameSelection(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((id) => set.has(id))
}

/** Toast copy after a save. */
export function saveResultCopy(input: { appliedNow: boolean; usedDefault: boolean; graceEndsAt: string | null }): { title: string; message: string } {
  if (input.appliedNow) {
    return {
      title: input.usedDefault ? 'Default applied' : 'Choice applied',
      message: 'Your stamp cards changed right away. Paused cards keep their stamps and rewards.',
    }
  }
  const date = input.graceEndsAt ? formatPlanDate(input.graceEndsAt) : ''
  return {
    title: input.usedDefault ? 'Using the default' : 'Choice saved',
    message: `Nothing changes until ${date || 'grace ends'}. You can change this until then.`,
  }
}

/** Friendly copy for my_downgrade_status / choose_downgrade_cards errors; server text passes through otherwise. */
export function downgradeErrorCopy(message: string | null | undefined, fallback = 'Could not save your choice. Try again.'): string {
  const m = (message ?? '').trim()
  const lower = m.toLowerCase()
  if (!m) return fallback
  if (
    (lower.includes('choose_downgrade_cards') || lower.includes('my_downgrade_status'))
    && (lower.includes('could not find') || lower.includes('does not exist') || lower.includes('schema cache'))
  ) {
    return 'Choosing cards is not open yet. Try again later, or message the KapeDoko team.'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) return 'You look offline. Check your connection and try again.'
  if (lower.includes('jwt') || lower.includes('sign in')) return 'Sign in again to choose your stamp cards.'
  if (lower.includes('violates') || lower.includes('duplicate key') || lower.includes('syntax')) return fallback
  return m
}
