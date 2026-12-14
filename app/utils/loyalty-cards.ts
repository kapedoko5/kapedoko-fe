import type {
  LoyaltyCardDraft,
  LoyaltyCardField,
  LoyaltyCardPayload,
  LoyaltyCardRow,
  LoyaltyCardState,
  LoyaltyLockedField,
  LoyaltyRewardDraft,
  LoyaltyRewardLike,
  LoyaltyRewardMode,
  LoyaltyRewardPayload,
  LoyaltyShopScope,
} from '../types/loyalty'
import { CAFE_THEME_HEX_RE, cafeThemeContrast } from './cafe-theme'
import { eventWindowError, formatEventWhen } from './events'

export const LOYALTY_NAME_MIN = 2
export const LOYALTY_NAME_MAX = 60
export const LOYALTY_EVENT_MAX = 80
export const LOYALTY_TERMS_MAX = 500
export const LOYALTY_STAMPS_MIN = 2
export const LOYALTY_STAMPS_MAX = 30
export const LOYALTY_PER_VISIT_MIN = 1
export const LOYALTY_PER_VISIT_MAX = 10
export const LOYALTY_GRACE_MAX = 90
export const LOYALTY_REWARD_TITLE_MAX = 60
export const LOYALTY_REWARD_DETAILS_MAX = 280
export const LOYALTY_IMAGE_MAX_BYTES = 4 * 1024 * 1024
/** Credit-card face, width / height. */
export const LOYALTY_CARD_RATIO = 1.586
export const LOYALTY_MIN_CONTRAST = 4.5

export const LOYALTY_DEFAULT_TEXT_HEX = '#FFFFFF'
export const LOYALTY_DEFAULT_ACCENT_HEX = '#D9793B'

/** Migrations, in the order they must be applied. */
export const LOYALTY_SQL_FILES = [
  'db/20261212_loyalty_cards.sql',
  'db/20261212_loyalty_notifications.sql',
  'db/20261212_shop_staff.sql',
  'db/20261213_loyalty_rpcs.sql',
  'db/20261213_loyalty_rpcs_admin.sql',
] as const

/**
 * `loyalty_cards` columns anon / authenticated may select (column grant in
 * db/20261212_loyalty_cards.sql). created_by / updated_by are not granted,
 * so never select('*') on this table.
 */
export const LOYALTY_CARD_COLUMNS = [
  'id',
  'name',
  'event_label',
  'terms',
  'background_key',
  'text_hex',
  'accent_hex',
  'scrim',
  'total_stamps',
  'reward_mode',
  'max_stamps_per_visit',
  'repeatable',
  'voucher_grace_days',
  'starts_at',
  'ends_at',
  'enabled',
  'cancelled_at',
  'created_at',
  'updated_at',
] as const

/** LOYALTY_CARD_COLUMNS as a PostgREST select list. */
export const LOYALTY_CARD_SELECT = LOYALTY_CARD_COLUMNS.join(', ')

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const collapse = (value: string | null | undefined) => (value ?? '').trim().replace(/\s+/g, ' ')

export function loyaltyNameError(value: string): string | null {
  const name = collapse(value)
  if (!name) return 'Name the card.'
  if (name.length < LOYALTY_NAME_MIN) return `Use at least ${LOYALTY_NAME_MIN} characters.`
  if (name.length > LOYALTY_NAME_MAX) return `Keep the name under ${LOYALTY_NAME_MAX} characters.`
  return null
}

function hexError(value: string): string | null {
  return CAFE_THEME_HEX_RE.test(value.trim()) ? null : 'Use a hex color like #D9793B.'
}

function integerRangeError(value: number, min: number, max: number, message: string): string | null {
  return Number.isInteger(value) && value >= min && value <= max ? null : message
}

/**
 * Reward rules, matching loyalty_save_card_core and the commit-time trigger:
 * at least one, one per stamp, each on 1..total; completion = exactly one on the last stamp.
 */
