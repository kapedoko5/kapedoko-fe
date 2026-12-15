import { describe, expect, test } from 'bun:test'
import type { OwnerLoyaltyCard } from '../types/loyalty'
import { loyaltyCardErrors } from './loyalty-cards'
import {
  loyaltyDraftFromCard,
  loyaltyEndsEarlierError,
  loyaltyScopeForCard,
  loyaltyStateLabel,
  newLoyaltyDraft,
  openRewardStamps,
  ownerEndCardMessage,
  ownerStampCardEditPath,
  staffInviteOrigin,
  staffInvitePath,
  staffInviteUrl,
  syncLoyaltyRewards,
} from './owner-loyalty'

const ID = '11111111-1111-4111-8111-111111111111'
const NOW = new Date('2026-12-12T04:10:00Z')

describe('owner stamp card helpers', () => {
  test('starts a new draft on the next hour with a reward when full', () => {
    const draft = newLoyaltyDraft(NOW)
    expect(draft.startsAt).toBe('2026-12-12T05:00:00.000Z')
    expect(new Date(draft.endsAt).getTime() - new Date(draft.startsAt).getTime()).toBe(90 * 86_400_000)
    expect(draft.rewards).toEqual([{ atStamp: 10, title: '', details: '' }])
    const errors = loyaltyCardErrors({ ...draft, name: 'Kape Card', rewards: [{ atStamp: 10, title: 'Free latte', details: '' }] }, NOW)
    expect(Object.values(errors).every((value) => value === null)).toBe(true)
  })

  test('keeps rewards in line with the mode and stamp count', () => {
    const rewards = [
      { atStamp: 3, title: 'Cookie', details: '' },
      { atStamp: 10, title: 'Latte', details: 'Any size' },
    ]
    expect(syncLoyaltyRewards(rewards, 8, 'completion')).toEqual([{ atStamp: 8, title: 'Latte', details: 'Any size' }])
    expect(syncLoyaltyRewards(rewards, 8, 'milestones')).toEqual([{ atStamp: 3, title: 'Cookie', details: '' }])
    expect(syncLoyaltyRewards([], 6, 'milestones')).toEqual([{ atStamp: 6, title: '', details: '' }])
    expect(openRewardStamps(rewards, 4)).toEqual([1, 2, 4])
  })

  test('only lets a locked card end later', () => {
    const before = '2027-01-10T00:00:00.000Z'
    expect(loyaltyEndsEarlierError(before, '2027-01-01T00:00:00.000Z', true)).toMatch(/later/)
    expect(loyaltyEndsEarlierError(before, '2027-02-01T00:00:00.000Z', true)).toBeNull()
    expect(loyaltyEndsEarlierError(before, '2027-01-01T00:00:00.000Z', false)).toBeNull()
  })

  test('picks a scope from the card cafes', () => {
    expect(loyaltyScopeForCard(['a'], ['a'])).toBe('one')
    expect(loyaltyScopeForCard(['a', 'b'], ['a', 'b'])).toBe('all')
    expect(loyaltyScopeForCard(['a', 'b', 'c'], ['b'])).toBe('one')
    expect(loyaltyScopeForCard(['a', 'b', 'c'], ['a', 'b', 'x'])).toBe('several')
  })

  test('builds invite links and edit paths', () => {
    expect(staffInvitePath('abc_DEF-123')).toBe('/app/counter/join/abc_DEF-123')
    expect(staffInviteUrl('https://kapedoko.com/', 'tok')).toBe('https://kapedoko.com/app/counter/join/tok')
    expect(staffInviteOrigin('http://localhost:3000', 'https://kapedoko.com')).toBe('http://localhost:3000')
    expect(staffInviteOrigin('capacitor://localhost', 'https://kapedoko.com')).toBe('https://kapedoko.com')
    expect(staffInviteOrigin(null, 'https://kapedoko.com')).toBe('https://kapedoko.com')
    expect(staffInviteOrigin('https://localhost', 'https://kapedoko.com', true)).toBe('https://kapedoko.com')
    expect(ownerStampCardEditPath(ID)).toBe(`/owner/stamp-cards/${ID}`)
    expect(ownerStampCardEditPath('new')).toBe('/owner/stamp-cards')
  })

  test('labels state and warns about holders when ending', () => {
    expect(loyaltyStateLabel('live')).toBe('Live')
    expect(loyaltyStateLabel('scheduled')).toBe('Scheduled')
    expect(loyaltyStateLabel('inactive')).toBe('Paused by plan')
    expect(loyaltyStateLabel('ended')).toBe('Ended')
    expect(ownerEndCardMessage(0)).not.toMatch(/customer/)
    expect(ownerEndCardMessage(1)).toMatch(/1 customer keeps/)
    expect(ownerEndCardMessage(5)).toMatch(/5 customers keep/)
  })

  test('turns a listed card back into a draft', () => {
    const card = {
      id: ID,
      name: 'Kape Card',
      event_label: null,
      terms: null,
      background_key: 'stamp-cards/u/a.jpg',
      text_hex: '#FFFFFF',
      accent_hex: '#D9793B',
      scrim: true,
      total_stamps: 10,
      reward_mode: 'milestones',
      max_stamps_per_visit: 3,
      repeatable: true,
      voucher_grace_days: 14,
      starts_at: '2026-12-12T00:00:00Z',
      ends_at: '2027-01-12T00:00:00Z',
      enabled: true,
      cancelled_at: null,
      created_at: '2026-12-11T00:00:00Z',
      updated_at: '2026-12-11T00:00:00Z',
      state: 'live',
      can_edit: true,
      locked: false,
      rewards: [
        { id: 'r2', at_stamp: 10, title: 'Latte', details: null },
        { id: 'r1', at_stamp: 5, title: 'Cookie', details: 'Any' },
      ],
      shops: [],
      stats: { holders: 0, active_holders: 0, completed: 0, stamps_given: 0, vouchers_issued: 0, vouchers_redeemed: 0 },
    } satisfies OwnerLoyaltyCard
    const draft = loyaltyDraftFromCard(card)
    expect(draft.eventLabel).toBe('')
    expect(draft.rewards.map((reward) => reward.atStamp)).toEqual([5, 10])
    expect(draft.rewards[1]?.details).toBe('')
  })
})
