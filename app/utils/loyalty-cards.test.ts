import { describe, expect, test } from 'bun:test'
import type { LoyaltyCardDraft } from '../types/loyalty'
import {
  LOYALTY_CARD_COLUMNS,
  LOYALTY_CARD_SELECT,
  LOYALTY_IMAGE_MAX_BYTES,
  LOYALTY_SQL_FILES,
  lockedFields,
  loyaltyCafeError,
  loyaltyCardErrors,
  loyaltyCardHasErrors,
  loyaltyCardPayload,
  loyaltyCardState,
  loyaltyContrastWarning,
  loyaltyFileError,
  loyaltyRewardsError,
  loyaltyRewardsPayload,
  loyaltyShopIds,
  missingLoyaltySqlCopy,
  nextReward,
  rewardsCrossed,
} from './loyalty-cards'

const NOW = new Date('2026-12-12T04:00:00Z')
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000).toISOString()

const draft = (overrides: Partial<LoyaltyCardDraft> = {}): LoyaltyCardDraft => ({
  id: null,
  name: 'Kape Card',
  eventLabel: '',
  terms: '',
  backgroundKey: null,
  textHex: '#FFFFFF',
  accentHex: '#D9793B',
  scrim: false,
  totalStamps: 10,
  rewardMode: 'milestones',
  maxStampsPerVisit: 3,
  repeatable: true,
  voucherGraceDays: 14,
  startsAt: hours(-1),
  endsAt: hours(24 * 30),
  rewards: [
    { atStamp: 5, title: 'Free pastry', details: '' },
    { atStamp: 8, title: 'Free coffee', details: 'Any size' },
  ],
  ...overrides,
})

const rewards = [
  { at_stamp: 8, title: 'Free coffee' },
  { at_stamp: 5, title: 'Free pastry' },
  { at_stamp: 10, title: 'Mug' },
]

describe('card form errors', () => {
  test('a good draft has no errors', () => {
    expect(loyaltyCardHasErrors(draft(), NOW)).toBe(false)
    expect(Object.values(loyaltyCardErrors(draft(), NOW)).every((value) => value === null)).toBe(true)
  })

  test('copy limits', () => {
    expect(loyaltyCardErrors(draft({ name: ' ' }), NOW).name).toBe('Name the card.')
    expect(loyaltyCardErrors(draft({ name: 'K' }), NOW).name).toBe('Use at least 2 characters.')
    expect(loyaltyCardErrors(draft({ name: 'x'.repeat(61) }), NOW).name).toBe('Keep the name under 60 characters.')
    expect(loyaltyCardErrors(draft({ eventLabel: 'x'.repeat(81) }), NOW).eventLabel).toContain('80')
    expect(loyaltyCardErrors(draft({ terms: 'x'.repeat(501) }), NOW).terms).toContain('500')
  })

  test('colors use the cafe theme hex rule', () => {
    expect(loyaltyCardErrors(draft({ textHex: 'fff' }), NOW).textHex).toBe('Use a hex color like #D9793B.')
    expect(loyaltyCardErrors(draft({ accentHex: '#12345G' }), NOW).accentHex).not.toBeNull()
    expect(loyaltyCardErrors(draft({ accentHex: '#abcdef' }), NOW).accentHex).toBeNull()
  })

  test('rules ranges', () => {
    expect(loyaltyCardErrors(draft({ totalStamps: 1 }), NOW).totalStamps).toBe('Use 2 to 30 stamps.')
    expect(loyaltyCardErrors(draft({ totalStamps: 31 }), NOW).totalStamps).not.toBeNull()
    expect(loyaltyCardErrors(draft({ totalStamps: 9.5 }), NOW).totalStamps).not.toBeNull()
    expect(loyaltyCardErrors(draft({ maxStampsPerVisit: 0 }), NOW).maxStampsPerVisit).not.toBeNull()
    expect(loyaltyCardErrors(draft({ maxStampsPerVisit: 11 }), NOW).maxStampsPerVisit).not.toBeNull()
    expect(loyaltyCardErrors(draft({ voucherGraceDays: -1 }), NOW).voucherGraceDays).not.toBeNull()
    expect(loyaltyCardErrors(draft({ voucherGraceDays: 0 }), NOW).voucherGraceDays).toBeNull()
  })

  test('window: end after start; new cards must end in the future', () => {
    expect(loyaltyCardErrors(draft({ endsAt: hours(-2) }), NOW).window).toBe('Choose a card end after the start.')
    expect(loyaltyCardErrors(draft({ startsAt: hours(-48), endsAt: hours(-24) }), NOW).window).toBe('Choose a card end in the future.')
    expect(loyaltyCardErrors(draft({ id: 'c1', startsAt: hours(-48), endsAt: hours(-24) }), NOW).window).toBeNull()
    expect(loyaltyCardErrors(draft({ startsAt: 'nope' }), NOW).window).toBe('Choose a card start and end time.')
  })

  test('rewards', () => {
    expect(loyaltyRewardsError([], 10, 'milestones')).toBe('Add at least one reward.')
    expect(loyaltyRewardsError([{ atStamp: 11, title: 'x', details: '' }], 10, 'milestones')).toContain('between stamp 1 and stamp 10')
    expect(loyaltyRewardsError([{ atStamp: 0, title: 'x', details: '' }], 10, 'milestones')).not.toBeNull()
    expect(loyaltyRewardsError([
      { atStamp: 5, title: 'a', details: '' },
      { atStamp: 5, title: 'b', details: '' },
    ], 10, 'milestones')).toBe('Only one reward per stamp number.')
    expect(loyaltyRewardsError([{ atStamp: 5, title: '  ', details: '' }], 10, 'milestones')).toBe('Give each reward a title.')
    expect(loyaltyRewardsError([{ atStamp: 5, title: 'x', details: 'y'.repeat(281) }], 10, 'milestones')).toContain('280')
  })

  test('completion cards have one reward on the last stamp', () => {
    expect(loyaltyRewardsError([{ atStamp: 10, title: 'Free drink', details: '' }], 10, 'completion')).toBeNull()
    expect(loyaltyRewardsError([{ atStamp: 9, title: 'Free drink', details: '' }], 10, 'completion')).toContain('exactly one reward, on stamp 10')
    expect(loyaltyRewardsError([
      { atStamp: 5, title: 'a', details: '' },
      { atStamp: 10, title: 'b', details: '' },
    ], 10, 'completion')).not.toBeNull()
  })
})

