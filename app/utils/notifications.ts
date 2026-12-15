import type {
  AppNotification,
  NotificationCategory,
  NotificationGroup,
  NotificationIconName,
  NotificationPreference,
  NotificationVisual,
} from '../types/notification'

export const NOTIFICATION_PAGE_SIZE = 20
export const NOTIFICATION_POLL_MS = 60_000
export const NOTIFICATION_BADGE_CAP = 9
export const NOTIFICATIONS_PATH = '/app/notifications'

export const NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  'submissions',
  'claims',
  'owner',
  'moderation',
  'staff',
  'loyalty',
]

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  submissions: 'Cafes you added',
  claims: 'Ownership claims',
  owner: 'Cafes you manage',
  moderation: 'Reviews and reports',
  staff: 'Staff queue',
  loyalty: 'Stamp cards',
}

export const NOTIFICATION_CATEGORY_HINTS: Record<NotificationCategory, string> = {
  submissions: 'When a cafe you sent in is approved or turned down.',
  claims: 'When an admin checks a claim you sent for a cafe.',
  owner: 'Updates about the listings you keep up to date.',
  moderation: 'When a moderator acts on something you posted or reported.',
  staff: 'New cafes, claims, and reports waiting on the team.',
  loyalty: 'New stamps, unlocked rewards, and used vouchers.',
}

/** Where a notification goes when its own link is missing or unsafe. */
export const NOTIFICATION_FALLBACK_PATHS: Record<NotificationCategory, string> = {
  submissions: '/app/profile',
  claims: '/app/profile',
  owner: '/owner',
  moderation: '/app/profile',
  staff: '/admin',
  loyalty: '/app/wallet',
}

const CATEGORY_VISUALS: Record<NotificationCategory, NotificationVisual> = {
  submissions: { icon: 'store', tone: 'teal' },
  claims: { icon: 'badge-check', tone: 'orange' },
  owner: { icon: 'pencil', tone: 'teal' },
  moderation: { icon: 'flag', tone: 'brick' },
  staff: { icon: 'inbox', tone: 'ink' },
  loyalty: { icon: 'badge-check', tone: 'orange' },
}

// '/app' already covers '/app/wallet' and '/app/counter'; listed so the
// stamp card links stay allowed if '/app' is ever narrowed.
const IN_APP_PREFIXES = ['/app', '/app/wallet', '/owner', '/admin'] as const
const AUTH_PATHS = ['/owner/login']

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return typeof value === 'string' && (NOTIFICATION_CATEGORIES as string[]).includes(value)
}

export function notificationCategoryLabel(category: unknown): string {
  return isNotificationCategory(category) ? NOTIFICATION_CATEGORY_LABELS[category] : 'Updates'
}

/** Icon and accent: the event's outcome wins, otherwise the category's default mark. */
export function notificationVisual(type: unknown, category: unknown): NotificationVisual {
  const base: NotificationVisual = isNotificationCategory(category)
    ? CATEGORY_VISUALS[category]
    : { icon: 'bell', tone: 'ink' }
  const event = typeof type === 'string' ? type.trim().toLowerCase() : ''
  const [subject = '', action = ''] = event.split('.', 2)

  if (subject === 'loyalty') {
    if (action === 'reward_unlocked') return { icon: 'badge-check', tone: 'teal' }
    if (action === 'voucher_redeemed') return { icon: 'circle-check', tone: 'teal' }
    return base
  }
  if (/(approved|verified|published|accepted|accept|resolved)$/.test(action)) {
    return subject === 'claim'
      ? { icon: 'badge-check', tone: 'teal' }
      : { icon: 'circle-check', tone: 'teal' }
  }
  if (/(rejected|denied|declined|reject)$/.test(action)) {
    return subject === 'claim'
      ? { icon: 'shield-x', tone: 'brick' }
      : { icon: 'circle-x', tone: 'brick' }
  }
  if (/(removed|hidden|unpublished)$/.test(action)) return { icon: 'eye-off', tone: 'brick' }
  if (/(reported|flagged)$/.test(action)) return { icon: 'flag', tone: 'orange' }
  if (subject === 'review' || subject === 'reply') return { icon: 'message-square', tone: base.tone }
  return base
}

