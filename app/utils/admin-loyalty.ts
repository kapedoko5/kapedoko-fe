import type {
  AdminLoyaltyCard,
  AdminLoyaltyImpact,
  AdminLoyaltyStatus,
  AdminLoyaltyVoucher,
} from '../types/admin'
import type {
  LoyaltyCardDraft,
  LoyaltyCardRow,
  LoyaltyEnrollmentStatus,
  LoyaltyStampEventKind,
  LoyaltyWalletVoucherStatus,
} from '../types/loyalty'
import type { ShopRow } from '../types/shop'
import { cafePickerOptions, type AdminPickerOption } from './admin-picker'
import { isShopId } from './approved-shops'
import { loyaltyCardState } from './loyalty-cards'

/** Admin stamp-card copy and pure helpers. Data access lives in useAdminLoyalty. */

/** What AdminLoyaltyCardForm emits; maps onto admin_save_loyalty_card. */
export type AdminLoyaltyFormSubmit = {
  draft: LoyaltyCardDraft
  shopIds: string[]
  enabled: boolean
  /** p_force: lift the lock rule for this save. */
  force: boolean
  backgroundFile: File | null
}

export const ADMIN_LOYALTY_STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'ended', label: 'Ended' },
  { id: 'disabled', label: 'Disabled' },
] as const

export type AdminLoyaltyStatusFilter = (typeof ADMIN_LOYALTY_STATUS_FILTERS)[number]['id']

export const ADMIN_LOYALTY_TABS = [
  { id: 'details', label: 'Details' },
  { id: 'customers', label: 'Customers' },
  { id: 'vouchers', label: 'Vouchers' },
  { id: 'ledger', label: 'Ledger' },
] as const

export type AdminLoyaltyTab = (typeof ADMIN_LOYALTY_TABS)[number]['id']

export const ADMIN_ADJUST_MAX = 30
export const ADMIN_REASON_MIN = 3
export const ADMIN_REASON_MAX = 280

/**
 * Ended wins (cancelled or past its window), then a switched-off card is
 * `disabled`, else live / scheduled from the window.
 */
export function adminLoyaltyStatus(
  card: Pick<LoyaltyCardRow, 'enabled' | 'cancelled_at' | 'starts_at' | 'ends_at'>,
  now: Date = new Date(),
): AdminLoyaltyStatus {
  if (card.cancelled_at) return 'ended'
  const windowState = loyaltyCardState({ ...card, enabled: true }, now)
  if (windowState === 'ended') return 'ended'
  if (!card.enabled) return 'disabled'
  return windowState
}

export function adminLoyaltyStatusLabel(status: AdminLoyaltyStatus): string {
  if (status === 'live') return 'Live'
  if (status === 'scheduled') return 'Scheduled'
  if (status === 'disabled') return 'Disabled'
  return 'Ended'
}

