import type {
  LoyaltyCardJson,
  LoyaltyCardRow,
  LoyaltyReward,
  LoyaltyWalletItem,
  LoyaltyWalletVoucher,
} from '../types/loyalty'
import { loyaltyCardState } from './loyalty-cards'
import { loyaltyCafeLine, type LoyaltyCardView } from './loyalty-face'
import { WALLET_PILE_STRIP } from './loyalty-wallet'

/**
 * Customer-side helpers for the wallet page, the cafe "Stamp card" section and the
 * Profile block. Pure, so they run under bun:test.
 */

const MANILA_TZ = 'Asia/Manila'

export type WalletVoucherState = 'ready' | 'redeemed' | 'expired' | 'void'

export type WalletSplit = {
  /** Cards in the stack: active copies, plus finished copies that still hold a usable voucher. */
  stack: LoyaltyWalletItem[]
  /** Completed or expired copies with nothing left to use. */
  past: LoyaltyWalletItem[]
}

/** A live card as the public cafe read returns it (rewards sorted). */
export type CafeLoyaltyCard = {
  card: LoyaltyCardJson
  rewards: LoyaltyReward[]
}

/** Row shape of the public `loyalty_cards` read with embedded rewards. */
export type CafeLoyaltyCardRow = Omit<LoyaltyCardRow, 'created_by' | 'updated_by'> & {
  loyalty_rewards?: LoyaltyReward[] | null
}

const time = (iso: string | null | undefined) => {
  const value = iso ? new Date(iso).getTime() : Number.NaN
  return Number.isFinite(value) ? value : Number.NaN
}

/** What a voucher ticket shows. Issued vouchers past `expires_at` read as expired even before a refetch. */
export function voucherTicketState(voucher: Pick<LoyaltyWalletVoucher, 'status' | 'token' | 'expires_at'>, now: Date = new Date()): WalletVoucherState {
  if (voucher.status === 'redeemed') return 'redeemed'
  if (voucher.status === 'void') return 'void'
  if (voucher.status === 'expired') return 'expired'
  const expires = time(voucher.expires_at)
  if (!voucher.token || !Number.isFinite(expires) || expires <= now.getTime()) return 'expired'
  return 'ready'
}

export function isVoucherUsable(voucher: LoyaltyWalletVoucher, now: Date = new Date()): boolean {
  return voucherTicketState(voucher, now) === 'ready'
}

function hasUsableVoucher(item: LoyaltyWalletItem, now: Date): boolean {
  return item.vouchers.some((voucher) => isVoucherUsable(voucher, now))
}

/**
 * Stack vs "Past cards". An active copy stays in the stack unless its card ended and
 * nothing is left to redeem. A finished copy (e.g. the cycle a repeatable card just
 * completed) joins the stack only while it holds a usable voucher and no active copy
 * of the same card is there to show it.
 */
export function walletSplit(items: readonly LoyaltyWalletItem[], now: Date = new Date()): WalletSplit {
  const stack: LoyaltyWalletItem[] = []
  const past: LoyaltyWalletItem[] = []
  const usableByCard = new Set<string>()
  for (const item of items) {
    if (hasUsableVoucher(item, now)) usableByCard.add(item.card.id)
  }
  const activeCards = new Set<string>()
  for (const item of items) {
    if (item.enrollment.archived_at) continue
    if (item.enrollment.status !== 'active') continue
    if (item.card.state === 'ended' && !usableByCard.has(item.card.id)) continue
    activeCards.add(item.card.id)
  }
  const shownFinished = new Set<string>()
  for (const item of items) {
    if (item.enrollment.archived_at) continue
    const active = item.enrollment.status === 'active'
    if (active && activeCards.has(item.card.id)) {
      stack.push(item)
      continue
    }
    if (!active && !activeCards.has(item.card.id) && !shownFinished.has(item.card.id) && hasUsableVoucher(item, now)) {
      shownFinished.add(item.card.id)
      stack.push(item)
      continue
    }
    past.push(item)
  }
  return { stack, past }
}