const pad = (value: number) => (value < 10 ? `0${value}` : String(value))
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseTime(value: unknown): number | null {
  if (typeof value !== 'string' && !(value instanceof Date)) return null
  const time = value instanceof Date ? value.getTime() : Date.parse(value)
  return Number.isFinite(time) ? time : null
}

function startOfDay(time: number): number {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Short past-tense stamp: `Just now`, `5m ago`, `2h ago`, `Yesterday`, `3d ago`, `Mar 4`. */
export function formatNotificationTime(value: unknown, now: number | Date = Date.now()): string {
  const time = parseTime(value)
  if (time === null) return ''
  const current = now instanceof Date ? now.getTime() : now
  const diff = Math.max(0, current - time)
  const minute = 60_000
  const hour = 60 * minute
  if (diff < 45_000) return 'Just now'
  if (diff < hour) return `${Math.max(1, Math.round(diff / minute))}m ago`
  if (diff < 24 * hour) return `${Math.floor(diff / hour)}h ago`
  const days = Math.round((startOfDay(current) - startOfDay(time)) / (24 * hour))
  if (days <= 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  const date = new Date(time)
  const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`
  return date.getFullYear() === new Date(current).getFullYear() ? label : `${label}, ${date.getFullYear()}`
}

/** Full timestamp for `<time datetime>` titles and screen readers. */
export function notificationTimeTitle(value: unknown): string {
  const time = parseTime(value)
  if (time === null) return ''
  const date = new Date(time)
  const hours = date.getHours()
  const suffix = hours >= 12 ? 'PM' : 'AM'
  const hour12 = hours % 12 || 12
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${hour12}:${pad(date.getMinutes())} ${suffix}`
}

export function notificationBadgeLabel(count: unknown, cap = NOTIFICATION_BADGE_CAP): string {
  const value = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : 0
  if (value <= 0) return ''
  return value > cap ? `${cap}+` : String(value)
}

export function notificationBellLabel(count: unknown): string {
  const value = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : 0
  return value > 0 ? `Notifications, ${value} unread` : 'Notifications'
}

/**
 * Same-origin in-app path only (`/app`, `/owner`, `/admin`). Anything else, including
 * protocol-relative URLs, schemes, backslashes, encoded slashes, and auth pages, is refused.
 */
export function safeNotificationPath(link: unknown): string | null {
  if (typeof link !== 'string') return null
  const path = link.trim()
  if (!path.startsWith('/') || path.length > 512) return null
  if (path.startsWith('//') || path.includes('\\') || path.includes('://')) return null
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s]/.test(path)) return null
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return null
  }
  if (decoded.startsWith('//') || decoded.includes('\\') || decoded.includes('://')) return null
  const pathname = (path.split(/[?#]/, 1)[0] ?? '').replace(/\/+$/, '') || '/'
  if (pathname.split('/').some((part) => part === '..' || part === '.')) return null
  if (AUTH_PATHS.some((auth) => pathname === auth || pathname.startsWith(`${auth}/`))) return null
  return IN_APP_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
    ? path
    : null
}

export function resolveNotificationLink(link: unknown, category: unknown): string {
  const safe = safeNotificationPath(link)
  if (safe) return safe
  return isNotificationCategory(category) ? NOTIFICATION_FALLBACK_PATHS[category] : NOTIFICATIONS_PATH
}

function isSameLocalDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b)
}

/** Newest first, split into Today and Earlier. Empty groups are dropped. */
export function groupNotifications(items: AppNotification[], now: number | Date = Date.now()): NotificationGroup[] {
  const current = now instanceof Date ? now.getTime() : now
  const today: AppNotification[] = []
  const earlier: AppNotification[] = []
  for (const item of sortNotifications(items)) {
    const time = parseTime(item.created_at)
    if (time !== null && isSameLocalDay(time, current)) today.push(item)
    else earlier.push(item)
  }
  const groups: NotificationGroup[] = []
  if (today.length) groups.push({ key: 'today', label: 'Today', items: today })
  if (earlier.length) groups.push({ key: 'earlier', label: 'Earlier', items: earlier })
  return groups
}

