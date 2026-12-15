import { describe, expect, test } from 'bun:test'
import type { CounterShop } from '../types/loyalty'
import {
  COUNTER_NOT_FOUND_COPY,
  addStampsLabel,
  cardReasonCopy,
  cardReasonTitle,
  clampStampCount,
  classifyCounterPayload,
  confirmAddDelta,
  confirmAddTitle,
  counterCardSummary,
  counterErrorCopy,
  counterInviteToken,
  counterJoinCopy,
  counterJoinErrorState,
  counterJoinSuccessCopy,
  counterPayloadProblem,
  decodeRememberedShop,
  encodeRememberedShop,
  formatCountdown,
  formatCounterTime,
  idempotencyKeyFor,
  pickCounterShop,
  randomUuid,
  rewardsUnlockedByAdd,
  sortCounterShops,
  stampSignature,
  stampSuccessLine,
  stampSuccessTitle,
  stampedRecentlyCopy,
  typedCodeHint,
  undoSecondsLeft,
  undoneCopy,
  voucherReasonCopy,
  voucherReasonTitle,
} from './counter'

const TOKEN = 'DomJNmXmQes0-LeMtz4Ukg'
const INVITE = 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY'
const shop = (id: string, name: string, role: CounterShop['role'] = 'staff'): CounterShop => ({
  shop_id: id,
  shop_name: name,
  logo_object_key: null,
  role,
})

describe('classifyCounterPayload', () => {
  test('passes card and voucher QR text through untouched', () => {
    expect(classifyCounterPayload(`kd:card:${TOKEN}`)).toEqual({ kind: 'loyalty', payload: `kd:card:${TOKEN}`, type: 'card' })
    expect(classifyCounterPayload(` KD:VOUCHER:${TOKEN} `)).toEqual({ kind: 'loyalty', payload: `KD:VOUCHER:${TOKEN}`, type: 'voucher' })
  })

  test('formats typed short codes', () => {
    expect(classifyCounterPayload('kd 7q4m 2xhb')).toEqual({ kind: 'loyalty', payload: 'KD-7Q4M2XHB', type: 'code' })
    expect(classifyCounterPayload('7Q4M-2XHB')).toEqual({ kind: 'loyalty', payload: 'KD-7Q4M2XHB', type: 'code' })
    // Old six-character bodies are no longer codes.
    expect(classifyCounterPayload('7Q4M2X').kind).toBe('other')
  })

  test('keeps bare tokens for the server to resolve', () => {
    expect(classifyCounterPayload(TOKEN)).toEqual({ kind: 'loyalty', payload: TOKEN, type: 'token' })
  })

  test('spots staff invite links and other links', () => {
    expect(classifyCounterPayload(`https://kapedoko.com/app/counter/join/${INVITE}`)).toEqual({ kind: 'invite', token: INVITE })
    expect(classifyCounterPayload('https://example.com/menu')).toEqual({ kind: 'other', isLink: true })
    expect(classifyCounterPayload('hello there')).toEqual({ kind: 'other', isLink: false })
    expect(classifyCounterPayload('   ')).toEqual({ kind: 'empty' })
    expect(classifyCounterPayload(null)).toEqual({ kind: 'empty' })
  })

  test('rejects a card prefix with a broken token', () => {
    expect(classifyCounterPayload('kd:card:short').kind).toBe('other')
  })

  test('explains each problem', () => {
    expect(counterPayloadProblem({ kind: 'loyalty', payload: 'x', type: 'code' })).toBeNull()
    expect(counterPayloadProblem({ kind: 'invite', token: INVITE })).toContain('staff invite')
    expect(counterPayloadProblem({ kind: 'other', isLink: true })).toContain('web link')
    expect(counterPayloadProblem({ kind: 'other', isLink: false })).toContain('isn’t a KapeDoko')
    expect(counterPayloadProblem({ kind: 'empty' })).toContain('Type the code')
  })
})

