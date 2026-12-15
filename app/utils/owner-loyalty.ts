import type {
  LoyaltyCardDraft,
  LoyaltyCardState,
  LoyaltyRewardDraft,
  LoyaltyRewardMode,
  LoyaltyShopScope,
  OwnerLoyaltyCard,
  StaffInviteState,
} from '../types/loyalty'
import { isShopId } from './approved-shops'
import { LOYALTY_DEFAULT_ACCENT_HEX, LOYALTY_DEFAULT_TEXT_HEX, LOYALTY_STAMPS_MAX, LOYALTY_STAMPS_MIN } from './loyalty-cards'

/** Owner desk copy and draft plumbing for stamp cards and counter staff. */

export const OWNER_LOYALTY_STEPS = [
  { id: 'design', label: 'Design' },
  { id: 'details', label: 'Details' },
  { id: 'rules', label: 'Rules' },
  { id: 'cafes', label: 'Cafes' },
] as const

export type OwnerLoyaltyStep = (typeof OWNER_LOYALTY_STEPS)[number]['id']

/** What OwnerLoyaltyCardForm emits on submit. */
export type OwnerLoyaltyFormSubmit = {
  draft: LoyaltyCardDraft
  shopIds: string[]
  allCafes: boolean
  backgroundFile: File | null
}

const DAY_MS = 86_400_000

/** A fresh card: starts at the next whole hour, runs 90 days, 10 stamps, free drink when full. */
export function newLoyaltyDraft(now: Date = new Date()): LoyaltyCardDraft {
  const start = new Date(now.getTime())
  start.setMinutes(0, 0, 0)
  start.setTime(start.getTime() + 3_600_000)
  const end = new Date(start.getTime() + 90 * DAY_MS)
  return {
    id: null,
    name: '',
    eventLabel: '',
    terms: '',
    backgroundKey: null,
    textHex: LOYALTY_DEFAULT_TEXT_HEX,
    accentHex: LOYALTY_DEFAULT_ACCENT_HEX,
    scrim: true,
    totalStamps: 10,
    rewardMode: 'completion',
    maxStampsPerVisit: 3,
    repeatable: true,
    voucherGraceDays: 14,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    rewards: [{ atStamp: 10, title: '', details: '' }],
  }
}

export function loyaltyDraftFromCard(card: OwnerLoyaltyCard): LoyaltyCardDraft {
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
 * Keep the rewards consistent with the mode and stamp count:
 * completion = exactly one reward on the last stamp (keeps the first title);
 * milestones = drop rewards past the last stamp, at least one left.
 */
export function syncLoyaltyRewards(
  rewards: readonly LoyaltyRewardDraft[],
  totalStamps: number,
  mode: LoyaltyRewardMode,
): LoyaltyRewardDraft[] {
  const total = Math.min(LOYALTY_STAMPS_MAX, Math.max(LOYALTY_STAMPS_MIN, Math.floor(totalStamps) || LOYALTY_STAMPS_MIN))
  const sorted = [...rewards].sort((a, b) => a.atStamp - b.atStamp)
  if (mode === 'completion') {
    const keep = sorted.find((reward) => reward.atStamp === total) ?? sorted[sorted.length - 1]
    return [{ atStamp: total, title: keep?.title ?? '', details: keep?.details ?? '' }]
  }
  const inside = sorted.filter((reward) => reward.atStamp >= 1 && reward.atStamp <= total)
  return inside.length ? inside : [{ atStamp: total, title: sorted[0]?.title ?? '', details: sorted[0]?.details ?? '' }]
}

/** Stamp numbers still free for a new milestone reward. */
export function openRewardStamps(rewards: readonly LoyaltyRewardDraft[], totalStamps: number): number[] {
  const taken = new Set(rewards.map((reward) => reward.atStamp))
  const total = Math.max(0, Math.floor(totalStamps) || 0)
  return Array.from({ length: total }, (_, index) => index + 1).filter((stamp) => !taken.has(stamp))
}

/** Locked cards may only push the end date later. */
export function loyaltyEndsEarlierError(originalEndsAt: string | null, nextEndsAt: string, locked: boolean): string | null {
  if (!locked || !originalEndsAt) return null
  const before = new Date(originalEndsAt).getTime()
  const after = new Date(nextEndsAt).getTime()
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null
  return after < before ? 'Customers already joined, so the end date can only move later.' : null
}

/** Which scope control to preselect when editing a card. */
export function loyaltyScopeForCard(ownedIds: readonly string[], cardShopIds: readonly string[]): LoyaltyShopScope {
  if (ownedIds.length <= 1) return 'one'
  const owned = new Set(ownedIds)
  const mine = [...new Set(cardShopIds.filter((id) => owned.has(id)))]
  if (mine.length === ownedIds.length) return 'all'
  if (mine.length === 1) return 'one'
  return 'several'
}

export function loyaltyStateLabel(state: LoyaltyCardState): string {
  if (state === 'live') return 'Live'
  if (state === 'scheduled') return 'Scheduled'
  if (state === 'inactive') return 'Paused by plan'
  return 'Ended'
}

export function staffInviteStateLabel(state: StaffInviteState): string {
  if (state === 'open') return 'Open'
  if (state === 'used') return 'Used'
  if (state === 'expired') return 'Expired'
  return 'Revoked'
}

/** In-app path a new staff member opens while signed in. */
export function staffInvitePath(token: string): string {
  return `/app/counter/join/${encodeURIComponent(token.trim())}`
}

/** Full invite link: `<origin>/app/counter/join/<token>`. */
export function staffInviteUrl(origin: string, token: string): string {
  const base = origin.trim().replace(/\/+$/, '')
  return `${base}${staffInvitePath(token)}`
}

/** Web pages share their own origin; native shells (capacitor://, https://localhost) share the public site. */
export function staffInviteOrigin(locationOrigin: string | null | undefined, siteUrl: string, native = false): string {
  const origin = (locationOrigin ?? '').trim()
  return !native && /^https?:\/\//i.test(origin) ? origin : siteUrl
}

export function ownerStampCardEditPath(cardId: string): string {
  return isShopId(cardId) ? `/owner/stamp-cards/${cardId}` : '/owner/stamp-cards'
}

export function ownerStampCardsLede(): string {
  return 'Design a stamp card for one cafe or all of them. Customers add it to their wallet, and your counter stamps it.'
}

export function ownerStampCardsEmptyCopy(): string {
  return 'No stamp cards yet. Make one, then invite your counter staff so they can add stamps.'
}

export function ownerStampCardsNoCafesCopy(): string {
  return 'Stamp cards need an approved cafe you manage. Once a claim is verified and the cafe is live, come back here.'
}

export function ownerEndCardTitle(name: string): string {
  return `End ${name.trim() || 'this stamp card'}?`
}

export function ownerEndCardMessage(holders: number): string {
  const who = holders === 1 ? '1 customer keeps' : `${holders} customers keep`
  return holders > 0
    ? `The card stops taking stamps now and no one new can add it. ${who} any rewards already unlocked until they expire. This cannot be undone.`
    : 'The card stops taking stamps now and no one new can add it. This cannot be undone.'
}

export function ownerStaffLede(): string {
  return 'Invite the people at your counter. They open the link while signed in, then they can add stamps and redeem rewards at the cafes you chose.'
}

export function ownerRemoveStaffTitle(name: string, cafe: string): string {
  return `Remove ${name.trim() || 'this person'} from ${cafe.trim() || 'this cafe'}?`
}

export function ownerRemoveStaffMessage(): string {
  return 'They stop being able to add stamps or redeem rewards there right away. You can invite them again later.'
}
