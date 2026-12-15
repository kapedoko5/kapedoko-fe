import { isShopId } from './approved-shops'
import { settlePortalIonPages } from './portal-nav'

export const OWNER_NAV = [
  { id: 'desk', label: 'Desk', href: '/owner' },
  { id: 'cafes', label: 'Cafes', href: '/owner/cafes' },
  { id: 'analytics', label: 'Analytics', href: '/owner/analytics' },
  { id: 'ads', label: 'Ad Poster', href: '/owner/ads' },
  { id: 'theme', label: 'Theme', href: '/owner/theme' },
  { id: 'stamp-cards', label: 'Stamp cards', href: '/owner/stamp-cards' },
  { id: 'staff', label: 'Counter staff', href: '/owner/staff' },
  { id: 'plan', label: 'Plan', href: '/owner/plan' },
  { id: 'claims', label: 'Claims', href: '/owner/claims' },
] as const

export type OwnerNavId = (typeof OWNER_NAV)[number]['id']

export type OwnerBackNav = {
  to: string
  label: string
}

function ownerPathOnly(path: string): string {
  const raw = path.split(/[?#]/)[0] || path
  if (raw.length > 1 && raw.endsWith('/')) return raw.slice(0, -1)
  return raw
}

export function ownerNavIdFromPath(path: string): OwnerNavId {
  const current = ownerPathOnly(path)
  if (current.startsWith('/owner/cafes')) return 'cafes'
  if (current.startsWith('/owner/analytics')) return 'analytics'
  if (current.startsWith('/owner/ads')) return 'ads'
  if (current.startsWith('/owner/theme')) return 'theme'
  if (current.startsWith('/owner/stamp-cards')) return 'stamp-cards'
  if (current.startsWith('/owner/staff')) return 'staff'
  if (current === '/owner/plan' || current.startsWith('/owner/plan/')) return 'plan'
  if (current.startsWith('/owner/claims')) return 'claims'
  return 'desk'
}

/** Parent for nested owner routes. Always an explicit path — never history.back(). */
export function ownerBackNav(path: string): OwnerBackNav | null {
  const current = ownerPathOnly(path)
  if (current.startsWith('/owner/cafes/') && current !== '/owner/cafes/') {
    return { to: '/owner/cafes', label: 'Cafes' }
  }
  if (current.startsWith('/owner/analytics/') && current !== '/owner/analytics/') {
    return { to: '/owner/analytics', label: 'Analytics' }
  }
  if (current.startsWith('/owner/stamp-cards/')) {
    return { to: '/owner/stamp-cards', label: 'Stamp cards' }
  }
  if (current.startsWith('/owner/plan/')) {
    return { to: '/owner/plan', label: 'Plan' }
  }
  return null
}

export function isOwnerDeskPath(path: string): boolean {
  const current = ownerPathOnly(path)
  return current === '/owner' || current.startsWith('/owner/')
}

export function isOwnerLoginPath(path: string): boolean {
  const current = ownerPathOnly(path)
  return current === '/owner/login' || current.startsWith('/owner/login/')
}

export function ownerCafeEditPath(shopId: string): string {
  return isShopId(shopId) ? `/owner/cafes/${shopId}` : '/owner/cafes'
}

export function ownerCafeVerifyPath(shopId: string): string {
  return isShopId(shopId) ? `/owner/cafes/${shopId}/verify` : '/owner/cafes'
}

/** Keep the Ionic page for the current URL visible after owner-desk navigations. */
export function settleOwnerIonPages() {
  settlePortalIonPages()
}

export function padOwnerDatePart(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatOwnerDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