/** Search (name / event / cafe names), status chip, and one-cafe filter. */
export function filterAdminLoyaltyCards(
  cards: readonly AdminLoyaltyCard[],
  input: {
    query: string
    status: AdminLoyaltyStatusFilter
    shopId: string
    shopName: (id: string) => string
    now?: Date
  },
): AdminLoyaltyCard[] {
  const now = input.now ?? new Date()
  const terms = input.query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return cards.filter((card) => {
    if (input.status !== 'all' && adminLoyaltyStatus(card, now) !== input.status) return false
    if (input.shopId && !card.shop_ids.includes(input.shopId)) return false
    if (!terms.length) return true
    const haystack = [card.name, card.event_label ?? '', ...card.shop_ids.map(input.shopName)]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
}

/** "Kape Uno", "Kape Uno + 2 more", or "No cafes". */
export function adminLoyaltyCafeCopy(names: readonly string[]): string {
  const clean = names.map((name) => name.trim()).filter(Boolean)
  if (!clean.length) return 'No cafes'
  if (clean.length === 1) return clean[0]!
  return `${clean[0]} + ${clean.length - 1} more`
}

/** Form draft for an admin edit (owners use loyaltyDraftFromCard on their RPC shape). */
export function adminLoyaltyDraft(card: AdminLoyaltyCard): LoyaltyCardDraft {
  return {
    id: card.id,
    name: card.name,
    eventLabel: card.event_label ?? '',
    terms: card.terms ?? '',
    backgroundKey: card.background_key,
    textHex: card.text_hex,
    accentHex: card.accent_hex,
    scrim: card.scrim,
    totalStamps: card.total_stamps,
    rewardMode: card.reward_mode,
    maxStampsPerVisit: card.max_stamps_per_visit,
    repeatable: card.repeatable,
    voucherGraceDays: card.voucher_grace_days,
    startsAt: card.starts_at,
    endsAt: card.ends_at,
    rewards: [...card.rewards]
      .sort((a, b) => a.at_stamp - b.at_stamp)
      .map((reward) => ({ atStamp: reward.at_stamp, title: reward.title, details: reward.details ?? '' })),
  }
}

/**
 * Columns for ending a card now with a direct admin update (audited by
 * loyalty_admin_direct_audit). Same effect as end_owner_loyalty_card, except a
 * scheduled card keeps its dates: cancelled_at alone ends it, and moving the
 * start would trip the lock rule.
 */
export function adminEndCardPatch(
  card: Pick<LoyaltyCardRow, 'starts_at' | 'ends_at'>,
  now: Date = new Date(),
): { cancelled_at: string; enabled: false; ends_at?: string } {
  const at = now.toISOString()
  const start = new Date(card.starts_at).getTime()
  const end = new Date(card.ends_at).getTime()
  const live = Number.isFinite(start) && Number.isFinite(end) && start < now.getTime() && end > now.getTime()
  return live ? { cancelled_at: at, enabled: false, ends_at: at } : { cancelled_at: at, enabled: false }
}

export function adminEndCardMessage(customers: number): string {
  const who = customers === 1 ? '1 customer keeps' : `${customers} customers keep`
  return customers > 0
    ? `It stops taking stamps now and leaves cafe pages. ${who} rewards already unlocked until they expire. You can turn it back on from Details.`
    : 'It stops taking stamps now and leaves cafe pages. You can turn it back on from Details.'
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** Body of the hard-delete confirm. */
export function adminDeleteCardMessage(impact: AdminLoyaltyImpact): string {
  if (impact.enrollments === 0) {
    return 'No customer has added this card yet. The design, rewards, and cafe list are removed for good.'
  }
  const vouchers = impact.openVouchers > 0
    ? ` ${plural(impact.openVouchers, 'unused reward voucher stops', 'unused reward vouchers stop')} working.`
    : ''
  return `${plural(impact.customers, 'customer loses', 'customers lose')} their progress (${plural(impact.enrollments, 'card', 'cards')} in wallets, with the stamp ledger).${vouchers} This cannot be undone. To keep the history, end the card instead.`
}

/** Mirrors admin_adjust_stamps' checks so the dialog can explain before the round trip. */
export function adminAdjustError(input: {
  delta: number
  note: string
  stamps: number
  totalStamps: number
}): string | null {
  const { delta, stamps, totalStamps } = input
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > ADMIN_ADJUST_MAX) {
    return `Adjust by 1 to ${ADMIN_ADJUST_MAX} stamps, up or down.`
  }
  if (stamps + delta < 0 || stamps + delta > totalStamps) {
    return `Stamps must stay between 0 and ${totalStamps}.`
  }
  return adminReasonError(input.note)
}

export function adminReasonError(value: string): string | null {
  const reason = value.trim().replace(/\s+/g, ' ')
  if (reason.length < ADMIN_REASON_MIN || reason.length > ADMIN_REASON_MAX) {
    return `Add a reason of ${ADMIN_REASON_MIN} to ${ADMIN_REASON_MAX} characters.`
  }
  return null
}

/** Issued vouchers past their expiry read as expired (the row still says issued). */
export function adminVoucherStatus(
  voucher: Pick<AdminLoyaltyVoucher, 'status' | 'expires_at'>,
  now: Date = new Date(),
): LoyaltyWalletVoucherStatus {
  if (voucher.status !== 'issued') return voucher.status
  const expires = new Date(voucher.expires_at).getTime()
  return Number.isFinite(expires) && expires <= now.getTime() ? 'expired' : 'issued'
}

export function adminVoucherStatusLabel(status: LoyaltyWalletVoucherStatus): string {
  if (status === 'issued') return 'Open'
  if (status === 'redeemed') return 'Redeemed'
  if (status === 'void') return 'Void'
  return 'Expired'
}

/** admin-status--* modifier for a voucher. */
export function adminVoucherStatusTone(status: LoyaltyWalletVoucherStatus): string {
  if (status === 'issued') return 'live'
  if (status === 'redeemed') return 'approved'
  if (status === 'void') return 'disabled'
  return 'ended'
}

export function adminEnrollmentStatusTone(status: LoyaltyEnrollmentStatus): string {
  if (status === 'active') return 'active'
  if (status === 'completed') return 'approved'
  return 'ended'
}

export function adminLedgerKindLabel(kind: LoyaltyStampEventKind): string {
  if (kind === 'stamp') return 'Stamp'
  if (kind === 'undo') return 'Undo'
  return 'Admin fix'
}

/** "+3" / "-1". */
export function adminSignedDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : String(delta)
}

export function stampCardIdFromRoute(path: string, param?: unknown): string {
  const fromParam = typeof param === 'string'
    ? param
    : Array.isArray(param)
      ? String(param[0] || '')
      : ''
  if (isShopId(fromParam)) return fromParam.trim()
  const match = `${fromParam} ${path}`.match(/\/stamp-cards\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)
  return match?.[1] && isShopId(match[1]) ? match[1] : ''
}

export function adminForceWarning(customers: number): string {
  const who = customers === 1 ? '1 customer already holds' : `${customers} customers already hold`
  return `${who} this card. Forcing lets you change the stamp count, reward type, reward positions, start date, and remove cafes. Their stamps and any vouchers already issued stay as they are, so check the rewards still line up.`
}

export function adminRemoveStaffMessage(): string {
  return 'They stop being able to add stamps or redeem rewards at this cafe right away. The cafe owner can invite them again.'
}

/** Display name for a profile row, never an email. */
export function adminPersonName(displayName: string | null | undefined): string {
  const name = (displayName ?? '').trim().replace(/\s+/g, ' ')
  if (!name || name.includes('@')) return 'KapéDoko user'
  return name
}

/**
 * Picker options: every approved cafe, plus cafes already on the card even if
 * they are no longer approved (the RPC lets those stay).
 */
export function adminLoyaltyCafeOptions(
  shops: readonly Pick<ShopRow, 'id' | 'name' | 'address' | 'status'>[],
  keepIds: readonly string[] = [],
): AdminPickerOption[] {
  const keep = new Set(keepIds)
  const base = cafePickerOptions(shops.filter((shop) => shop.status === 'approved'))
  const extra = shops
    .filter((shop) => shop.status !== 'approved' && keep.has(shop.id))
    .map((shop) => ({ id: shop.id, title: shop.name, subtitle: `Not live (${shop.status}). Stays on this card.` }))
  return [...base, ...extra]
}
