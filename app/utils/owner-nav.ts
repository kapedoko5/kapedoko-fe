import { isShopId } from './approved-shops'
import { settlePortalIonPages } from './portal-nav'

/** Every owner section, in menu order. OWNER_NAV_GROUPS adds the task headings. */
export const OWNER_NAV = [
  { id: 'desk', label: 'Overview', href: '/owner' },
  { id: 'analytics', label: 'Analytics', href: '/owner/analytics' },
  { id: 'cafes', label: 'Cafes', href: '/owner/cafes' },
  { id: 'theme', label: 'Theme', href: '/owner/theme' },
  { id: 'ads', label: 'Ad Poster', href: '/owner/ads' },
  { id: 'claims', label: 'Claims', href: '/owner/claims' },
  { id: 'stamp-cards', label: 'Stamp cards', href: '/owner/stamp-cards' },
  { id: 'staff', label: 'Staff', href: '/owner/staff' },
  { id: 'plan', label: 'Plan', href: '/owner/plan' },
] as const

export type OwnerNavId = (typeof OWNER_NAV)[number]['id']
export type OwnerNavItem = (typeof OWNER_NAV)[number]

/** Menu headings. `label: ''` renders the group without a heading. */
export const OWNER_NAV_GROUPS: ReadonlyArray<{ id: string, label: string, ids: readonly OwnerNavId[] }> = [
  { id: 'home', label: '', ids: ['desk', 'analytics'] },
  { id: 'cafes', label: 'Your cafes', ids: ['cafes', 'theme', 'ads', 'claims'] },
  { id: 'loyalty', label: 'Loyalty', ids: ['stamp-cards', 'staff'] },
  { id: 'account', label: 'Account', ids: ['plan'] },
]

export function ownerNavGroups(): Array<{ id: string, label: string, items: OwnerNavItem[] }> {
  return OWNER_NAV_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    items: group.ids.map((id) => OWNER_NAV.find((item) => item.id === id)!),
  }))
}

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
