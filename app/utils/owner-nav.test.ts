import { describe, expect, test } from 'bun:test'
import {
  formatOwnerDate,
  isOwnerDeskPath,
  isOwnerLoginPath,
  OWNER_NAV,
  ownerNavGroups,
  ownerBackNav,
  ownerCafeEditPath,
  ownerCafeVerifyPath,
  ownerNavIdFromPath,
} from './owner-nav'

describe('owner nav', () => {
  test('maps nested cafe routes to the cafes section', () => {
    expect(ownerNavIdFromPath('/owner')).toBe('desk')
    expect(ownerNavIdFromPath('/owner/cafes')).toBe('cafes')
    expect(ownerNavIdFromPath('/owner/cafes/abc')).toBe('cafes')
    expect(ownerNavIdFromPath('/owner/analytics')).toBe('analytics')
    expect(ownerNavIdFromPath('/owner/ads')).toBe('ads')
    expect(OWNER_NAV.find((item) => item.id === 'ads')?.label).toBe('Ad Poster')
    expect(ownerNavIdFromPath('/owner/theme')).toBe('theme')
    expect(ownerNavIdFromPath('/owner/claims')).toBe('claims')
    expect(OWNER_NAV.map((item) => item.id)).toContain('theme')
    expect(OWNER_NAV.find((item) => item.id === 'theme')?.href).toBe('/owner/theme')
    expect(ownerNavIdFromPath('/owner/claims/?x=1')).toBe('claims')
    expect(ownerNavIdFromPath('/owner/stamp-cards')).toBe('stamp-cards')
    expect(ownerNavIdFromPath('/owner/stamp-cards/new')).toBe('stamp-cards')
    expect(ownerNavIdFromPath('/owner/stamp-cards/11111111-1111-4111-8111-111111111111')).toBe('stamp-cards')
    expect(ownerNavIdFromPath('/owner/staff')).toBe('staff')
    expect(OWNER_NAV.find((item) => item.id === 'stamp-cards')).toEqual({
      id: 'stamp-cards',
      label: 'Stamp cards',
      href: '/owner/stamp-cards',
    })
    expect(OWNER_NAV.find((item) => item.id === 'staff')?.href).toBe('/owner/staff')
    expect(ownerNavIdFromPath('/owner/plan')).toBe('plan')
    expect(ownerNavIdFromPath('/owner/plan/')).toBe('plan')
    expect(ownerNavIdFromPath('/owner/planner')).toBe('desk')
    expect(OWNER_NAV.find((item) => item.id === 'plan')).toEqual({ id: 'plan', label: 'Plan', href: '/owner/plan' })
  })

  test('groups the owner menu by task and keeps every section once', () => {
    const groups = ownerNavGroups()
    expect(groups.map((group) => group.label)).toEqual(['', 'Your cafes', 'Loyalty', 'Account'])
    expect(groups.flatMap((group) => group.items.map((item) => item.id))).toEqual(OWNER_NAV.map((item) => item.id))
    expect(OWNER_NAV.find((item) => item.id === 'desk')?.label).toBe('Overview')
    expect(OWNER_NAV.find((item) => item.id === 'staff')?.label).toBe('Staff')
  })

  test('sends nested cafe editors back to the cafe shelf', () => {
    expect(ownerBackNav('/owner')).toBeNull()
    expect(ownerBackNav('/owner/cafes')).toBeNull()
    expect(ownerBackNav('/owner/cafes/11111111-1111-4111-8111-111111111111')).toEqual({
      to: '/owner/cafes',
      label: 'Cafes',
    })
    expect(ownerBackNav('/owner/cafes/11111111-1111-4111-8111-111111111111/verify')).toEqual({
      to: '/owner/cafes',
      label: 'Cafes',
    })
    expect(ownerBackNav('/owner/analytics')).toBeNull()
    expect(ownerBackNav('/owner/analytics/11111111-1111-4111-8111-111111111111')).toEqual({
      to: '/owner/analytics',
      label: 'Analytics',
    })
    expect(ownerBackNav('/owner/stamp-cards')).toBeNull()
    expect(ownerBackNav('/owner/stamp-cards/')).toBeNull()
    expect(ownerBackNav('/owner/stamp-cards/new')).toEqual({ to: '/owner/stamp-cards', label: 'Stamp cards' })
    expect(ownerBackNav('/owner/plan/cards')).toEqual({ to: '/owner/plan', label: 'Plan' })
    expect(ownerBackNav('/owner/stamp-cards/11111111-1111-4111-8111-111111111111')).toEqual({
      to: '/owner/stamp-cards',
      label: 'Stamp cards',
    })
    expect(ownerBackNav('/owner/staff')).toBeNull()
    expect(ownerBackNav('/owner/plan')).toBeNull()
  })

  test('knows desk versus login paths', () => {
    expect(isOwnerDeskPath('/owner')).toBe(true)
    expect(isOwnerDeskPath('/owner/cafes')).toBe(true)
    expect(isOwnerDeskPath('/owner/ads')).toBe(true)
    expect(isOwnerLoginPath('/owner/login')).toBe(true)
    expect(isOwnerLoginPath('/owner')).toBe(false)
    expect(isOwnerDeskPath('/admin')).toBe(false)
  })

  test('builds an edit path only for a shop id', () => {
    expect(ownerCafeEditPath('11111111-1111-4111-8111-111111111111')).toBe(
      '/owner/cafes/11111111-1111-4111-8111-111111111111',
    )
    expect(ownerCafeEditPath('not-an-id')).toBe('/owner/cafes')
    expect(ownerCafeVerifyPath('11111111-1111-4111-8111-111111111111')).toBe(
      '/owner/cafes/11111111-1111-4111-8111-111111111111/verify',
    )
    expect(ownerCafeVerifyPath('11111111-1111-4111-8111-111111111111')).not.toBe(
      ownerCafeEditPath('11111111-1111-4111-8111-111111111111'),
    )
  })

  test('formats a Philippine datetime or an em dash', () => {
    expect(formatOwnerDate(null)).toBe('—')
    expect(formatOwnerDate('not-a-date')).toBe('—')
    expect(formatOwnerDate('2026-03-02T04:00:00.000Z')).toMatch(/2026/)
  })
})
