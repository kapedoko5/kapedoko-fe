import type {
  CounterCardLookup,
  CounterCardReason,
  CounterShop,
  CounterVoucherReason,
  LoyaltyNextReward,
  LoyaltyStampResult,
} from '../types/loyalty'
import { missingLoyaltySqlCopy } from './loyalty-cards'
import { LOYALTY_CODE_LENGTH, formatShortCode, isLoyaltyToken, parseLoyaltyQr } from './loyalty-qr'

/**
 * Cafe counter (cashier) copy and pure logic. The RPCs live in
 * db/20261213_loyalty_rpcs.sql; this file only shapes what the cashier sees.
 */

export const COUNTER_PATH = '/app/counter'
export const COUNTER_SHOP_STORAGE_KEY = 'kapedoko-counter-shop'
/** Server-side window for Undo (undo_loyalty_stamps). */
export const COUNTER_UNDO_MS = 2 * 60 * 1000
/** Server flags a card stamped within this window (lookup_loyalty_qr). */
export const COUNTER_RECENT_MS = 10 * 60 * 1000
/** max_stamps_per_visit holds over this rolling window per customer and card (add_loyalty_stamps). */
export const COUNTER_VISIT_MS = 30 * 60 * 1000

// --- Scanned payloads ---

export type CounterPayload =
  /** Something the server can resolve: kd:card:, kd:voucher:, a short code, or a bare token. */
  | { kind: 'loyalty'; payload: string; type: 'card' | 'voucher' | 'code' | 'token' }
  /** A staff invite link (someone scanned the owner's invite instead of a card). */
  | { kind: 'invite'; token: string }
  /** Any other link or text: not a KapeDoko code. */
  | { kind: 'other'; isLink: boolean }
  | { kind: 'empty' }