describe('typedCodeHint', () => {
  test('quiet for blank and valid codes', () => {
    expect(typedCodeHint('')).toBeNull()
    expect(typedCodeHint('KD-7Q4M2XHB')).toBeNull()
    expect(typedCodeHint('kd 7q4m 2xhb')).toBeNull()
  })
  test('flags look-alike characters and short codes', () => {
    expect(typedCodeHint('KD-7Q4M0XHB')).toContain('never use 0')
    expect(typedCodeHint('7Q4')).toContain('8 letters')
    expect(typedCodeHint('KD-7Q4M2')).toContain('8 letters')
    expect(typedCodeHint('7Q4M2X9ZHB')).toContain('KD-7Q4M 2XHB')
  })
})

describe('counterInviteToken', () => {
  test('accepts valid tokens, decoded', () => {
    expect(counterInviteToken(INVITE)).toBe(INVITE)
    expect(counterInviteToken([` ${INVITE} `])).toBe(INVITE)
  })
  test('rejects bad input', () => {
    expect(counterInviteToken('short')).toBeNull()
    expect(counterInviteToken(undefined)).toBeNull()
    expect(counterInviteToken('%E0%A4%A')).toBeNull()
    expect(counterInviteToken(`${INVITE}!`)).toBeNull()
  })
})

describe('cafe choice', () => {
  const a = shop('a', 'Beta Brew')
  const b = shop('b', 'alpha cafe', 'owner')
  test('remembered cafe wins when still listed', () => {
    expect(pickCounterShop([a, b], 'b')).toBe('b')
  })
  test('single cafe is picked, several ask', () => {
    expect(pickCounterShop([a], 'gone')).toBe('a')
    expect(pickCounterShop([a, b], 'gone')).toBeNull()
    expect(pickCounterShop([], null)).toBeNull()
  })
  test('sorts by name, case-insensitively', () => {
    expect(sortCounterShops([a, b]).map((s) => s.shop_id)).toEqual(['b', 'a'])
  })
  test('remembers per account', () => {
    const raw = encodeRememberedShop('u1', 'shop-1')
    expect(decodeRememberedShop(raw, 'u1')).toBe('shop-1')
    expect(decodeRememberedShop(raw, 'u2')).toBeNull()
    expect(decodeRememberedShop('not json', 'u1')).toBeNull()
    expect(decodeRememberedShop(raw, null)).toBeNull()
  })
})

describe('card copy', () => {
  const lookup = {
    customer_name: 'Juan D.',
    card: { name: 'Kape Card', total_stamps: 10 } as never,
    stamps: 4,
    next_reward: { id: 'r', at_stamp: 5, title: 'free coffee' },
  }
  test('summary line', () => {
    expect(counterCardSummary(lookup)).toBe('Juan D. · Kape Card · 4 of 10 · next: free coffee at 5')
    expect(counterCardSummary({ ...lookup, next_reward: null })).toBe('Juan D. · Kape Card · 4 of 10')
  })
  test('stepper clamps to 1..max', () => {
    expect(clampStampCount(0, 3)).toBe(1)
    expect(clampStampCount(5, 3)).toBe(3)
    expect(clampStampCount(2.4, 3)).toBe(2)
    expect(clampStampCount(Number.NaN, 3)).toBe(1)
    expect(clampStampCount(2, 0)).toBe(1)
  })
  test('add and confirm copy', () => {
    expect(addStampsLabel(1)).toBe('Add 1 stamp')
    expect(addStampsLabel(2)).toBe('Add 2 stamps')
    expect(confirmAddTitle(2, 'Juan D.', 'Kape Card')).toBe('Add 2 stamps to Juan D.’s Kape Card?')
    expect(confirmAddDelta(4, 2, 10)).toBe('4 → 6')
    expect(confirmAddDelta(9, 3, 10)).toBe('9 → 10')
  })
  test('rewards crossed by an add', () => {
    const rewards = [{ at_stamp: 5, title: 'Coffee' }, { at_stamp: 10, title: 'Cake' }]
    expect(rewardsUnlockedByAdd(rewards, 4, 2)).toEqual([{ at_stamp: 5, title: 'Coffee' }])
    expect(rewardsUnlockedByAdd(rewards, 5, 4)).toEqual([])
    expect(rewardsUnlockedByAdd(rewards, 4, 6)).toHaveLength(2)
  })
  test('stamped recently warning', () => {
    const now = Date.parse('2026-12-11T10:00:00Z')
    expect(stampedRecentlyCopy(null, now)).toBeNull()
    expect(stampedRecentlyCopy('2026-12-11T09:59:30Z', now)).toContain('less than a minute ago')
    expect(stampedRecentlyCopy('2026-12-11T09:57:00Z', now)).toContain('3 minutes ago')
    expect(stampedRecentlyCopy('2026-12-11T09:59:00Z', now)).toContain('1 minute ago')
    expect(stampedRecentlyCopy('2026-12-11T09:40:00Z', now)).toBeNull()
  })
  test('every card reason has copy', () => {
    for (const reason of ['own_card', 'card_not_live', 'completed', 'visit_limit', 'not_found'] as const) {
      expect(cardReasonTitle(reason).length).toBeGreaterThan(5)
      expect(cardReasonCopy(reason).length).toBeGreaterThan(20)
    }
    expect(cardReasonTitle('visit_limit')).toBe('Already stamped this visit')
    expect(cardReasonCopy('visit_limit', 'Kape Card')).toStartWith('Kape Card allows')
    expect(cardReasonCopy('visit_limit')).toContain('next visit')
  })
  test('not found never names another cafe or card', () => {
    expect(cardReasonCopy('not_found', 'Other Cafe Card')).toBe(COUNTER_NOT_FOUND_COPY)
    expect(COUNTER_NOT_FOUND_COPY).toContain('at this cafe')
  })
})

