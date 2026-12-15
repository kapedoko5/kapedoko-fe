import { describe, expect, test } from 'bun:test'
import type { AppNotification } from '../types/notification'
import {
  countUnread,
  formatNotificationTime,
  groupNotifications,
  markNotificationsRead,
  mergeNotifications,
  normalizeNotification,
  normalizeNotifications,
  normalizePreferences,
  notificationBadgeLabel,
  notificationBellLabel,
  notificationCategoryLabel,
  notificationCursor,
  notificationVisual,
  parseUnreadCount,
  resolveNotificationLink,
  safeNotificationPath,
  visibleNotificationCategories,
} from './notifications'

const local = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const NOW = local(2026, 12, 8, 15, 0)

function note(id: string, createdAt: number, extra: Partial<AppNotification> = {}): AppNotification {
  return {
    id,
    recipient_id: 'user-1',
    type: 'cafe.approved',
    category: 'submissions',
    title: 'Approved',
    body: 'Your cafe is on the map.',
    link: null,
    meta: {},
    read_at: null,
    created_at: new Date(createdAt).toISOString(),
    ...extra,
  }
}

describe('notification visuals', () => {
  test('outcome beats category', () => {
    expect(notificationVisual('cafe.approved', 'submissions')).toEqual({ icon: 'circle-check', tone: 'teal' })
    expect(notificationVisual('cafe.rejected', 'submissions')).toEqual({ icon: 'circle-x', tone: 'brick' })
    expect(notificationVisual('claim.verified', 'claims')).toEqual({ icon: 'badge-check', tone: 'teal' })
    expect(notificationVisual('claim.rejected', 'claims')).toEqual({ icon: 'shield-x', tone: 'brick' })
    expect(notificationVisual('review.removed', 'moderation')).toEqual({ icon: 'eye-off', tone: 'brick' })
    expect(notificationVisual('shop.name_accept', 'owner')).toEqual({ icon: 'circle-check', tone: 'teal' })
    expect(notificationVisual('owner.amenity_proof_rejected', 'owner')).toEqual({ icon: 'circle-x', tone: 'brick' })
    expect(notificationVisual('report.resolved', 'moderation')).toEqual({ icon: 'circle-check', tone: 'teal' })
    expect(notificationVisual('review.hidden', 'moderation')).toEqual({ icon: 'eye-off', tone: 'brick' })
    expect(notificationVisual('staff.new_claim', 'staff')).toEqual({ icon: 'inbox', tone: 'ink' })
  })

  test('falls back to the category mark, then a plain bell', () => {
    expect(notificationVisual('claim.submitted', 'staff')).toEqual({ icon: 'inbox', tone: 'ink' })
    expect(notificationVisual('listing.updated', 'owner')).toEqual({ icon: 'pencil', tone: 'teal' })
    expect(notificationVisual(undefined, 'nope')).toEqual({ icon: 'bell', tone: 'ink' })
  })

  test('stamp card events', () => {
    expect(notificationVisual('loyalty.stamped', 'loyalty')).toEqual({ icon: 'badge-check', tone: 'orange' })
    expect(notificationVisual('loyalty.reward_unlocked', 'loyalty')).toEqual({ icon: 'badge-check', tone: 'teal' })
    expect(notificationVisual('loyalty.voucher_redeemed', 'loyalty')).toEqual({ icon: 'circle-check', tone: 'teal' })
    expect(notificationCategoryLabel('loyalty')).toBe('Stamp cards')
  })

  test('labels categories', () => {
    expect(notificationCategoryLabel('claims')).toBe('Ownership claims')
    expect(notificationCategoryLabel('mystery')).toBe('Updates')
  })
})