const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/
const INVITE_PATH_RE = /\/app\/counter\/join\/([^/?#]+)/

/** A valid invite token from a route param, or null. */
export function counterInviteToken(param: unknown): string | null {
  const raw = Array.isArray(param) ? param[0] : param
  if (typeof raw !== 'string') return null
  let token = raw.trim()
  try {
    token = decodeURIComponent(token)
  } catch {
    return null
  }
  return INVITE_TOKEN_RE.test(token) ? token : null
}

/** Sorts a scanned or typed value into what the counter should do with it. */
export function classifyCounterPayload(raw: string | null | undefined): CounterPayload {
  const value = (raw ?? '').trim()
  if (!value) return { kind: 'empty' }

  const parsed = parseLoyaltyQr(value)
  if (parsed) {
    if (parsed.kind === 'code') return { kind: 'loyalty', payload: parsed.code, type: 'code' }
    return { kind: 'loyalty', payload: value, type: parsed.kind }
  }

  const isLink = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
  if (isLink) {
    const invite = value.match(INVITE_PATH_RE)
    const token = invite ? counterInviteToken(invite[1]) : null
    if (token) return { kind: 'invite', token }
    return { kind: 'other', isLink: true }
  }

  // A QR app that dropped the kd:card: / kd:voucher: prefix. The server tries both.
  if (value.length <= 200 && isLoyaltyToken(value)) {
    return { kind: 'loyalty', payload: value, type: 'token' }
  }
  return { kind: 'other', isLink: false }
}

/** Copy when a scan is not something the counter can use. */
export function counterPayloadProblem(payload: CounterPayload): string | null {
  if (payload.kind === 'loyalty') return null
  if (payload.kind === 'empty') return 'Type the code from the customer’s card or voucher.'
  if (payload.kind === 'invite') {
    return 'That is a staff invite link, not a stamp card. Open it on the new staff member’s phone.'
  }
  if (payload.isLink) return 'That QR is a web link, not a KapeDoko stamp card or voucher.'
  return 'That isn’t a KapeDoko stamp card or voucher. Ask the customer to open their card in the app.'
}

/** Live hint for the Type code field. Null while the field is blank. */
export function typedCodeHint(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  if (formatShortCode(trimmed)) return null
  const body = trimmed.replace(/[\s-]+/g, '').toUpperCase().replace(new RegExp(`^KD(?=.{${LOYALTY_CODE_LENGTH},}$)`), '')
  if (/[01IOL]/.test(body)) return 'Codes never use 0, 1, I, L or O. Check the letters with the customer.'
  if (body.length < LOYALTY_CODE_LENGTH) return `Codes have ${LOYALTY_CODE_LENGTH} letters and numbers after KD-.`
  return 'Codes look like KD-7Q4M 2XHB.'
}

// --- Cafe choice ---

/** Remembered cafe when it is still on the list; the only cafe when there is one; else ask. */
export function pickCounterShop(shops: readonly CounterShop[], rememberedId: string | null | undefined): string | null {
  if (rememberedId && shops.some((shop) => shop.shop_id === rememberedId)) return rememberedId
  if (shops.length === 1) return shops[0]?.shop_id ?? null
  return null
}

export function sortCounterShops(shops: readonly CounterShop[]): CounterShop[] {
  return [...shops].sort((a, b) => a.shop_name.localeCompare(b.shop_name, undefined, { sensitivity: 'base' }))
}

export function counterRoleLabel(role: CounterShop['role']): string {
  return role === 'owner' ? 'Owner' : 'Staff'
}

export type RememberedCounterShop = { userId: string; shopId: string }

/** Stored per account, so a shared counter tablet does not carry one cashier's cafe to the next. */
export function encodeRememberedShop(userId: string, shopId: string): string {
  return JSON.stringify({ userId, shopId })
}

export function decodeRememberedShop(raw: string | null | undefined, userId: string | null): string | null {
  if (!raw || !userId) return null
  try {
    const parsed = JSON.parse(raw) as Partial<RememberedCounterShop>
    if (parsed && parsed.userId === userId && typeof parsed.shopId === 'string') return parsed.shopId
  } catch {
    /* old or foreign value */
  }
  return null
}

// --- Card result ---

export function stampWord(count: number): string {
  return Math.abs(count) === 1 ? 'stamp' : 'stamps'
}

export function nextRewardLine(next: LoyaltyNextReward | null | undefined): string | null {
  if (!next) return null
  return `next: ${next.title} at ${next.at_stamp}`
}

/** "Juan D. · Kape Card · 4 of 10 · next: free coffee at 5" */
export function counterCardSummary(lookup: Pick<CounterCardLookup, 'customer_name' | 'card' | 'stamps' | 'next_reward'>): string {
  const parts = [
    lookup.customer_name,
    lookup.card.name,
    `${lookup.stamps} of ${lookup.card.total_stamps}`,
  ]
  const next = nextRewardLine(lookup.next_reward)
  if (next) parts.push(next)
  return parts.join(' · ')
}

/** Stepper bounds: 1..max_now, never below 1. */
export function clampStampCount(value: number, maxNow: number): number {
  const max = Math.max(1, Math.floor(maxNow || 1))
  if (!Number.isFinite(value)) return 1
  return Math.min(max, Math.max(1, Math.round(value)))
}

export function addStampsLabel(count: number): string {
  return `Add ${count} ${stampWord(count)}`
}

/** Possessive that reads right for names ending in s: "Jess's" stays simple and consistent. */
export function possessive(name: string): string {
  const clean = name.trim() || 'the customer'
  return `${clean}’s`
}

export function confirmAddTitle(count: number, customerName: string, cardName: string): string {
  return `Add ${count} ${stampWord(count)} to ${possessive(customerName)} ${cardName.trim() || 'card'}?`
}

export function confirmAddDelta(before: number, count: number, total: number): string {
  return `${before} → ${Math.min(total, before + count)}`
}

/** Rewards the add would unlock, in stamp order. */
export function rewardsUnlockedByAdd(
  rewards: readonly { at_stamp: number; title: string }[],
  before: number,
  count: number,
): { at_stamp: number; title: string }[] {
  const after = before + count
  return rewards.filter((reward) => reward.at_stamp > before && reward.at_stamp <= after)
}

/** Whole minutes since, floored, never negative. */
export function minutesSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((now - at) / 60_000))
}

