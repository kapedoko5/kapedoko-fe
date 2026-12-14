import { describe, expect, test } from 'bun:test'
import { ADMIN_NAV, adminBackNav, adminNavIdFromPath, staffNav } from './admin-nav'

describe('admin routes', () => {
  test('covers every portal section under /admin', () => {
    const hrefs = ADMIN_NAV.map((item) => item.href)
    expect(hrefs).toEqual([
      '/admin',
      '/admin/analytics',
      '/admin/cafes',
      '/admin/audits',
      '/admin/verifications',
      '/admin/requests',
      '/admin/claims',
      '/admin/partnerships',
      '/admin/ads',
      '/admin/events',
      '/admin/badges',
      '/admin/stamp-cards',
      '/admin/vibe-tags',
      '/admin/price-marks',
      '/admin/theme',
      '/admin/users',
      '/admin/moderation',
    ])
    expect(ADMIN_NAV.every((item) => item.href === '/admin' || item.href.startsWith('/admin/'))).toBe(true)
  })

  test('keeps nested cafe routes on the cafes section', () => {
    expect(adminNavIdFromPath('/admin/cafes/abc-123')).toBe('cafes')
    expect(adminNavIdFromPath('/admin/cafes/import')).toBe('cafes')
    expect(adminNavIdFromPath('/admin/audits/new')).toBe('audits')
    expect(adminNavIdFromPath('/admin/verifications')).toBe('verifications')
    expect(adminNavIdFromPath('/admin/verifications/abc')).toBe('verifications')
    expect(adminNavIdFromPath('/admin/cafes/abc-123/audits')).toBe('audits')
    expect(adminNavIdFromPath('/admin/requests?id=1')).toBe('requests')
    expect(adminNavIdFromPath('/admin/claims')).toBe('claims')
    expect(adminNavIdFromPath('/admin/moderation')).toBe('moderation')
    expect(adminNavIdFromPath('/admin/users')).toBe('users')
    expect(adminNavIdFromPath('/admin/events')).toBe('events')
    expect(adminNavIdFromPath('/admin/events/new')).toBe('events')
    expect(adminNavIdFromPath('/admin/badges')).toBe('badges')
    expect(adminNavIdFromPath('/admin/badges/new')).toBe('badges')
    expect(adminNavIdFromPath('/admin/stamp-cards')).toBe('stamp-cards')
    expect(adminNavIdFromPath('/admin/stamp-cards/new')).toBe('stamp-cards')
    expect(adminNavIdFromPath('/admin/stamp-cards/staff')).toBe('stamp-cards')
    expect(adminNavIdFromPath('/admin/vibe-tags')).toBe('vibe-tags')
    expect(adminNavIdFromPath('/admin/vibe-tags/new')).toBe('vibe-tags')
    expect(adminNavIdFromPath('/admin/price-marks')).toBe('price-marks')
    expect(adminNavIdFromPath('/admin/theme')).toBe('theme')
    expect(adminNavIdFromPath('/admin')).toBe('dashboard')
    expect(adminNavIdFromPath('/admin/analytics')).toBe('analytics')
    expect(adminNavIdFromPath('/admin/analytics/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toBe('analytics')
  })

  test('auditors only see audits and proofs', () => {
    expect(staffNav('auditor').map((item) => item.id)).toEqual(['audits', 'verifications'])
    expect(staffNav('admin').map((item) => item.id)).toContain('cafes')
    expect(staffNav('admin').map((item) => item.id)).toContain('analytics')
    expect(staffNav('admin').map((item) => item.id)).toContain('verifications')
    expect(staffNav('auditor').map((item) => item.id)).not.toContain('analytics')
    expect(staffNav('auditor').map((item) => item.id)).not.toContain('stamp-cards')
    expect(staffNav('admin').map((item) => item.id)).toContain('stamp-cards')
  })

  test('nested cafe pages return to the cafes index', () => {
    expect(adminBackNav('/admin/cafes')).toBeNull()
    expect(adminBackNav('/admin/cafes/new')).toEqual({ to: '/admin/cafes', label: 'Cafes' })
    expect(adminBackNav('/admin/cafes/import')).toEqual({ to: '/admin/cafes', label: 'Cafes' })
    expect(adminBackNav('/admin/cafes/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/cafes',
      label: 'Cafes',
    })
  })

  test('nested audit pages return to the audits index or cafe history', () => {
    const shop = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    expect(adminBackNav('/admin/audits')).toBeNull()
    expect(adminBackNav('/admin/audits/new')).toEqual({ to: '/admin/audits', label: 'Audits' })
    expect(adminBackNav('/admin/audits/new', { shop })).toEqual({
      to: `/admin/audits/${shop}`,
      label: 'Cafe audits',
    })
    expect(adminBackNav(`/admin/audits/new?shop=${shop}&corrects=1`, { shop })).toEqual({
      to: `/admin/audits/${shop}`,
      label: 'Cafe audits',
    })
    expect(adminBackNav('/admin/audits/new', { shop: 'not-a-shop' })).toEqual({
      to: '/admin/audits',
      label: 'Audits',
    })
    expect(adminBackNav(`/admin/audits/${shop}`)).toEqual({ to: '/admin/audits', label: 'Audits' })
    expect(adminBackNav('/admin/verifications')).toBeNull()
    expect(adminBackNav('/admin/verifications/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/verifications',
      label: 'Proofs',
    })
  })

  test('nested event pages return to the events index', () => {
    expect(adminBackNav('/admin/events')).toBeNull()
    expect(adminBackNav('/admin/events/new')).toEqual({ to: '/admin/events', label: 'Events' })
    expect(adminBackNav('/admin/events/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/events',
      label: 'Events',
    })
  })

  test('nested badge pages return to the badges index', () => {
    expect(adminBackNav('/admin/badges')).toBeNull()
    expect(adminBackNav('/admin/badges/new')).toEqual({ to: '/admin/badges', label: 'Badges' })
    expect(adminBackNav('/admin/badges/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/badges',
      label: 'Badges',
    })
  })

  test('nested stamp card pages return to the stamp cards index', () => {
    expect(adminBackNav('/admin/stamp-cards')).toBeNull()
    expect(adminBackNav('/admin/stamp-cards/new')).toEqual({ to: '/admin/stamp-cards', label: 'Stamp cards' })
    expect(adminBackNav('/admin/stamp-cards/staff')).toEqual({ to: '/admin/stamp-cards', label: 'Stamp cards' })
    expect(adminBackNav('/admin/stamp-cards/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/stamp-cards',
      label: 'Stamp cards',
    })
  })

  test('nested vibe tag pages return to the vibe tags index', () => {
    expect(adminBackNav('/admin/vibe-tags')).toBeNull()
    expect(adminBackNav('/admin/vibe-tags/new')).toEqual({ to: '/admin/vibe-tags', label: 'Vibe tags' })
    expect(adminBackNav('/admin/vibe-tags/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/vibe-tags',
      label: 'Vibe tags',
    })
  })

  test('nested cafe analytics return to the analytics index', () => {
    expect(adminBackNav('/admin/analytics')).toBeNull()
    expect(adminBackNav('/admin/analytics/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')).toEqual({
      to: '/admin/analytics',
      label: 'Analytics',
    })
  })

  test('section indexes do not grow a back control', () => {
    expect(adminBackNav('/admin')).toBeNull()
    expect(adminBackNav('/admin/requests')).toBeNull()
    expect(adminBackNav('/admin/claims')).toBeNull()
    expect(adminBackNav('/admin/users')).toBeNull()
    expect(adminBackNav('/admin/events')).toBeNull()
    expect(adminBackNav('/admin/badges')).toBeNull()
    expect(adminBackNav('/admin/stamp-cards')).toBeNull()
    expect(adminBackNav('/admin/vibe-tags')).toBeNull()
    expect(adminBackNav('/admin/price-marks')).toBeNull()
    expect(adminBackNav('/admin/theme')).toBeNull()
    expect(adminBackNav('/admin/verifications')).toBeNull()
  })
})