export function loyaltyRewardsError(
  rewards: readonly LoyaltyRewardDraft[],
  totalStamps: number,
  mode: LoyaltyRewardMode,
): string | null {
  if (!rewards.length) return 'Add at least one reward.'
  const seen = new Set<number>()
  for (const reward of rewards) {
    if (!Number.isInteger(reward.atStamp) || reward.atStamp < 1 || reward.atStamp > totalStamps) {
      return `Rewards must sit between stamp 1 and stamp ${totalStamps}.`
    }
    if (seen.has(reward.atStamp)) return 'Only one reward per stamp number.'
    seen.add(reward.atStamp)
    const title = collapse(reward.title)
    if (!title) return 'Give each reward a title.'
    if (title.length > LOYALTY_REWARD_TITLE_MAX) return `Keep reward titles under ${LOYALTY_REWARD_TITLE_MAX} characters.`
    if (reward.details.trim().length > LOYALTY_REWARD_DETAILS_MAX) {
      return `Keep reward details under ${LOYALTY_REWARD_DETAILS_MAX} characters.`
    }
  }
  if (mode === 'completion' && (rewards.length !== 1 || rewards[0]?.atStamp !== totalStamps)) {
    return `A reward-when-full card has exactly one reward, on stamp ${totalStamps}.`
  }
  return null
}

/** Per-field errors for the owner / admin card form (null = fine). New cards must end in the future. */
export function loyaltyCardErrors(
  draft: LoyaltyCardDraft,
  now: Date = new Date(),
): Record<LoyaltyCardField, string | null> {
  const isNew = !draft.id
  const eventLabel = collapse(draft.eventLabel)
  const terms = draft.terms.trim()
  return {
    name: loyaltyNameError(draft.name),
    eventLabel: eventLabel.length <= LOYALTY_EVENT_MAX ? null : `Keep the event under ${LOYALTY_EVENT_MAX} characters.`,
    terms: terms.length <= LOYALTY_TERMS_MAX ? null : `Keep the terms under ${LOYALTY_TERMS_MAX} characters.`,
    textHex: hexError(draft.textHex),
    accentHex: hexError(draft.accentHex),
    totalStamps: integerRangeError(
      draft.totalStamps,
      LOYALTY_STAMPS_MIN,
      LOYALTY_STAMPS_MAX,
      `Use ${LOYALTY_STAMPS_MIN} to ${LOYALTY_STAMPS_MAX} stamps.`,
    ),
    maxStampsPerVisit: integerRangeError(
      draft.maxStampsPerVisit,
      LOYALTY_PER_VISIT_MIN,
      LOYALTY_PER_VISIT_MAX,
      `Allow ${LOYALTY_PER_VISIT_MIN} to ${LOYALTY_PER_VISIT_MAX} stamps per visit.`,
    ),
    voucherGraceDays: integerRangeError(
      draft.voucherGraceDays,
      0,
      LOYALTY_GRACE_MAX,
      `Keep vouchers valid for 0 to ${LOYALTY_GRACE_MAX} days after the card ends.`,
    ),
    window: eventWindowError(draft.startsAt, draft.endsAt, 'card', isNew ? now : undefined),
    rewards: loyaltyRewardsError(draft.rewards, draft.totalStamps, draft.rewardMode),
  }
}

export function loyaltyCardHasErrors(draft: LoyaltyCardDraft, now: Date = new Date()): boolean {
  return Object.values(loyaltyCardErrors(draft, now)).some(Boolean)
}

/** Same derivation as public.loyalty_card_state and eventLifecycle. */
export function loyaltyCardState(
  card: Pick<LoyaltyCardRow, 'enabled' | 'cancelled_at' | 'starts_at' | 'ends_at'>,
  now: Date = new Date(),
): LoyaltyCardState {
  if (card.cancelled_at || card.enabled === false) return 'ended'
  const start = new Date(card.starts_at).getTime()
  const end = new Date(card.ends_at).getTime()
  const at = now.getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'ended'
  if (start <= at && end > at) return 'live'
  if (start > at) return 'scheduled'
  return 'ended'
}

/** "Sat, Dec 12, 9:00 AM – Sun, Jan 10, 9:00 PM" in Asia/Manila. */
export function loyaltyCardWhen(card: Pick<LoyaltyCardRow, 'starts_at' | 'ends_at'>): string {
  return formatEventWhen(card.starts_at, card.ends_at)
}

function sortedRewards<T extends LoyaltyRewardLike>(rewards: readonly T[]): T[] {
  return [...rewards].sort((a, b) => a.at_stamp - b.at_stamp)
}

/** Rewards unlocked by going from `prev` to `next` stamps (prev < at_stamp <= next), lowest first. */
export function rewardsCrossed<T extends LoyaltyRewardLike>(prev: number, next: number, rewards: readonly T[]): T[] {
  if (!(next > prev)) return []
  return sortedRewards(rewards).filter((reward) => reward.at_stamp > prev && reward.at_stamp <= next)
}