describe('card state', () => {
  const card = { enabled: true, cancelled_at: null, starts_at: hours(-1), ends_at: hours(1) }

  test('live, scheduled, ended', () => {
    expect(loyaltyCardState(card, NOW)).toBe('live')
    expect(loyaltyCardState({ ...card, starts_at: hours(1), ends_at: hours(2) }, NOW)).toBe('scheduled')
    expect(loyaltyCardState({ ...card, ends_at: hours(-0.5) }, NOW)).toBe('ended')
    expect(loyaltyCardState({ ...card, cancelled_at: hours(-0.1) }, NOW)).toBe('ended')
    expect(loyaltyCardState({ ...card, enabled: false }, NOW)).toBe('ended')
    expect(loyaltyCardState({ ...card, starts_at: 'bad' }, NOW)).toBe('ended')
  })

  test('the end instant is already ended', () => {
    expect(loyaltyCardState({ ...card, ends_at: NOW.toISOString() }, NOW)).toBe('ended')
    expect(loyaltyCardState({ ...card, starts_at: NOW.toISOString() }, NOW)).toBe('live')
  })
})

describe('rewards math', () => {
  test('crossed rewards between two stamp counts', () => {
    expect(rewardsCrossed(3, 5, rewards).map((r) => r.at_stamp)).toEqual([5])
    expect(rewardsCrossed(4, 10, rewards).map((r) => r.at_stamp)).toEqual([5, 8, 10])
    expect(rewardsCrossed(5, 7, rewards)).toEqual([])
    expect(rewardsCrossed(5, 5, rewards)).toEqual([])
    expect(rewardsCrossed(8, 5, rewards)).toEqual([])
  })

  test('next reward ahead', () => {
    expect(nextReward(0, rewards)?.title).toBe('Free pastry')
    expect(nextReward(5, rewards)?.title).toBe('Free coffee')
    expect(nextReward(9, rewards)?.title).toBe('Mug')
    expect(nextReward(10, rewards)).toBeNull()
    expect(nextReward(0, [])).toBeNull()
  })
})

describe('lock rule', () => {
  test('nothing is locked before anyone joins', () => {
    expect(lockedFields(false)).toEqual([])
  })

  test('rules freeze once customers join', () => {
    expect(lockedFields(true)).toEqual(['totalStamps', 'rewardMode', 'rewardStamps', 'startsAt'])
  })
})