/**
 * Vouchers shown with a stacked card: its own, plus usable vouchers left on earlier
 * cycles of the same card. Ready first, then by stamp number, newest cycle first.
 */
export function walletCardVouchers(
  items: readonly LoyaltyWalletItem[],
  item: LoyaltyWalletItem,
  now: Date = new Date(),
): LoyaltyWalletVoucher[] {
  const seen = new Set<string>()
  const out: LoyaltyWalletVoucher[] = []
  const add = (voucher: LoyaltyWalletVoucher) => {
    if (seen.has(voucher.id) || voucher.status === 'void') return
    seen.add(voucher.id)
    out.push(voucher)
  }
  item.vouchers.forEach(add)
  for (const other of items) {
    if (other === item || other.card.id !== item.card.id) continue
    other.vouchers.filter((voucher) => isVoucherUsable(voucher, now)).forEach(add)
  }
  const rank = (voucher: LoyaltyWalletVoucher) => (isVoucherUsable(voucher, now) ? 0 : 1)
  return out.sort((a, b) => rank(a) - rank(b) || time(b.issued_at) - time(a.issued_at) || a.at_stamp - b.at_stamp)
}

/** Cards the Profile block counts: what sits in the stack. */
export function walletActiveCount(items: readonly LoyaltyWalletItem[], now: Date = new Date()): number {
  return walletSplit(items, now).stack.length
}

/** The customer's active copy of a card, if any (archived copies count: joining again un-archives). */
export function walletItemForCard(items: readonly LoyaltyWalletItem[], cardId: string): LoyaltyWalletItem | null {
  return items.find((item) => item.card.id === cardId && item.enrollment.status === 'active') ?? null
}

/** Stamp counts by enrollment id, to diff against the next fetch. */
export function walletStampSnapshot(items: readonly LoyaltyWalletItem[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const item of items) out[item.enrollment.id] = item.enrollment.stamps
  return out
}

/**
 * New stamps per enrollment since `previous` (only rises; a first load has no previous
 * and returns nothing). A copy that filled up and rolled to a new cycle counts the
 * stamps that completed it.
 */
export function walletStampGains(
  previous: Record<string, number> | null,
  items: readonly LoyaltyWalletItem[],
): Record<string, number> {
  if (!previous) return {}
  const gains: Record<string, number> = {}
  for (const item of items) {
    const before = previous[item.enrollment.id]
    if (before === undefined) continue
    const delta = item.enrollment.stamps - before
    if (delta > 0) gains[item.enrollment.id] = delta
  }
  return gains
}

/**
 * Card offsets while one card is open, with the pile pushed down so it clears the
 * open card plus whatever sits under it (flip control, vouchers). `layoutOffsets` come
 * from walletOpenLayout.
 */
export function walletOpenOffsets(input: {
  layoutOffsets: readonly number[]
  openIndex: number
  /** Lowest y the first pile card may start at. */
  minPileTop: number
}): { offsets: number[]; height: number } {
  const { layoutOffsets, openIndex } = input
  const pile = layoutOffsets.filter((_, index) => index !== openIndex)
  if (!pile.length) return { offsets: layoutOffsets.map(() => 0), height: Math.max(0, input.minPileTop) }
  const first = Math.min(...pile)
  const shift = Math.max(0, Math.ceil(input.minPileTop - first))
  const offsets = layoutOffsets.map((offset, index) => (index === openIndex ? 0 : offset + shift))
  const last = Math.max(...offsets.filter((_, index) => index !== openIndex))
  return { offsets, height: last + WALLET_PILE_STRIP * 3 }
}