export function sortNotifications(items: AppNotification[]): AppNotification[] {
  return [...items].sort((a, b) => {
    const diff = (parseTime(b.created_at) ?? 0) - (parseTime(a.created_at) ?? 0)
    return diff !== 0 ? diff : b.id.localeCompare(a.id)
  })
}

/** Dedupe by id (incoming wins) and keep newest first. */
export function mergeNotifications(existing: AppNotification[], incoming: AppNotification[]): AppNotification[] {
  const byId = new Map<string, AppNotification>()
  for (const item of existing) byId.set(item.id, item)
  for (const item of incoming) byId.set(item.id, item)
  return sortNotifications([...byId.values()])
}

export function normalizeNotification(raw: unknown): AppNotification | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const id = typeof row.id === 'string' || typeof row.id === 'number' ? String(row.id) : ''
  const createdAt = typeof row.created_at === 'string' ? row.created_at : ''
  if (!id || !createdAt) return null
  const meta = row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta)
    ? (row.meta as Record<string, unknown>)
    : {}
  return {
    id,
    recipient_id: typeof row.recipient_id === 'string' ? row.recipient_id : '',
    type: typeof row.type === 'string' ? row.type : '',
    category: isNotificationCategory(row.category) ? row.category : 'submissions',
    title: typeof row.title === 'string' && row.title.trim() ? row.title : 'Update',
    body: typeof row.body === 'string' ? row.body : '',
    link: typeof row.link === 'string' ? row.link : null,
    meta,
    read_at: typeof row.read_at === 'string' && row.read_at ? row.read_at : null,
    created_at: createdAt,
  }
}

export function normalizeNotifications(rows: unknown): AppNotification[] {
  if (!Array.isArray(rows)) return []
  return sortNotifications(rows.map(normalizeNotification).filter((row): row is AppNotification => row !== null))
}

export function countUnread(items: AppNotification[]): number {
  return items.reduce((total, item) => total + (item.read_at ? 0 : 1), 0)
}

/** Marks `ids` (or every item when `ids` is null) read at `at`. Already-read rows keep their time. */
export function markNotificationsRead(
  items: AppNotification[],
  ids: string[] | null,
  at: string,
): AppNotification[] {
  const target = ids ? new Set(ids) : null
  return items.map((item) => {
    if (item.read_at || (target && !target.has(item.id))) return item
    return { ...item, read_at: at }
  })
}

/** Cursor for the next page: the oldest `created_at` loaded so far. */
export function notificationCursor(items: AppNotification[]): string | null {
  let oldest: AppNotification | null = null
  for (const item of items) {
    if (!oldest || (parseTime(item.created_at) ?? 0) < (parseTime(oldest.created_at) ?? 0)) oldest = item
  }
  return oldest?.created_at ?? null
}

export function parseUnreadCount(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value
  const count = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
}

export function normalizePreferences(rows: unknown): NotificationPreference[] {
  const muted = new Map<NotificationCategory, boolean>()
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const { category, muted: isMuted } = row as Record<string, unknown>
      if (isNotificationCategory(category)) muted.set(category, isMuted === true)
    }
  }
  return NOTIFICATION_CATEGORIES.map((category) => ({ category, muted: muted.get(category) ?? false }))
}

export function isCategoryMuted(prefs: NotificationPreference[], category: NotificationCategory): boolean {
  return prefs.some((pref) => pref.category === category && pref.muted)
}

/** Settings rows this account should see: staff only for staff, owner only for owners. */
export function visibleNotificationCategories(input: { isStaff: boolean; isOwner: boolean }): NotificationCategory[] {
  return NOTIFICATION_CATEGORIES.filter((category) => {
    if (category === 'staff') return input.isStaff
    if (category === 'owner') return input.isOwner
    return true
  })
}

export const NOTIFICATION_ICON_NAMES: NotificationIconName[] = [
  'store',
  'circle-check',
  'circle-x',
  'badge-check',
  'shield-x',
  'flag',
  'eye-off',
  'message-square',
  'inbox',
  'pencil',
  'bell',
]
