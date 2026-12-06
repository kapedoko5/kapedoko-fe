import { describe, expect, test } from 'bun:test'
import { createPortalNavGate, portalTopPageIndex } from './portal-nav'

describe('portalTopPageIndex', () => {
  test('keeps the page that owns the URL even when it is not last in the stack', () => {
    const pages = ['/admin', '/admin/cafes', '/admin/requests']
    expect(portalTopPageIndex(pages, '/admin/cafes')).toBe(1)
    expect(portalTopPageIndex(pages, '/admin/cafes/')).toBe(1)
    expect(portalTopPageIndex(pages, '/admin/cafes?tab=1')).toBe(1)
  })

  test('falls back to the newest page when no page owns the URL', () => {
    expect(portalTopPageIndex(['/owner', null, undefined], '/owner/claims')).toBe(2)
    expect(portalTopPageIndex(['/owner', '/owner/cafes'], '')).toBe(1)
    expect(portalTopPageIndex(['/owner', '/owner/cafes'])).toBe(1)
  })

  test('does not match a parent section for a nested page', () => {
    expect(portalTopPageIndex(['/admin/cafes', '/admin/users'], '/admin/cafes/abc')).toBe(1)
  })

  test('returns -1 for an empty stack', () => {
    expect(portalTopPageIndex([], '/admin')).toBe(-1)
  })
})

describe('createPortalNavGate', () => {
  test('ignores a repeat click on the item already in flight', () => {
    const gate = createPortalNavGate()
    const first = gate.begin('/admin/cafes')
    expect(first).not.toBeNull()
    expect(gate.begin('/admin/cafes')).toBeNull()
    expect(gate.begin('/admin/cafes/')).toBeNull()
    expect(gate.pending).toBe('/admin/cafes')
    gate.end(first!)
    expect(gate.pending).toBeNull()
    expect(gate.begin('/admin/cafes')).not.toBeNull()
  })

  test('lets a different item take over, and the stale claim cannot release it', () => {
    const gate = createPortalNavGate()
    const cafes = gate.begin('/owner/cafes')!
    const claims = gate.begin('/owner/claims')!
    expect(claims).not.toBe(cafes)
    gate.end(cafes)
    expect(gate.pending).toBe('/owner/claims')
    expect(gate.begin('/owner/claims')).toBeNull()
    gate.end(claims)
    expect(gate.pending).toBeNull()
  })
})