describe('relative time', () => {
  test('minutes and hours', () => {
    expect(formatNotificationTime(new Date(NOW - 10_000).toISOString(), NOW)).toBe('Just now')
    expect(formatNotificationTime(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe('5m ago')
    expect(formatNotificationTime(new Date(NOW - 2 * 3_600_000).toISOString(), NOW)).toBe('2h ago')
  })

  test('days and dates', () => {
    expect(formatNotificationTime(new Date(local(2026, 12, 7, 9)).toISOString(), NOW)).toBe('Yesterday')
    expect(formatNotificationTime(new Date(local(2026, 12, 4, 9)).toISOString(), NOW)).toBe('4d ago')
    expect(formatNotificationTime(new Date(local(2026, 3, 4, 9)).toISOString(), NOW)).toBe('Mar 4')
    expect(formatNotificationTime(new Date(local(2025, 3, 4, 9)).toISOString(), NOW)).toBe('Mar 4, 2025')
  })

  test('bad input and future clocks', () => {
    expect(formatNotificationTime('not a date', NOW)).toBe('')
    expect(formatNotificationTime(new Date(NOW + 60_000).toISOString(), NOW)).toBe('Just now')
  })
})

describe('badge', () => {
  test('caps at 9+', () => {
    expect(notificationBadgeLabel(0)).toBe('')
    expect(notificationBadgeLabel(3)).toBe('3')
    expect(notificationBadgeLabel(9)).toBe('9')
    expect(notificationBadgeLabel(10)).toBe('9+')
    expect(notificationBadgeLabel(Number.NaN)).toBe('')
  })

  test('bell label reads the real count', () => {
    expect(notificationBellLabel(3)).toBe('Notifications, 3 unread')
    expect(notificationBellLabel(42)).toBe('Notifications, 42 unread')
    expect(notificationBellLabel(0)).toBe('Notifications')
  })
})

describe('link safety', () => {
  test('keeps in-app paths', () => {
    expect(safeNotificationPath('/app/cafes/abc')).toBe('/app/cafes/abc')
    expect(safeNotificationPath('/owner/claims?tab=open')).toBe('/owner/claims?tab=open')
    expect(safeNotificationPath('/admin/requests#top')).toBe('/admin/requests#top')
  })

  test('refuses anything off-app', () => {
    for (const bad of [
      'https://evil.test/app',
      '//evil.test/app',
      '/\\evil.test',
      '/%2F%2Fevil.test',
      'javascript:alert(1)',
      '/app/../login',
      '/login',
      '/owner/login',
      '/privacy',
      '/',
      'app/profile',
      '/app/ profile',
      null,
      42,
    ]) {
      expect(safeNotificationPath(bad)).toBeNull()
    }
  })

  test('stamp card links stay in the wallet', () => {
    expect(safeNotificationPath('/app/wallet')).toBe('/app/wallet')
    expect(safeNotificationPath('/app/wallet?card=abc')).toBe('/app/wallet?card=abc')
    expect(safeNotificationPath('/app/wallet/../../login')).toBeNull()
    expect(resolveNotificationLink(null, 'loyalty')).toBe('/app/wallet')
    expect(resolveNotificationLink('https://evil.test/app/wallet', 'loyalty')).toBe('/app/wallet')
  })

  test('falls back per category', () => {
    expect(resolveNotificationLink('https://evil.test', 'claims')).toBe('/app/profile')
    expect(resolveNotificationLink(null, 'owner')).toBe('/owner')
    expect(resolveNotificationLink(null, 'staff')).toBe('/admin')
    expect(resolveNotificationLink(null, 'unknown')).toBe('/app/notifications')
    expect(resolveNotificationLink('/app/cafes/1', 'staff')).toBe('/app/cafes/1')
  })
})

describe('grouping and list state', () => {
  test('splits Today and Earlier, newest first', () => {
    const groups = groupNotifications([
      note('a', local(2026, 12, 7, 23)),
      note('b', local(2026, 12, 8, 9)),
      note('c', local(2026, 12, 8, 14)),
    ], NOW)
    expect(groups.map((group) => group.label)).toEqual(['Today', 'Earlier'])
    expect(groups[0]!.items.map((item) => item.id)).toEqual(['c', 'b'])
    expect(groups[1]!.items.map((item) => item.id)).toEqual(['a'])
    expect(groupNotifications([], NOW)).toEqual([])
  })

  test('merge dedupes and keeps order', () => {
    const merged = mergeNotifications(
      [note('a', NOW - 1000), note('b', NOW - 5000)],
      [note('a', NOW - 1000, { read_at: 'x' }), note('c', NOW)],
    )
    expect(merged.map((item) => item.id)).toEqual(['c', 'a', 'b'])
    expect(merged[1]!.read_at).toBe('x')
  })

  test('marks read without touching older read times', () => {
    const items = [note('a', NOW), note('b', NOW, { read_at: 'before' }), note('c', NOW)]
    const one = markNotificationsRead(items, ['a'], 'now')
    expect(one.map((item) => item.read_at)).toEqual(['now', 'before', null])
    const all = markNotificationsRead(items, null, 'now')
    expect(all.map((item) => item.read_at)).toEqual(['now', 'before', 'now'])
    expect(countUnread(items)).toBe(2)
    expect(countUnread(all)).toBe(0)
  })

  test('cursor is the oldest created_at', () => {
    expect(notificationCursor([note('a', NOW), note('b', NOW - 9000)])).toBe(new Date(NOW - 9000).toISOString())
    expect(notificationCursor([])).toBeNull()
  })
})

describe('row parsing', () => {
  test('normalizes rows and drops junk', () => {
    expect(normalizeNotification({ id: 1 })).toBeNull()
    const row = normalizeNotification({
      id: 'n1',
      created_at: '2026-12-08T00:00:00Z',
      category: 'claims',
      title: '',
      meta: [1],
      link: 5,
    })
    expect(row).toMatchObject({ id: 'n1', category: 'claims', title: 'Update', meta: {}, link: null, read_at: null })
    expect(normalizeNotifications([null, { id: 'x', created_at: '2026-12-08T00:00:00Z' }])).toHaveLength(1)
  })

  test('unread count accepts the RPC shapes', () => {
    expect(parseUnreadCount(4)).toBe(4)
    expect(parseUnreadCount('7')).toBe(7)
    expect(parseUnreadCount([2])).toBe(2)
    expect(parseUnreadCount(null)).toBe(0)
    expect(parseUnreadCount(-3)).toBe(0)
  })

  test('preferences fill every category', () => {
    const prefs = normalizePreferences([{ category: 'claims', muted: true }, { category: 'bogus', muted: true }])
    expect(prefs).toHaveLength(6)
    expect(prefs.find((pref) => pref.category === 'claims')?.muted).toBe(true)
    expect(prefs.find((pref) => pref.category === 'staff')?.muted).toBe(false)
    expect(normalizePreferences([{ category: 'loyalty', muted: true }]).find((pref) => pref.category === 'loyalty')?.muted).toBe(true)
  })

  test('settings hide staff and owner rows by role', () => {
    expect(visibleNotificationCategories({ isStaff: false, isOwner: false })).toEqual(['submissions', 'claims', 'moderation', 'loyalty'])
    expect(visibleNotificationCategories({ isStaff: true, isOwner: false })).toContain('staff')
    expect(visibleNotificationCategories({ isStaff: false, isOwner: true })).toContain('owner')
  })
})
