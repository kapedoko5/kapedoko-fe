import { describe, expect, test } from 'bun:test'
import type { LoyaltyWalletItem, LoyaltyWalletVoucher } from '../types/loyalty'
import {
  cafeLoyaltyCards,
  cafeLoyaltyReturnPath,
  cafeRewardsSummary,
  formatWalletDate,
  voucherStatusLine,
  voucherTicketState,
  walletActiveCount,
  walletCardVouchers,
  walletCardView,
  walletItemForCard,
  walletOpenOffsets,
  walletPastLine,
  walletSplit,
  walletStampGains,
  walletStampSnapshot,
} from './loyalty-customer'
import { WALLET_PILE_STRIP } from './loyalty-wallet'
import { qrPathFromMatrix, qrViewSize } from './loyalty-qr-svg'

const NOW = new Date('2026-12-20T04:00:00Z')

function voucher(over: Partial<LoyaltyWalletVoucher> = {}): LoyaltyWalletVoucher {
  return {
    id: 'v1',
    reward_id: 'r1',
    at_stamp: 5,
    title: 'Free pastry',
    details: null,
    status: 'issued',
    token: 'tok_tok_tok_tok_tok_tok_tok',
    short_code: 'KD-7Q4M2XHB',
    issued_at: '2026-12-18T04:00:00Z',
    expires_at: '2027-01-24T04:00:00Z',
    redeemed_at: null,
    redeemed_shop_id: null,
    redeemed_shop_name: null,
    ...over,
  }
}

function item(over: {
  id?: string
  cardId?: string
  status?: 'active' | 'completed' | 'expired'
  state?: 'live' | 'scheduled' | 'ended'
  stamps?: number
  vouchers?: LoyaltyWalletVoucher[]
  shops?: { id: string; name: string; logo_object_key: string | null }[]
} = {}): LoyaltyWalletItem {
  const cardId = over.cardId ?? 'c1'
  return {
    enrollment: {
      id: over.id ?? 'e1',
      card_id: cardId,
      cycle: 1,
      stamps: over.stamps ?? 3,
      qr_token: 'qr_qr_qr_qr_qr_qr_qr_qr_qr',
      short_code: 'KD-ABCDEFGH',
      status: over.status ?? 'active',
      created_at: '2026-12-12T04:00:00Z',
      completed_at: over.status === 'completed' ? '2026-12-19T04:00:00Z' : null,
      archived_at: null,
      last_stamped_at: null,
    },
    card: {
      id: cardId,
      name: 'Kape Card',
      event_label: null,
      terms: null,
      background_key: null,
      text_hex: '#FFFFFF',
      accent_hex: '#D9793B',
      scrim: false,
      total_stamps: 10,
      reward_mode: 'milestones',
      max_stamps_per_visit: 3,
      repeatable: true,
      voucher_grace_days: 14,
      starts_at: '2026-12-12T00:00:00Z',
      ends_at: '2027-01-10T00:00:00Z',
      enabled: true,
      cancelled_at: null,
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
      state: over.state ?? 'live',
    },
    shops: over.shops ?? [{ id: 's1', name: 'Kape Uno', logo_object_key: 'logos/a.png' }],
    rewards: [
      { id: 'r2', at_stamp: 10, title: 'Free coffee', details: null },
      { id: 'r1', at_stamp: 5, title: 'Free pastry', details: null },
    ],
    vouchers: over.vouchers ?? [],
  }
}