describe('voucher copy', () => {
  const now = new Date(2026, 11, 11, 15, 0).getTime()
  test('redeemed names the time and cafe', () => {
    const at = new Date(2026, 11, 11, 14, 14).toISOString()
    const copy = voucherReasonCopy('redeemed', { redeemedAt: at, redeemedShopName: 'Kape Uno' }, now)
    expect(copy).toContain('today at')
    expect(copy).toContain('at Kape Uno')
    expect(voucherReasonCopy('redeemed', {}, now)).toBe('It was already used. Each voucher works once.')
  })
  test('other reasons', () => {
    expect(voucherReasonTitle('not_found')).toBe('Code not found')
    expect(voucherReasonCopy('not_found', { cardName: 'Kape Card' })).toBe(COUNTER_NOT_FOUND_COPY)
    expect(voucherReasonCopy('own_voucher')).toContain('own reward')
    expect(voucherReasonCopy('void')).toContain('can’t be used')
    expect(voucherReasonCopy('expired', { expiresAt: new Date(2026, 11, 10, 9, 0).toISOString() }, now)).toContain('yesterday at')
    expect(voucherReasonCopy('expired')).toBe('It is past its use-by date.')
  })
  test('formatCounterTime', () => {
    expect(formatCounterTime(new Date(2026, 10, 3, 14, 14).toISOString(), now)).toStartWith('on Nov 3')
    expect(formatCounterTime(new Date(2025, 10, 3, 14, 14).toISOString(), now)).toContain('2025')
    expect(formatCounterTime('nope', now)).toBe('')
  })
})

describe('success and undo', () => {
  test('countdown', () => {
    const now = Date.parse('2026-12-11T10:00:00Z')
    expect(undoSecondsLeft('2026-12-11T10:02:00Z', now)).toBe(120)
    expect(undoSecondsLeft('2026-12-11T10:00:00.400Z', now)).toBe(1)
    expect(undoSecondsLeft('2026-12-11T09:59:00Z', now)).toBe(0)
    expect(undoSecondsLeft(null, now)).toBe(0)
    expect(formatCountdown(125)).toBe('2:05')
    expect(formatCountdown(0)).toBe('0:00')
    expect(formatCountdown(-4)).toBe('0:00')
  })
  test('success lines', () => {
    expect(stampSuccessTitle({ delta: 2, customer_name: 'Juan D.' })).toBe('Added 2 stamps for Juan D.')
    expect(stampSuccessLine({ stamps: 6, total_stamps: 10, completed: false, next_enrollment_id: null, next_reward: { id: 'r', at_stamp: 10, title: 'Cake' } }))
      .toBe('Now 6 of 10 · next: Cake at 10')
    expect(stampSuccessLine({ stamps: 10, total_stamps: 10, completed: true, next_enrollment_id: 'n', next_reward: null }))
      .toContain('fresh card')
    expect(undoneCopy({ delta: 2, stamps_before: 4, total_stamps: 10, voided_vouchers: 1 })).toContain('reward it unlocked was cancelled')
    expect(undoneCopy({ delta: 1, stamps_before: 4, total_stamps: 10 })).toBe('Removed 1 stamp. The card is back to 4 of 10.')
  })
})