/** The next reward still ahead of `stamps`, or null when none is left. */
export function nextReward<T extends LoyaltyRewardLike>(stamps: number, rewards: readonly T[]): T | null {
  return sortedRewards(rewards).find((reward) => reward.at_stamp > stamps) ?? null
}

/**
 * Fields the server freezes once any customer joined. The end date can still
 * move later and cafes can be added, but not removed.
 */
export function lockedFields(hasEnrollments: boolean): LoyaltyLockedField[] {
  return hasEnrollments ? ['totalStamps', 'rewardMode', 'rewardStamps', 'startsAt'] : []
}

export function loyaltyLockedReason(): string {
  return 'Locked because customers already joined this card. You can still change the look, wording, end date (later only), and add cafes.'
}

/** Cafe targeting, mirrors ownerPosterShopIds. 'all' sends every owned cafe (the server re-resolves it). */
export function loyaltyShopIds(input: {
  ownedIds: readonly string[]
  scope: LoyaltyShopScope
  oneId: string
  severalIds: readonly string[]
}): string[] {
  const owned = new Set(input.ownedIds)
  if (input.ownedIds.length === 1) {
    const only = input.ownedIds[0]
    return only && owned.has(only) ? [only] : []
  }
  if (input.scope === 'all') return [...owned]
  if (input.scope === 'one') {
    return owned.has(input.oneId) ? [input.oneId] : []
  }
  return [...new Set(input.severalIds.filter((id) => owned.has(id)))]
}

export function loyaltyCafeError(shopIds: readonly string[]): string | null {
  return shopIds.length ? null : 'Choose at least one cafe.'
}

/** Card background: JPG, PNG, or WebP under 4 MB. */
export function loyaltyFileError(file: File | null, required = false): string | null {
  if (!file) return required ? 'Upload a card image.' : null
  if (!IMAGE_TYPES.has(file.type)) return 'Use a JPG, PNG, or WebP image.'
  if (file.size > LOYALTY_IMAGE_MAX_BYTES) return 'Keep the image under 4 MB.'
  return null
}

/** Warning (not an error) when card text is hard to read on its backdrop. */
export function loyaltyContrastWarning(textHex: string, backdropHex: string): string | null {
  if (!CAFE_THEME_HEX_RE.test(textHex.trim()) || !CAFE_THEME_HEX_RE.test(backdropHex.trim())) return null
  return cafeThemeContrast(textHex, backdropHex) < LOYALTY_MIN_CONTRAST
    ? 'This text color is hard to read on the card. Try a lighter or darker color, or turn on the dark scrim.'
    : null
}

/** Friendly copy when the loyalty migrations are missing; null for other errors. */
export function missingLoyaltySqlCopy(message: string): string | null {
  const missing = /schema cache|does not exist|could not find the function/i.test(message)
  const ours = /loyalty|shop_staff|staff_invite|counter_shops|list_my_wallet|archive_wallet_card/i.test(message)
  if (!missing || !ours) return null
  return `Apply ${LOYALTY_SQL_FILES.join(', ')} in the SQL editor (in that order), then try again.`
}

/** `p_card` for save_owner_loyalty_card / admin_save_loyalty_card. */
export function loyaltyCardPayload(draft: LoyaltyCardDraft): LoyaltyCardPayload {
  const payload: LoyaltyCardPayload = {
    name: collapse(draft.name),
    event_label: collapse(draft.eventLabel) || null,
    terms: draft.terms.trim() || null,
    background_key: draft.backgroundKey?.trim() || null,
    text_hex: draft.textHex.trim().toUpperCase(),
    accent_hex: draft.accentHex.trim().toUpperCase(),
    scrim: draft.scrim,
    total_stamps: draft.totalStamps,
    reward_mode: draft.rewardMode,
    max_stamps_per_visit: draft.maxStampsPerVisit,
    repeatable: draft.repeatable,
    voucher_grace_days: draft.voucherGraceDays,
    starts_at: draft.startsAt,
    ends_at: draft.endsAt,
  }
  if (draft.id) payload.id = draft.id
  return payload
}

/** `p_rewards`, sorted by stamp. */
export function loyaltyRewardsPayload(rewards: readonly LoyaltyRewardDraft[]): LoyaltyRewardPayload[] {
  return [...rewards]
    .sort((a, b) => a.atStamp - b.atStamp)
    .map((reward) => ({
      at_stamp: reward.atStamp,
      title: collapse(reward.title),
      details: reward.details.trim() || null,
    }))
}