/** Brick warning copy when the card was stamped in the last 10 minutes; null otherwise. */
export function stampedRecentlyCopy(lastStampedAt: string | null | undefined, now: number): string | null {
  const mins = minutesSince(lastStampedAt, now)
  if (mins === null) return null
  if (now - Date.parse(lastStampedAt as string) > COUNTER_RECENT_MS) return null
  const when = mins < 1 ? 'less than a minute ago' : `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`
  return `This card was stamped ${when}. Make sure this is a new purchase, not the same visit scanned twice.`
}

export function cardReasonTitle(reason: CounterCardReason | 'not_found'): string {
  switch (reason) {
    case 'own_card':
      return 'This is your own card'
    case 'card_not_live':
      return 'This card isn’t running'
    case 'completed':
      return 'This card is already full'
    case 'visit_limit':
      return 'Already stamped this visit'
    case 'not_found':
    default:
      return 'Code not found'
  }
}

/** Not found, or a card or voucher from another cafe: the server never says which. */
export const COUNTER_NOT_FOUND_COPY = 'We couldn’t find a stamp card or voucher for that code at this cafe. Check the code with the customer and that you picked the right cafe, or scan the QR again.'

export function cardReasonCopy(reason: CounterCardReason | 'not_found', cardName?: string | null): string {
  const name = cardName?.trim()
  switch (reason) {
    case 'own_card':
      return 'You can’t stamp your own card. Ask another staff member to scan it.'
    case 'card_not_live':
      return 'This stamp card hasn’t started yet or has ended, so it can’t take stamps right now.'
    case 'completed':
      return 'There’s no room for more stamps. If the customer has a new card, ask them to open it and scan again.'
    case 'visit_limit':
      return `${name ? `${name} allows` : 'This card allows'} only so many stamps per visit, and this customer already got them. They can earn more on their next visit.`
    case 'not_found':
    default:
      return COUNTER_NOT_FOUND_COPY
  }
}

// --- Voucher result ---

export function voucherReasonTitle(reason: CounterVoucherReason): string {
  switch (reason) {
    case 'not_found':
      return 'Code not found'
    case 'own_voucher':
      return 'This is your own voucher'
    case 'redeemed':
      return 'Already redeemed'
    case 'void':
      return 'This voucher was cancelled'
    case 'expired':
    default:
      return 'This voucher has expired'
  }
}

export type VoucherReasonContext = {
  cardName?: string | null
  redeemedAt?: string | null
  redeemedShopName?: string | null
  expiresAt?: string | null
}

export function voucherReasonCopy(reason: CounterVoucherReason, ctx: VoucherReasonContext = {}, now: number = Date.now()): string {
  switch (reason) {
    case 'not_found':
      return COUNTER_NOT_FOUND_COPY
    case 'own_voucher':
      return 'You can’t redeem your own reward. Ask another staff member to scan it.'
    case 'redeemed': {
      const when = ctx.redeemedAt ? formatCounterTime(ctx.redeemedAt, now) : null
      const where = ctx.redeemedShopName?.trim()
      if (when && where) return `It was used ${when} at ${where}. Each voucher works once.`
      if (when) return `It was used ${when}. Each voucher works once.`
      if (where) return `It was already used at ${where}. Each voucher works once.`
      return 'It was already used. Each voucher works once.'
    }
    case 'void':
      return 'The stamps behind this reward were undone or the voucher was cancelled, so it can’t be used.'
    case 'expired':
    default: {
      const when = ctx.expiresAt ? formatCounterTime(ctx.expiresAt, now) : null
      return when ? `It expired ${when}.` : 'It is past its use-by date.'
    }
  }
}