describe('errors', () => {
  test('missing SQL', () => {
    expect(counterErrorCopy(new Error('Could not find the function public.lookup_loyalty_qr(p_payload, p_shop_id) in the schema cache')))
      .toContain('SQL editor')
  })
  test('network', () => {
    expect(counterErrorCopy(new TypeError('Failed to fetch'))).toContain('No connection')
  })
  test('server copy passes through, internals do not', () => {
    expect(counterErrorCopy({ message: 'You can’t stamp your own card.' })).toBe('You can’t stamp your own card.')
    expect(counterErrorCopy({ message: 'duplicate key value violates unique constraint' }, 'Nope')).toBe('Nope')
    expect(counterErrorCopy(null, 'Nope')).toBe('Nope')
    expect(counterErrorCopy({ message: 'You are not on the counter for this cafe.' })).toContain('invite you again')
  })
  test('lookup throttle', () => {
    expect(counterErrorCopy({ message: 'Too many attempts, wait a minute.' }))
      .toBe('Too many codes tried in a row. Wait a minute, then try again.')
  })
  test('visit limit copy passes through', () => {
    expect(counterErrorCopy({ message: 'This customer already got 3 stamps this visit.' }))
      .toBe('This customer already got 3 stamps this visit.')
  })
})

describe('idempotency', () => {
  let n = 0
  const make = () => `key-${++n}`
  test('same add reuses the key, a different one gets a fresh key', () => {
    const sig = stampSignature('kd:card:x', 'shop', 2)
    const first = idempotencyKeyFor(null, sig, make)
    expect(idempotencyKeyFor(first, sig, make)).toBe(first)
    const other = idempotencyKeyFor(first, stampSignature('kd:card:x', 'shop', 3), make)
    expect(other.key).not.toBe(first.key)
  })
  test('randomUuid falls back to getRandomValues', () => {
    const id = randomUuid({ getRandomValues: <T extends ArrayBufferView | null>(arr: T) => arr })
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(randomUuid()).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('join invite', () => {
  test('maps server errors', () => {
    expect(counterJoinErrorState(new Error('This invite link has expired or was already used. Ask the cafe for a new one.'))).toBe('expired')
    expect(counterJoinErrorState(new Error('This invite link is not valid.'))).toBe('invalid')
    expect(counterJoinErrorState(new Error('You made this invite. Send it to the person who works your counter.'))).toBe('own')
    expect(counterJoinErrorState(new Error('Admins cannot join a cafe counter. Use the admin portal instead.'))).toBe('admin')
    expect(counterJoinErrorState(new Error('One of these cafes already has 50 counter staff.'))).toBe('full')
    expect(counterJoinErrorState(new Error('This invite no longer covers any cafe. Ask the cafe for a new one.'))).toBe('no_cafes')
    expect(counterJoinErrorState(new Error('Cafe X has no free cashier seats on its Starter plan. Ask the owner to free a seat or upgrade.'))).toBe('seats_full')
    expect(counterJoinCopy('seats_full').title).toMatch(/cashier seats/i)
    expect(counterJoinErrorState(new Error('Failed to fetch'))).toBe('failed')
  })
  test('copy for every state', () => {
    for (const state of ['invalid', 'expired', 'own', 'admin', 'full', 'no_cafes', 'failed'] as const) {
      expect(counterJoinCopy(state).title.length).toBeGreaterThan(5)
    }
    expect(counterJoinSuccessCopy(['A'])).toBe('You can now add stamps and redeem rewards at A.')
    expect(counterJoinSuccessCopy(['A', 'B'])).toContain('A and B')
    expect(counterJoinSuccessCopy(['A', 'B', 'C'])).toContain('A, B, and C')
    expect(counterJoinSuccessCopy([])).toContain('at the counter')
  })
})
