import type { LoyaltyRewardLike, LoyaltyStampSlot } from '../types/loyalty'
import { LOYALTY_CARD_RATIO } from './loyalty-cards'

/** Visible top strip of each stacked card (name, cafe, 4/10), like Apple Wallet. */
export const WALLET_PEEK_MAX = 56
/** Never squeeze a strip below one line of text plus padding. */
export const WALLET_PEEK_MIN = 28
/** Strip of each card left in the pile while another card is open. */
export const WALLET_PILE_STRIP = 10
export const STAMP_GRID_PER_ROW = 5

export type WalletStackLayout = {
  cardHeight: number
  /** Strip height between stacked cards. */
  peek: number
  /** Top offset of each card, index 0 at the top. */
  offsets: number[]
  /** Total height the closed stack needs. */
  height: number
}

export type WalletOpenLayout = {
  cardHeight: number
  /** Top offset of each card while `openIndex` is lifted to the top. */
  offsets: number[]
  height: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const safeCount = (count: number) => (Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0)
const safeSize = (value: number) => (Number.isFinite(value) ? Math.max(0, value) : 0)

export function walletCardHeight(cardWidth: number): number {
  return Math.round(safeSize(cardWidth) / LOYALTY_CARD_RATIO)
}

/**
 * Closed stack. Strips shrink (down to WALLET_PEEK_MIN) so the whole stack fits the
 * viewport when it can; past that the stack scrolls.
 */
export function walletStackLayout(input: {
  count: number
  viewportHeight: number
  cardWidth: number
}): WalletStackLayout {
  const count = safeCount(input.count)
  const cardHeight = walletCardHeight(input.cardWidth)
  if (count === 0) return { cardHeight, peek: 0, offsets: [], height: 0 }
  if (count === 1) return { cardHeight, peek: 0, offsets: [0], height: cardHeight }
  const room = safeSize(input.viewportHeight) - cardHeight
  const peek = clamp(Math.floor(room / (count - 1)), WALLET_PEEK_MIN, WALLET_PEEK_MAX)
  const offsets = Array.from({ length: count }, (_, index) => index * peek)
  return { cardHeight, peek, offsets, height: (count - 1) * peek + cardHeight }
}

/**
 * One card lifted to the top; the rest keep their order in a compact pile at the
 * bottom of the viewport (or right under the open card on short screens).
 */
export function walletOpenLayout(input: {
  count: number
  openIndex: number
  viewportHeight: number
  cardWidth: number
}): WalletOpenLayout {
  const count = safeCount(input.count)
  const cardHeight = walletCardHeight(input.cardWidth)
  if (count === 0) return { cardHeight, offsets: [], height: 0 }
  const openIndex = clamp(Math.floor(input.openIndex), 0, count - 1)
  const pileCount = count - 1
  const pileHeight = pileCount > 0 ? (pileCount - 1) * WALLET_PILE_STRIP + WALLET_PEEK_MIN : 0
  const pileTop = Math.max(cardHeight + WALLET_PILE_STRIP, safeSize(input.viewportHeight) - pileHeight)
  const offsets: number[] = []
  let pileSlot = 0
  for (let index = 0; index < count; index += 1) {
    if (index === openIndex) {
      offsets.push(0)
    } else {
      offsets.push(pileTop + pileSlot * WALLET_PILE_STRIP)
      pileSlot += 1
    }
  }
  const height = pileCount > 0 ? pileTop + pileHeight : cardHeight
  return { cardHeight, offsets, height }
}

/**
 * Stamp grid rows, five per row. Slot N is filled when N <= stamps; a reward on
 * stamp N marks the slot with its title.
 */
export function stampGridRows(
  totalStamps: number,
  stamps: number,
  rewards: readonly LoyaltyRewardLike[],
  perRow = STAMP_GRID_PER_ROW,
): LoyaltyStampSlot[][] {
  const total = safeCount(totalStamps)
  const filled = clamp(safeCount(stamps), 0, total)
  const width = Math.max(1, safeCount(perRow))
  const milestones = new Map<number, string>()
  for (const reward of rewards) {
    if (!milestones.has(reward.at_stamp)) milestones.set(reward.at_stamp, reward.title)
  }
  const rows: LoyaltyStampSlot[][] = []
  for (let index = 1; index <= total; index += 1) {
    if ((index - 1) % width === 0) rows.push([])
    rows[rows.length - 1]!.push({
      index,
      filled: index <= filled,
      milestone: milestones.get(index) ?? null,
    })
  }
  return rows
}

/** "4 of 10" for screen readers and the stack strip label `4/10`. */
export function stampProgressLabel(stamps: number, totalStamps: number): string {
  const total = safeCount(totalStamps)
  return `${clamp(safeCount(stamps), 0, total)} of ${total}`
}