const TIME_FMT: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }
const DATE_FMT: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** "today at 2:14 PM", "yesterday at 9:05 AM", "on Dec 3 at 2:14 PM". */
export function formatCounterTime(iso: string, now: number = Date.now(), locale = 'en-PH'): string {
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime())) return ''
  const today = new Date(now)
  const yesterday = new Date(now - 24 * 60 * 60 * 1000)
  const time = at.toLocaleTimeString(locale, TIME_FMT)
  if (sameDay(at, today)) return `today at ${time}`
  if (sameDay(at, yesterday)) return `yesterday at ${time}`
  const opts: Intl.DateTimeFormatOptions = at.getFullYear() === today.getFullYear()
    ? DATE_FMT
    : { ...DATE_FMT, year: 'numeric' }
  return `on ${at.toLocaleDateString(locale, opts)} at ${time}`
}

// --- Success / undo ---

/** Whole seconds of Undo left (0 when closed). */
export function undoSecondsLeft(undoUntil: string | null | undefined, now: number): number {
  if (!undoUntil) return 0
  const until = Date.parse(undoUntil)
  if (!Number.isFinite(until)) return 0
  return Math.max(0, Math.ceil((until - now) / 1000))
}

/** 125 → "2:05". */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function stampSuccessTitle(result: Pick<LoyaltyStampResult, 'delta' | 'customer_name'>): string {
  return `Added ${result.delta} ${stampWord(result.delta)} for ${result.customer_name}`
}

export function stampSuccessLine(result: Pick<LoyaltyStampResult, 'stamps' | 'total_stamps' | 'completed' | 'next_enrollment_id' | 'next_reward'>): string {
  if (result.completed) {
    return result.next_enrollment_id
      ? `Card full: ${result.stamps} of ${result.total_stamps}. A fresh card started for their next visit.`
      : `Card full: ${result.stamps} of ${result.total_stamps}.`
  }
  const next = nextRewardLine(result.next_reward)
  return next ? `Now ${result.stamps} of ${result.total_stamps} · ${next}` : `Now ${result.stamps} of ${result.total_stamps}`
}

export function unlockedRewardsHeading(count: number): string {
  return count === 1 ? 'Reward unlocked' : `${count} rewards unlocked`
}

export function undoneCopy(result: Pick<LoyaltyStampResult, 'delta' | 'stamps_before' | 'total_stamps' | 'voided_vouchers'>): string {
  const base = `Removed ${result.delta} ${stampWord(result.delta)}. The card is back to ${result.stamps_before} of ${result.total_stamps}.`
  const voided = result.voided_vouchers ?? 0
  if (voided < 1) return base
  return `${base} ${voided === 1 ? 'The reward it unlocked was cancelled.' : `The ${voided} rewards it unlocked were cancelled.`}`
}

// --- Errors ---

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message?: unknown }).message ?? '')
  return ''
}

/** Network-ish failure where the request may or may not have reached the server. */
export function isCounterNetworkError(err: unknown): boolean {
  const message = messageOf(err).toLowerCase()
  return /failed to fetch|network|load failed|timeout|timed out|fetch failed|connection|offline|aborted/.test(message)
}

/** Friendly copy for an RPC error. Server messages are already written for people. */
export function counterErrorCopy(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  const message = messageOf(err).trim()
  const sql = missingLoyaltySqlCopy(message)
  if (sql) return sql
  if (isCounterNetworkError(err)) return 'No connection to KapeDoko. Check the internet, then try again.'
  if (/jwt|not authenticated|sign in/i.test(message)) return 'Your sign-in ran out. Sign in again to use the counter.'
  if (/too many attempts/i.test(message)) return 'Too many codes tried in a row. Wait a minute, then try again.'
  if (/permission denied|not on the counter/i.test(message)) return 'You are not on the counter for this cafe anymore. Ask the owner to invite you again.'
  if (!message || /^[a-z_]+$/.test(message) || /violates|syntax|constraint|relation|column/i.test(message)) return fallback
  return message
}