/** "Jan 10, 2027" in Manila time, or '' for a bad date. */
export function formatWalletDate(iso: string | null | undefined): string {
  const value = time(iso)
  if (!Number.isFinite(value)) return ''
  return new Intl.DateTimeFormat('en-US', {
    timeZone: MANILA_TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
}

/** Status line under a voucher ticket. */
export function voucherStatusLine(voucher: LoyaltyWalletVoucher, now: Date = new Date()): string {
  const state = voucherTicketState(voucher, now)
  if (state === 'redeemed') {
    return ['Redeemed', formatWalletDate(voucher.redeemed_at), voucher.redeemed_shop_name]
      .filter(Boolean)
      .join(' · ')
  }
  if (state === 'expired') return ['Expired', formatWalletDate(voucher.expires_at)].filter(Boolean).join(' · ')
  if (state === 'void') return 'No longer valid'
  const date = formatWalletDate(voucher.expires_at)
  return date ? `Use by ${date}` : 'Ready to use'
}

/** Face + back view of a wallet copy, for LoyaltyCardFace / LoyaltyCardBack. */
export function walletCardView(item: LoyaltyWalletItem): LoyaltyCardView {
  const names = item.shops.map((shop) => shop.name)
  return {
    name: item.card.name,
    eventLabel: item.card.event_label,
    backgroundKey: item.card.background_key,
    textHex: item.card.text_hex,
    accentHex: item.card.accent_hex,
    scrim: item.card.scrim,
    stamps: item.enrollment.stamps,
    totalStamps: item.card.total_stamps,
    cafeName: loyaltyCafeLine(names),
    cafeLogoKey: item.shops.length === 1 ? item.shops[0]?.logo_object_key ?? null : null,
    rewards: [...item.rewards].sort((a, b) => a.at_stamp - b.at_stamp),
    startsAt: item.card.starts_at,
    endsAt: item.card.ends_at,
    terms: item.card.terms,
    cafeNames: names,
    repeatable: item.card.repeatable,
  }
}

/** Past-card status line: "Finished Jan 3, 2027" / "Ended". */
export function walletPastLine(item: LoyaltyWalletItem): string {
  if (item.enrollment.status === 'completed') {
    const date = formatWalletDate(item.enrollment.completed_at)
    return date ? `Finished ${date}` : 'Finished'
  }
  const date = formatWalletDate(item.card.ends_at)
  return date ? `Ended ${date}` : 'Ended'
}

/**
 * Public read of a cafe's cards → live cards only (owners and admins can also read
 * their non-live cards through RLS), earliest-ending first, rewards sorted.
 */
export function cafeLoyaltyCards(rows: readonly CafeLoyaltyCardRow[] | null | undefined, now: Date = new Date()): CafeLoyaltyCard[] {
  if (!Array.isArray(rows)) return []
  return rows
    .filter((row) => row && typeof row.id === 'string')
    .map((row) => {
      const { loyalty_rewards: rewards, ...card } = row
      return {
        card: { ...card, state: loyaltyCardState(card, now) } as LoyaltyCardJson,
        rewards: [...(rewards ?? [])].sort((a, b) => a.at_stamp - b.at_stamp),
      }
    })
    .filter((entry) => entry.card.state === 'live')
    .sort((a, b) => time(a.card.ends_at) - time(b.card.ends_at) || a.card.name.localeCompare(b.card.name))
}

/** "Free pastry at 5 · Free coffee at 10" (first three, then "+N more"). */
export function cafeRewardsSummary(rewards: readonly Pick<LoyaltyReward, 'at_stamp' | 'title'>[], max = 3): string {
  const sorted = [...rewards].sort((a, b) => a.at_stamp - b.at_stamp)
  const shown = sorted.slice(0, Math.max(1, max)).map((reward) => `${reward.title} at ${reward.at_stamp}`)
  const extra = sorted.length - shown.length
  if (extra > 0) shown.push(`+${extra} more`)
  return shown.join(' · ')
}

/** Login return path for the cafe section: stay on the page when it is the cafe's own route. */
export function cafeLoyaltyReturnPath(currentPath: string, cafeId: string): string {
  const path = currentPath.split(/[?#]/)[0] ?? ''
  return path.includes(cafeId) ? currentPath : `/app/cafes/${encodeURIComponent(cafeId)}`
}
