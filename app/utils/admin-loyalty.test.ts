import { describe, expect, test } from 'bun:test'
import type { AdminLoyaltyCard } from '../types/admin'
import {
  adminAdjustError,
  adminDeleteCardMessage,
  adminEndCardPatch,
  adminLoyaltyCafeCopy,
  adminLoyaltyCafeOptions,
  adminLoyaltyDraft,
  adminLoyaltyStatus,
  adminPersonName,
  adminReasonError,
  adminSignedDelta,
  adminVoucherStatus,
  filterAdminLoyaltyCards,
  stampCardIdFromRoute,
} from './admin-loyalty'
import { loyaltyCardErrors } from './loyalty-cards'

const NOW = new Date('2026-12-15T04:00:00.000Z')
const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'

function card(patch: Partial<AdminLoyaltyCard> = {}): AdminLoyaltyCard {
  return {
    id: ID,
    name: 'Kape Card',
    event_label: null,
    terms: null,
    background_key: null,
    text_hex: '#FFFFFF',
    accent_hex: '#D9793B',
    scrim: true,
    total_stamps: 10,
    reward_mode: 'completion',
    max_stamps_per_visit: 3,
    repeatable: true,
    voucher_grace_days: 14,
    starts_at: '2026-12-01T00:00:00.000Z',
    ends_at: '2027-03-01T00:00:00.000Z',
    enabled: true,
    cancelled_at: null,
    created_at: '2026-11-30T00:00:00.000Z',
    updated_at: '2026-11-30T00:00:00.000Z',
    shop_ids: ['s1'],
    rewards: [{ id: 'r1', at_stamp: 10, title: 'Free latte', details: null }],
    ...patch,
  }
}

describe('adminLoyaltyStatus', () => {
  test('live, scheduled, ended, disabled', () => {
    expect(adminLoyaltyStatus(card(), NOW)).toBe('live')
    expect(adminLoyaltyStatus(card({ starts_at: '2026-12-20T00:00:00.000Z' }), NOW)).toBe('scheduled')
    expect(adminLoyaltyStatus(card({ ends_at: '2026-12-10T00:00:00.000Z' }), NOW)).toBe('ended')
    expect(adminLoyaltyStatus(card({ enabled: false }), NOW)).toBe('disabled')
  })

  test('cancelled or past its window is ended even when switched off', () => {
    expect(adminLoyaltyStatus(card({ enabled: false, cancelled_at: '2026-12-10T00:00:00.000Z' }), NOW)).toBe('ended')
    expect(adminLoyaltyStatus(card({ enabled: false, ends_at: '2026-12-10T00:00:00.000Z' }), NOW)).toBe('ended')
  })
})

describe('filterAdminLoyaltyCards', () => {
  const names: Record<string, string> = { s1: 'Kape Uno', s2: 'Brew Dos' }
  const cards = [
    card({ id: 'a', name: 'Kape Card', shop_ids: ['s1'] }),
    card({ id: 'b', name: 'Christmas', event_label: 'Holiday 2026', shop_ids: ['s2'], enabled: false }),
  ]
  const run = (query: string, status: 'all' | 'live' | 'disabled' = 'all', shopId = '') =>
    filterAdminLoyaltyCards(cards, { query, status, shopId, shopName: (id) => names[id] ?? '', now: NOW }).map((row) => row.id)

  test('search covers name, event, and cafe names', () => {
    expect(run('')).toEqual(['a', 'b'])
    expect(run('holiday')).toEqual(['b'])
    expect(run('brew')).toEqual(['b'])
    expect(run('kape uno')).toEqual(['a'])
  })

  test('status chip and cafe filter', () => {
    expect(run('', 'live')).toEqual(['a'])
    expect(run('', 'disabled')).toEqual(['b'])
    expect(run('', 'all', 's2')).toEqual(['b'])
  })
})

describe('adminLoyaltyDraft', () => {
  test('round-trips a card into a valid form draft', () => {
    const draft = adminLoyaltyDraft(card())
    expect(draft.id).toBe(ID)
    expect(draft.rewards).toEqual([{ atStamp: 10, title: 'Free latte', details: '' }])
    expect(Object.values(loyaltyCardErrors(draft, NOW)).filter(Boolean)).toEqual([])
  })
})