describe('cafe targeting', () => {
  const owned = ['a', 'b', 'c']

  test('a single owned cafe always targets it', () => {
    expect(loyaltyShopIds({ ownedIds: ['a'], scope: 'several', oneId: '', severalIds: [] })).toEqual(['a'])
  })

  test('one, several, all', () => {
    expect(loyaltyShopIds({ ownedIds: owned, scope: 'one', oneId: 'b', severalIds: [] })).toEqual(['b'])
    expect(loyaltyShopIds({ ownedIds: owned, scope: 'several', oneId: '', severalIds: ['c', 'a', 'c'] })).toEqual(['c', 'a'])
    expect(loyaltyShopIds({ ownedIds: owned, scope: 'all', oneId: '', severalIds: [] })).toEqual(owned)
  })

  test('never targets cafes you do not own', () => {
    expect(loyaltyShopIds({ ownedIds: owned, scope: 'one', oneId: 'z', severalIds: [] })).toEqual([])
    expect(loyaltyShopIds({ ownedIds: owned, scope: 'several', oneId: '', severalIds: ['z', 'b'] })).toEqual(['b'])
    expect(loyaltyShopIds({ ownedIds: [], scope: 'all', oneId: '', severalIds: ['a'] })).toEqual([])
    expect(loyaltyCafeError([])).toBe('Choose at least one cafe.')
    expect(loyaltyCafeError(['a'])).toBeNull()
  })
})

describe('card image', () => {
  test('JPG, PNG, or WebP under 4 MB', () => {
    expect(loyaltyFileError(null)).toBeNull()
    expect(loyaltyFileError(null, true)).toBe('Upload a card image.')
    expect(loyaltyFileError(new File(['x'], 'a.gif', { type: 'image/gif' }))).toBe('Use a JPG, PNG, or WebP image.')
    expect(loyaltyFileError(new File(['x'], 'a.webp', { type: 'image/webp' }))).toBeNull()
    const big = new File([new Uint8Array(LOYALTY_IMAGE_MAX_BYTES + 1)], 'a.jpg', { type: 'image/jpeg' })
    expect(loyaltyFileError(big)).toBe('Keep the image under 4 MB.')
  })
})

describe('contrast warning', () => {
  test('warns on low contrast only', () => {
    expect(loyaltyContrastWarning('#FFFFFF', '#000000')).toBeNull()
    expect(loyaltyContrastWarning('#FFFFFF', '#F2F2F2')).not.toBeNull()
    expect(loyaltyContrastWarning('nope', '#000000')).toBeNull()
  })
})

describe('missing SQL copy', () => {
  test('names every migration in order for loyalty errors', () => {
    const copy = missingLoyaltySqlCopy('Could not find the function public.list_my_wallet in the schema cache')
    expect(copy).toContain(LOYALTY_SQL_FILES.join(', '))
    expect(missingLoyaltySqlCopy('relation "public.loyalty_cards" does not exist')).not.toBeNull()
    expect(missingLoyaltySqlCopy('function public.accept_staff_invite(text) does not exist')).not.toBeNull()
  })

  test('ignores ordinary errors', () => {
    expect(missingLoyaltySqlCopy('Total stamps are locked once customers join this card.')).toBeNull()
    expect(missingLoyaltySqlCopy('new row violates check constraint "loyalty_cards_name_len"')).toBeNull()
    expect(missingLoyaltySqlCopy('relation "public.events" does not exist')).toBeNull()
  })
})

describe('RPC payloads', () => {
  test('card payload trims and uppercases', () => {
    const payload = loyaltyCardPayload(draft({ name: '  Kape   Card ', eventLabel: ' ', textHex: '#ffffff', id: 'c1' }))
    expect(payload).toMatchObject({ id: 'c1', name: 'Kape Card', event_label: null, terms: null, text_hex: '#FFFFFF' })
    expect('id' in loyaltyCardPayload(draft())).toBe(false)
  })

  test('rewards payload sorts by stamp', () => {
    expect(loyaltyRewardsPayload([
      { atStamp: 8, title: ' Free  coffee ', details: ' Any size ' },
      { atStamp: 5, title: 'Free pastry', details: '' },
    ])).toEqual([
      { at_stamp: 5, title: 'Free pastry', details: null },
      { at_stamp: 8, title: 'Free coffee', details: 'Any size' },
    ])
  })
})

describe('LOYALTY_CARD_COLUMNS', () => {
  test('matches the column grant: never created_by / updated_by', () => {
    expect(LOYALTY_CARD_COLUMNS).not.toContain('created_by' as never)
    expect(LOYALTY_CARD_COLUMNS).not.toContain('updated_by' as never)
    expect(LOYALTY_CARD_COLUMNS).toHaveLength(19)
    expect(LOYALTY_CARD_SELECT).toStartWith('id, name, ')
    expect(LOYALTY_CARD_SELECT).not.toContain('*')
  })
})