describe('voucher state', () => {
  test('issued with a token before expiry is ready', () => {
    expect(voucherTicketState(voucher(), NOW)).toBe('ready')
  })
  test('issued past expiry reads as expired before the next fetch', () => {
    expect(voucherTicketState(voucher({ expires_at: '2026-12-19T00:00:00Z' }), NOW)).toBe('expired')
    expect(voucherTicketState(voucher({ token: null }), NOW)).toBe('expired')
  })
  test('server states pass through', () => {
    expect(voucherTicketState(voucher({ status: 'redeemed', token: null }), NOW)).toBe('redeemed')
    expect(voucherTicketState(voucher({ status: 'expired', token: null }), NOW)).toBe('expired')
    expect(voucherTicketState(voucher({ status: 'void' }), NOW)).toBe('void')
  })
  test('status lines', () => {
    expect(voucherStatusLine(voucher(), NOW)).toBe('Use by Jan 24, 2027')
    expect(voucherStatusLine(voucher({
      status: 'redeemed',
      token: null,
      redeemed_at: '2026-12-19T03:00:00Z',
      redeemed_shop_name: 'Kape Uno',
    }), NOW)).toBe('Redeemed · Dec 19, 2026 · Kape Uno')
    expect(voucherStatusLine(voucher({ status: 'expired', expires_at: '2026-12-19T00:00:00Z' }), NOW)).toBe('Expired · Dec 19, 2026')
  })
})

describe('wallet split', () => {
  test('active live cards stack; ended cards with nothing left go to past', () => {
    const live = item({ id: 'a', cardId: 'c1' })
    const ended = item({ id: 'b', cardId: 'c2', state: 'ended' })
    const done = item({ id: 'c', cardId: 'c3', status: 'completed' })
    const split = walletSplit([live, ended, done], NOW)
    expect(split.stack.map((i) => i.enrollment.id)).toEqual(['a'])
    expect(split.past.map((i) => i.enrollment.id)).toEqual(['b', 'c'])
    expect(walletActiveCount([live, ended, done], NOW)).toBe(1)
  })

  test('an ended card with a usable voucher stays in the stack', () => {
    const ended = item({ id: 'b', state: 'ended', vouchers: [voucher()] })
    expect(walletSplit([ended], NOW).stack).toHaveLength(1)
  })

  test('a finished cycle with a voucher shows only when no active copy carries it', () => {
    const finished = item({ id: 'old', status: 'completed', vouchers: [voucher({ id: 'v9', at_stamp: 10 })] })
    const next = item({ id: 'new', stamps: 0 })
    const split = walletSplit([next, finished], NOW)
    expect(split.stack.map((i) => i.enrollment.id)).toEqual(['new'])
    expect(walletCardVouchers([next, finished], next, NOW).map((v) => v.id)).toEqual(['v9'])

    const alone = walletSplit([finished], NOW)
    expect(alone.stack.map((i) => i.enrollment.id)).toEqual(['old'])
  })

  test('card vouchers: ready first, void dropped', () => {
    const own = item({
      vouchers: [
        voucher({ id: 'used', status: 'redeemed', token: null, issued_at: '2026-12-19T00:00:00Z' }),
        voucher({ id: 'ready', issued_at: '2026-12-15T00:00:00Z' }),
        voucher({ id: 'gone', status: 'void' }),
      ],
    })
    expect(walletCardVouchers([own], own, NOW).map((v) => v.id)).toEqual(['ready', 'used'])
  })

  test('finds the active copy of a card', () => {
    const a = item({ id: 'a', cardId: 'c1', status: 'completed' })
    const b = item({ id: 'b', cardId: 'c1' })
    expect(walletItemForCard([a, b], 'c1')?.enrollment.id).toBe('b')
    expect(walletItemForCard([a], 'c1')).toBeNull()
  })
})

describe('stamp gains', () => {
  test('first load has no gains; later loads report rises only', () => {
    const before = [item({ id: 'a', stamps: 3 }), item({ id: 'b', stamps: 5 })]
    expect(walletStampGains(null, before)).toEqual({})
    const snap = walletStampSnapshot(before)
    const after = [item({ id: 'a', stamps: 5 }), item({ id: 'b', stamps: 4 }), item({ id: 'c', stamps: 1 })]
    expect(walletStampGains(snap, after)).toEqual({ a: 2 })
  })
})