describe('adminEndCardPatch', () => {
  test('a live card ends now', () => {
    expect(adminEndCardPatch(card(), NOW)).toEqual({
      cancelled_at: NOW.toISOString(),
      enabled: false,
      ends_at: NOW.toISOString(),
    })
  })

  test('a scheduled card keeps its dates', () => {
    expect(adminEndCardPatch(card({ starts_at: '2026-12-20T00:00:00.000Z' }), NOW)).toEqual({
      cancelled_at: NOW.toISOString(),
      enabled: false,
    })
  })
})

describe('copy and checks', () => {
  test('delete message states who loses what', () => {
    expect(adminDeleteCardMessage({ customers: 0, enrollments: 0, openVouchers: 0 })).toMatch(/No customer/)
    const msg = adminDeleteCardMessage({ customers: 3, enrollments: 4, openVouchers: 1 })
    expect(msg).toContain('3 customers lose')
    expect(msg).toContain('4 cards')
    expect(msg).toContain('1 unused reward voucher stops')
    expect(adminDeleteCardMessage({ customers: 1, enrollments: 1, openVouchers: 0 })).toContain('1 customer loses')
  })

  test('adjust mirrors the server bounds', () => {
    expect(adminAdjustError({ delta: 0, note: 'fix', stamps: 2, totalStamps: 10 })).toMatch(/1 to 30/)
    expect(adminAdjustError({ delta: -3, note: 'fix', stamps: 2, totalStamps: 10 })).toMatch(/between 0 and 10/)
    expect(adminAdjustError({ delta: 9, note: 'fix', stamps: 2, totalStamps: 10 })).toMatch(/between 0 and 10/)
    expect(adminAdjustError({ delta: 2, note: 'ok', stamps: 2, totalStamps: 10 })).toMatch(/reason/)
    expect(adminAdjustError({ delta: 2, note: 'Missed at counter', stamps: 2, totalStamps: 10 })).toBeNull()
    expect(adminReasonError('  a   b ')).toBeNull()
    expect(adminReasonError('x'.repeat(281))).toMatch(/reason/)
  })

  test('voucher status reads expiry', () => {
    expect(adminVoucherStatus({ status: 'issued', expires_at: '2026-12-01T00:00:00.000Z' }, NOW)).toBe('expired')
    expect(adminVoucherStatus({ status: 'issued', expires_at: '2027-01-01T00:00:00.000Z' }, NOW)).toBe('issued')
    expect(adminVoucherStatus({ status: 'void', expires_at: '2026-12-01T00:00:00.000Z' }, NOW)).toBe('void')
  })

  test('small formatters', () => {
    expect(adminSignedDelta(3)).toBe('+3')
    expect(adminSignedDelta(-1)).toBe('-1')
    expect(adminLoyaltyCafeCopy([])).toBe('No cafes')
    expect(adminLoyaltyCafeCopy(['A', 'B', 'C'])).toBe('A + 2 more')
    expect(adminPersonName('  Juan   Dela Cruz ')).toBe('Juan Dela Cruz')
    expect(adminPersonName('me@example.com')).toBe('KapéDoko user')
    expect(adminPersonName(null)).toBe('KapéDoko user')
  })

  test('card id from route', () => {
    expect(stampCardIdFromRoute(`/admin/stamp-cards/${ID}`)).toBe(ID)
    expect(stampCardIdFromRoute('/admin/stamp-cards/staff')).toBe('')
    expect(stampCardIdFromRoute('', ID)).toBe(ID)
  })
})

describe('adminLoyaltyCafeOptions', () => {
  test('approved cafes plus non-approved cafes already on the card', () => {
    const shops = [
      { id: 'a', name: 'Brew', address: 'X', status: 'approved' as const },
      { id: 'b', name: 'Hidden', address: 'Y', status: 'hidden' as const },
      { id: 'c', name: 'Pending', address: 'Z', status: 'pending' as const },
    ]
    expect(adminLoyaltyCafeOptions(shops).map((row) => row.id)).toEqual(['a'])
    expect(adminLoyaltyCafeOptions(shops, ['b']).map((row) => row.id)).toEqual(['a', 'b'])
  })
})
