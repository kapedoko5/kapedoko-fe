export type NotificationCategory = 'submissions' | 'claims' | 'owner' | 'moderation' | 'staff' | 'loyalty'

/** One row of `public.notifications`, as `list_my_notifications` returns it. */
export type AppNotification = {
  id: string
  recipient_id: string
  /** Dotted event name written by the backend, e.g. `cafe.approved`. */
  type: string
  category: NotificationCategory
  /** Written by the backend; shown as-is. */
  title: string
  /** Written by the backend; shown as-is. */
  body: string
  /** In-app path, or null. Resolve with `resolveNotificationLink` before navigating. */
  link: string | null
  meta: Record<string, unknown>
  read_at: string | null
  created_at: string
}

export type NotificationPreference = {
  category: NotificationCategory
  muted: boolean
}

export type NotificationTone = 'teal' | 'orange' | 'brick' | 'ink'

/** Keys into the Lucide icon map in `NotificationIcon.vue`. */
export type NotificationIconName =
  | 'store'
  | 'circle-check'
  | 'circle-x'
  | 'badge-check'
  | 'shield-x'
  | 'flag'
  | 'eye-off'
  | 'message-square'
  | 'inbox'
  | 'pencil'
  | 'bell'

export type NotificationVisual = {
  icon: NotificationIconName
  tone: NotificationTone
}

export type NotificationGroup = {
  key: 'today' | 'earlier'
  label: string
  items: AppNotification[]
}
