import { describe, expect, test } from 'bun:test'
import {
  LOYALTY_CODE_ALPHABET,
  LOYALTY_CODE_LENGTH,
  displayShortCode,
  encodeLoyaltyCardQr,
  encodeLoyaltyVoucherQr,
  formatShortCode,
  loyaltyPayloadForRpc,
  normalizeShortCode,
  parseLoyaltyQr,
} from './loyalty-qr'

const TOKEN = 'DomJNmXmQes0-LeMtz4Ukg'

describe('QR payloads', () => {
  test('round-trips card and voucher tokens', () => {
    expect(encodeLoyaltyCardQr(TOKEN)).toBe(`kd:card:${TOKEN}`)
    expect(encodeLoyaltyVoucherQr(TOKEN)).toBe(`kd:voucher:${TOKEN}`)
    expect(parseLoyaltyQr(encodeLoyaltyCardQr(TOKEN))).toEqual({ kind: 'card', token: TOKEN })
    expect(parseLoyaltyQr(encodeLoyaltyVoucherQr(TOKEN))).toEqual({ kind: 'voucher', token: TOKEN })
  })

  test('prefix is case-insensitive, token is kept as-is', () => {
    expect(parseLoyaltyQr(`  KD:CARD:${TOKEN} `)).toEqual({ kind: 'card', token: TOKEN })
    expect(parseLoyaltyQr(`Kd:Voucher:${TOKEN}`)).toEqual({ kind: 'voucher', token: TOKEN })
  })

  test('refuses junk', () => {
    for (const bad of [
      '',
      null,
      undefined,
      'kd:card:',
      'kd:card:short',
      `kd:card:${TOKEN}!`,
      'kd:card:../../etc',
      'https://evil.test/kd:card:abc',
      'kd:other:abc',
      'x'.repeat(500),
    ]) {
      expect(parseLoyaltyQr(bad)).toBeNull()
    }
  })

  test('RPC payload text', () => {
    expect(loyaltyPayloadForRpc({ kind: 'card', token: TOKEN })).toBe(`kd:card:${TOKEN}`)
    expect(loyaltyPayloadForRpc({ kind: 'voucher', token: TOKEN })).toBe(`kd:voucher:${TOKEN}`)
    expect(loyaltyPayloadForRpc({ kind: 'code', code: 'KD-7Q4M2XHB' })).toBe('KD-7Q4M2XHB')
  })
})

describe('short codes', () => {
  test('accepts any case, spaces, dashes, with or without KD', () => {
    for (const typed of ['KD-7Q4M2XHB', 'kd-7q4m2xhb', 'KD 7Q4M 2XHB', '7q4m2xhb', '7Q4M-2XHB', ' kd7q4m2xhb ']) {
      expect(normalizeShortCode(typed)).toBe('7Q4M2XHB')
      expect(formatShortCode(typed)).toBe('KD-7Q4M2XHB')
      expect(parseLoyaltyQr(typed)).toEqual({ kind: 'code', code: 'KD-7Q4M2XHB' })
    }
  })

  test('a code body that starts with KD still parses', () => {
    expect(formatShortCode('KD-KDA469XY')).toBe('KD-KDA469XY')
    expect(formatShortCode('kdkda469xy')).toBe('KD-KDA469XY')
    expect(formatShortCode('KDA469XY')).toBe('KD-KDA469XY')
  })

  test('refuses ambiguous letters and wrong lengths', () => {
    for (const bad of [
      'KD-7Q4M2XHO', 'KD-1Q4M2XHB', 'KD-7I4M2XHB', 'KD-7L4M2XHB', 'KD-0Q4M2XHB',
      'KD-7Q4M2XH', 'KD-7Q4M2XHBB', 'XX-7Q4M2XHB',
      // Old six-character bodies
      '7Q4M2X', 'KD-7Q4M2',
      '',
    ]) {
      expect(formatShortCode(bad)).toBeNull()
    }
  })

  test('alphabet has no look-alikes', () => {
    expect(LOYALTY_CODE_ALPHABET).toHaveLength(31)
    for (const ch of '01ILO') expect(LOYALTY_CODE_ALPHABET.includes(ch)).toBe(false)
  })

  test('display spacing', () => {
    expect(LOYALTY_CODE_LENGTH).toBe(8)
    expect(displayShortCode('kd7q4m2xhb')).toBe('KD-7Q4M 2XHB')
    expect(displayShortCode(' nope ')).toBe('nope')
  })
})
