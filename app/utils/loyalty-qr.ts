import type { LoyaltyQrPayload } from '../types/loyalty'

/**
 * QR payloads and short codes, mirroring public.loyalty_resolve_payload:
 *   kd:card:<qr_token>    a customer's stamp card
 *   kd:voucher:<token>    a reward voucher
 *   KD-7Q4M2XHB           typed fallback (case, spaces, dashes, and the KD- prefix optional)
 */

export const LOYALTY_CARD_PREFIX = 'kd:card:'
export const LOYALTY_VOUCHER_PREFIX = 'kd:voucher:'
/** No 0/O or 1/I/L, so codes survive being read aloud. */
export const LOYALTY_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
/** Characters after KD-. 31^8 ≈ 8.5e11 codes, so they can't be guessed in bulk. */
export const LOYALTY_CODE_LENGTH = 8

const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/
const CODE_BODY_RE = new RegExp(`^[2-9A-HJKMNP-Z]{${LOYALTY_CODE_LENGTH}}$`)
const MAX_PAYLOAD = 200

export function isLoyaltyToken(value: string): boolean {
  return TOKEN_RE.test(value)
}

export function encodeLoyaltyCardQr(token: string): string {
  return `${LOYALTY_CARD_PREFIX}${token}`
}

export function encodeLoyaltyVoucherQr(token: string): string {
  return `${LOYALTY_VOUCHER_PREFIX}${token}`
}

/**
 * Eight-character code body (`7Q4M2XHB`) from anything a cashier might type, or null.
 * `kd-7q4m2xhb`, `KD 7Q4M 2XHB`, `7q4m-2xhb` all work. The KD prefix is only stripped when
 * ten characters remain, so a body that itself starts with KD still parses.
 */
export function normalizeShortCode(value: string): string | null {
  let code = value.replace(/[\s-]+/g, '').toUpperCase()
  if (code.length === LOYALTY_CODE_LENGTH + 2 && code.startsWith('KD')) code = code.slice(2)
  return CODE_BODY_RE.test(code) ? code : null
}

/** `KD-7Q4M2XHB`, or null when the input is not a valid code. */
export function formatShortCode(value: string): string | null {
  const body = normalizeShortCode(value)
  return body ? `KD-${body}` : null
}

/** Spaced for reading aloud / large type: `KD-7Q4M 2XHB`. */
export function displayShortCode(value: string): string {
  const formatted = formatShortCode(value)
  if (!formatted) return value.trim()
  const split = 3 + LOYALTY_CODE_LENGTH / 2
  return `${formatted.slice(0, split)} ${formatted.slice(split)}`
}

/** Parses a scanned or typed payload. Prefixes are case-insensitive; tokens are not. */
export function parseLoyaltyQr(raw: string | null | undefined): LoyaltyQrPayload | null {
  const value = (raw ?? '').trim()
  if (!value || value.length > MAX_PAYLOAD) return null
  const lower = value.toLowerCase()
  if (lower.startsWith(LOYALTY_CARD_PREFIX)) {
    const token = value.slice(LOYALTY_CARD_PREFIX.length)
    return isLoyaltyToken(token) ? { kind: 'card', token } : null
  }
  if (lower.startsWith(LOYALTY_VOUCHER_PREFIX)) {
    const token = value.slice(LOYALTY_VOUCHER_PREFIX.length)
    return isLoyaltyToken(token) ? { kind: 'voucher', token } : null
  }
  const code = formatShortCode(value)
  if (code) return { kind: 'code', code }
  return null
}

/** What to send as p_token / p_token_or_code / p_payload: the QR text, or the formatted code. */
export function loyaltyPayloadForRpc(payload: LoyaltyQrPayload): string {
  if (payload.kind === 'card') return encodeLoyaltyCardQr(payload.token)
  if (payload.kind === 'voucher') return encodeLoyaltyVoucherQr(payload.token)
  return payload.code
}