describe('open offsets', () => {
  test('pile is pushed below the open card details', () => {
    const result = walletOpenOffsets({ layoutOffsets: [400, 0, 410], openIndex: 1, minPileTop: 520 })
    expect(result.offsets).toEqual([520, 0, 530])
    expect(result.height).toBe(530 + WALLET_PILE_STRIP * 3)
  })
  test('no shift when the pile already clears', () => {
    const result = walletOpenOffsets({ layoutOffsets: [0, 600], openIndex: 0, minPileTop: 300 })
    expect(result.offsets).toEqual([0, 600])
  })
  test('single card', () => {
    expect(walletOpenOffsets({ layoutOffsets: [0], openIndex: 0, minPileTop: 300 })).toEqual({ offsets: [0], height: 300 })
  })
})

describe('views and copy', () => {
  test('wallet card view sorts rewards and names the cafe', () => {
    const view = walletCardView(item({
      shops: [
        { id: 's1', name: 'Kape Uno', logo_object_key: 'a' },
        { id: 's2', name: 'Kape Dos', logo_object_key: 'b' },
      ],
    }))
    expect(view.rewards.map((r) => r.at_stamp)).toEqual([5, 10])
    expect(view.cafeName).toBe('Kape Uno + 1 more')
    expect(view.cafeLogoKey).toBeNull()
    expect(walletCardView(item()).cafeLogoKey).toBe('logos/a.png')
  })

  test('past line', () => {
    expect(walletPastLine(item({ status: 'completed' }))).toBe('Finished Dec 19, 2026')
    expect(walletPastLine(item({ state: 'ended' }))).toBe('Ended Jan 10, 2027')
  })

  test('dates fall back to empty', () => {
    expect(formatWalletDate('nope')).toBe('')
    expect(formatWalletDate(null)).toBe('')
  })

  test('rewards summary', () => {
    const rewards = [
      { at_stamp: 10, title: 'Free coffee' },
      { at_stamp: 5, title: 'Free pastry' },
    ]
    expect(cafeRewardsSummary(rewards)).toBe('Free pastry at 5 · Free coffee at 10')
    expect(cafeRewardsSummary(rewards, 1)).toBe('Free pastry at 5 · +1 more')
  })

  test('return path stays on the cafe page, else points at it', () => {
    expect(cafeLoyaltyReturnPath('/app/cafes/abc?x=1', 'abc')).toBe('/app/cafes/abc?x=1')
    expect(cafeLoyaltyReturnPath('/app', 'abc')).toBe('/app/cafes/abc')
  })
})

describe('cafe cards read', () => {
  const base = item().card
  const { state: _state, ...row } = base
  test('keeps live cards only, sorted by end date, rewards sorted', () => {
    const rows = [
      { ...row, id: 'late', ends_at: '2027-03-01T00:00:00Z', loyalty_rewards: [{ id: 'x', at_stamp: 8, title: 'B', details: null }, { id: 'y', at_stamp: 2, title: 'A', details: null }] },
      { ...row, id: 'soon', ends_at: '2027-01-01T00:00:00Z', loyalty_rewards: null },
      { ...row, id: 'off', enabled: false },
      { ...row, id: 'later', starts_at: '2027-02-01T00:00:00Z' },
    ]
    const cards = cafeLoyaltyCards(rows, NOW)
    expect(cards.map((c) => c.card.id)).toEqual(['soon', 'late'])
    expect(cards[1]?.rewards.map((r) => r.at_stamp)).toEqual([2, 8])
    expect(cards[0]?.card.state).toBe('live')
    expect(cafeLoyaltyCards(null, NOW)).toEqual([])
  })
})

describe('qr svg path', () => {
  test('merges horizontal runs and offsets by the margin', () => {
    const data = [
      1, 1, 0,
      0, 1, 0,
      1, 0, 1,
    ]
    expect(qrPathFromMatrix({ size: 3, data }, 1)).toBe('M1 1h2v1h-2zM2 2h1v1h-1zM1 3h1v1h-1zM3 3h1v1h-1z')
    expect(qrViewSize(3, 1)).toBe(5)
    expect(qrPathFromMatrix({ size: 0, data: [] })).toBe('')
  })
})