// --- Idempotency ---

export type PendingStampKey = { signature: string; key: string }

export function stampSignature(payload: string, shopId: string, count: number): string {
  return `${shopId}|${count}|${payload.trim()}`
}

/**
 * Reuse the key while the same add is being retried (the first try may have landed);
 * a different card, cafe or count gets a fresh one.
 */
export function idempotencyKeyFor(pending: PendingStampKey | null, signature: string, makeId: () => string): PendingStampKey {
  if (pending && pending.signature === signature) return pending
  return { signature, key: makeId() }
}

/** crypto.randomUUID, or a v4 UUID from getRandomValues on insecure origins (LAN dev). */
export function randomUuid(cryptoImpl: Pick<Crypto, 'getRandomValues'> & { randomUUID?: () => string } | undefined = globalThis.crypto): string {
  if (cryptoImpl?.randomUUID) return cryptoImpl.randomUUID()
  const bytes = new Uint8Array(16)
  if (cryptoImpl?.getRandomValues) cryptoImpl.getRandomValues(bytes)
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// --- Join (staff invite) ---

export type CounterJoinState = 'invalid' | 'expired' | 'own' | 'admin' | 'full' | 'seats_full' | 'no_cafes' | 'failed'

/** Maps accept_staff_invite errors to a page state. */
export function counterJoinErrorState(err: unknown): CounterJoinState {
  const message = messageOf(err).toLowerCase()
  if (/expired|already used/.test(message)) return 'expired'
  if (/not valid/.test(message)) return 'invalid'
  if (/you made this invite/.test(message)) return 'own'
  if (/admins cannot/.test(message)) return 'admin'
  if (/50 counter staff/.test(message)) return 'full'
  if (/cashier seats/.test(message)) return 'seats_full'
  if (/no longer covers/.test(message)) return 'no_cafes'
  return 'failed'
}

export function counterJoinCopy(state: CounterJoinState): { title: string; body: string } {
  switch (state) {
    case 'invalid':
      return { title: 'This invite link doesn’t work', body: 'The link may be cut off. Ask the cafe owner to send it again.' }
    case 'expired':
      return { title: 'This invite has expired', body: 'Invite links work once, for 7 days. Ask the cafe owner for a new one.' }
    case 'own':
      return { title: 'You made this invite', body: 'Send the link to the person who works your counter. They open it on their own phone.' }
    case 'admin':
      return { title: 'Admins can’t join a counter', body: 'Manage cafe staff from the admin portal instead.' }
    case 'full':
      return { title: 'This counter is full', body: 'One of these cafes already has 50 counter staff. Ask the owner to remove someone first.' }
    case 'seats_full':
      return { title: 'This cafe has no free cashier seats', body: 'The cafe’s plan has no free cashier seats right now. Ask the owner to free a seat or upgrade, then try the link again.' }
    case 'no_cafes':
      return { title: 'This invite no longer covers a cafe', body: 'The cafes on it changed hands or are no longer listed. Ask the cafe for a new link.' }
    case 'failed':
    default:
      return { title: 'Couldn’t accept the invite', body: 'Check your connection, then try again.' }
  }
}

export function counterJoinSuccessCopy(shopNames: readonly string[]): string {
  const names = shopNames.filter(Boolean)
  if (names.length === 0) return 'You can now add stamps and redeem rewards at the counter.'
  if (names.length === 1) return `You can now add stamps and redeem rewards at ${names[0]}.`
  if (names.length === 2) return `You can now add stamps and redeem rewards at ${names[0]} and ${names[1]}.`
  return `You can now add stamps and redeem rewards at ${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}.`
}
