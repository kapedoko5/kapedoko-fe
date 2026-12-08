import { Capacitor } from '@capacitor/core'
import type { AppNotification, NotificationCategory, NotificationPreference } from '~/types/notification'
import { authUserId } from '~/utils/auth'
import {
  NOTIFICATION_PAGE_SIZE,
  NOTIFICATION_POLL_MS,
  countUnread,
  isCategoryMuted,
  markNotificationsRead,
  mergeNotifications,
  normalizeNotification,
  normalizeNotifications,
  normalizePreferences,
  notificationCursor,
  parseUnreadCount,
} from '~/utils/notifications'

type ListStatus = 'idle' | 'loading' | 'ready' | 'error'
type RealtimeChannel = ReturnType<ReturnType<typeof useSupabaseClient>['channel']>

/** Wakes from focus / app resume closer together than this are folded into one refresh. */
const WAKE_THROTTLE_MS = 5_000

// One realtime channel, poller and set of wake listeners for the whole app.
let clientBooted = false
let channel: RealtimeChannel | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let lastWake = 0
/** Bumped on every account change so late responses for the old account are dropped. */
let generation = 0

export function useNotifications() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()

  const userId = useState<string | null>('kd-notifications-user', () => null)
  const items = useState<AppNotification[]>('kd-notifications', () => [])
  const unreadCount = useState<number>('kd-notifications-unread', () => 0)
  const status = useState<ListStatus>('kd-notifications-status', () => 'idle')
  const error = useState('kd-notifications-error', () => '')
  const hasMore = useState('kd-notifications-more', () => false)
  const loadingMore = useState('kd-notifications-loading-more', () => false)
  const live = useState<'off' | 'live' | 'polling'>('kd-notifications-live', () => 'off')
  const preferences = useState<NotificationPreference[]>('kd-notification-prefs', () => normalizePreferences([]))
  const prefsStatus = useState<ListStatus>('kd-notification-prefs-status', () => 'idle')
  const prefsError = useState('kd-notification-prefs-error', () => '')
  /** Latest realtime arrival, for the polite toast. Never set for the initial load. */
  const arrival = useState<AppNotification | null>('kd-notification-arrival', () => null)

  const loading = computed(() => status.value === 'loading')

  const fetchPage = async (before: string | null) => {
    const { data, error: rpcError } = await supabase.rpc('list_my_notifications', {
      p_before: before,
      p_limit: NOTIFICATION_PAGE_SIZE,
    })
    if (rpcError) throw rpcError
    return normalizeNotifications(data)
  }

  const refreshCount = async () => {
    if (!userId.value) return
    const ticket = generation
    const { data, error: rpcError } = await supabase.rpc('unread_notification_count')
    if (rpcError || ticket !== generation) return
    unreadCount.value = parseUnreadCount(data)
  }

  /** Reloads the newest page and the unread count. Keeps older pages already loaded. */
  const refresh = async () => {
    if (!userId.value) return
    const ticket = generation
    if (!items.value.length) status.value = 'loading'
    error.value = ''
    try {
      const firstLoad = status.value !== 'ready'
      const [page] = await Promise.all([fetchPage(null), refreshCount()])
      if (ticket !== generation) return
      items.value = firstLoad ? page : mergeNotifications(items.value, page)
      if (firstLoad) hasMore.value = page.length >= NOTIFICATION_PAGE_SIZE
      status.value = 'ready'
    } catch {
      if (ticket !== generation) return
      status.value = 'error'
      error.value = 'Could not load notifications. Check your connection and try again.'
    }
  }

  const loadMore = async () => {
    if (!userId.value || loadingMore.value || !hasMore.value) return
    const ticket = generation
    loadingMore.value = true
    error.value = ''
    try {
      const page = await fetchPage(notificationCursor(items.value))
      if (ticket !== generation) return
      items.value = mergeNotifications(items.value, page)
      hasMore.value = page.length >= NOTIFICATION_PAGE_SIZE
    } catch {
      if (ticket === generation) error.value = 'Could not load older notifications. Try again.'
    } finally {
      if (ticket === generation) loadingMore.value = false
    }
  }

  const markRead = async (id: string) => {
    const target = items.value.find((item) => item.id === id)
    if (!userId.value || !target || target.read_at) return
    const ticket = generation
    const previousCount = unreadCount.value
    items.value = markNotificationsRead(items.value, [id], new Date().toISOString())
    unreadCount.value = Math.max(0, previousCount - 1)
    const { error: rpcError } = await supabase.rpc('mark_notifications_read', { p_ids: [id] })
    if (!rpcError || ticket !== generation) return
    // Roll back only this row; anything that changed meanwhile stays.
    items.value = items.value.map((item) => (item.id === id ? { ...item, read_at: null } : item))
    unreadCount.value += 1
    error.value = 'Could not mark that as read. Try again.'
  }

  const markAllRead = async () => {
    if (!userId.value || (unreadCount.value === 0 && countUnread(items.value) === 0)) return
    const ticket = generation
    const snapshot = items.value
    const previousCount = unreadCount.value
    items.value = markNotificationsRead(items.value, null, new Date().toISOString())
    unreadCount.value = 0
    const { error: rpcError } = await supabase.rpc('mark_notifications_read', { p_ids: null })
    if (!rpcError || ticket !== generation) return
    const snapshotById = new Map(snapshot.map((item) => [item.id, item.read_at]))
    items.value = items.value.map((item) => (
      snapshotById.has(item.id) ? { ...item, read_at: snapshotById.get(item.id) ?? null } : item
    ))
    unreadCount.value = previousCount
    void refreshCount()
    error.value = 'Could not mark everything as read. Try again.'
  }

  const loadPreferences = async () => {
    if (!userId.value) return
    const ticket = generation
    prefsStatus.value = 'loading'
    prefsError.value = ''
    const { data, error: rpcError } = await supabase.rpc('get_notification_preferences')
    if (ticket !== generation) return
    if (rpcError) {
      prefsStatus.value = 'error'
      prefsError.value = 'Could not load your notification settings.'
      return
    }
    preferences.value = normalizePreferences(data)
    prefsStatus.value = 'ready'
  }

  const setMuted = async (category: NotificationCategory, muted: boolean) => {
    if (!userId.value) return
    const ticket = generation
    const previous = isCategoryMuted(preferences.value, category)
    if (previous === muted) return
    const flip = (value: boolean) => {
      preferences.value = preferences.value.map((pref) => (pref.category === category ? { ...pref, muted: value } : pref))
    }
    flip(muted)
    prefsError.value = ''
    const { error: rpcError } = await supabase.rpc('set_notification_preference', {
      p_category: category,
      p_muted: muted,
    })
    if (!rpcError || ticket !== generation) return
    flip(previous)
    prefsError.value = 'Could not save that setting. Try again.'
  }

  const isMuted = (category: NotificationCategory) => isCategoryMuted(preferences.value, category)

  const onInsert = (raw: unknown) => {
    const row = normalizeNotification(raw)
    if (!row || (row.recipient_id && row.recipient_id !== userId.value)) return
    if (items.value.some((item) => item.id === row.id)) return
    items.value = mergeNotifications(items.value, [row])
    if (!row.read_at) unreadCount.value += 1
    if (status.value === 'idle') status.value = 'ready'
    if (!row.read_at && !isCategoryMuted(preferences.value, row.category)) arrival.value = row
  }

  const stopPolling = () => {
    if (pollTimer) clearInterval(pollTimer)
    pollTimer = null
  }

  const startPolling = () => {
    if (pollTimer || !import.meta.client) return
    live.value = 'polling'
    pollTimer = setInterval(() => {
      void refreshCount()
      if (status.value !== 'idle') void refresh()
    }, NOTIFICATION_POLL_MS)
  }

  const unsubscribe = () => {
    stopPolling()
    if (channel) {
      const old = channel
      channel = null
      void supabase.removeChannel(old)
    }
    live.value = 'off'
  }

  const subscribe = (uid: string) => {
    unsubscribe()
    const next = supabase
      .channel(`kd-notifications:${uid}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${uid}` },
        (payload: { new?: unknown }) => onInsert(payload.new),
      )
    channel = next
    next.subscribe((state: string) => {
      if (channel !== next) return
      if (state === 'SUBSCRIBED') {
        stopPolling()
        live.value = 'live'
        return
      }
      if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') startPolling()
    })
  }

  const clear = () => {
    items.value = []
    unreadCount.value = 0
    status.value = 'idle'
    error.value = ''
    hasMore.value = false
    loadingMore.value = false
    preferences.value = normalizePreferences([])
    prefsStatus.value = 'idle'
    prefsError.value = ''
    arrival.value = null
  }

  const switchAccount = async (next: string | null) => {
    if (next === userId.value) return
    generation += 1
    unsubscribe()
    clear()
    userId.value = next
    if (!next) return
    subscribe(next)
    await Promise.all([refreshCount(), loadPreferences()])
  }

  const onWake = () => {
    if (!userId.value) return
    const now = Date.now()
    if (now - lastWake < WAKE_THROTTLE_MS) return
    lastWake = now
    void refreshCount()
    if (status.value !== 'idle') void refresh()
  }

  const bindWakeListeners = () => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') onWake()
    }
    window.addEventListener('focus', onWake)
    document.addEventListener('visibilitychange', onVisible)
    if (Capacitor.isNativePlatform()) {
      void import('@capacitor/app')
        .then(({ App }) => App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) onWake()
        }))
        .catch(() => {
          /* without the plugin, focus and polling still refresh */
        })
    }
  }

  if (import.meta.client && !clientBooted) {
    clientBooted = true
    bindWakeListeners()
    void supabase.auth.getSession().then(({ data }) => {
      void switchAccount(authUserId(data.session?.user ?? user.value))
    })
    watch(
      () => authUserId(user.value),
      (next) => {
        void switchAccount(next)
      },
    )
  }

  return {
    userId,
    items,
    unreadCount,
    status,
    loading,
    error,
    hasMore,
    loadingMore,
    live,
    arrival,
    preferences,
    prefsStatus,
    prefsError,
    refresh,
    refreshCount,
    loadMore,
    markRead,
    markAllRead,
    loadPreferences,
    setMuted,
    isMuted,
    subscribe,
    unsubscribe,
    clear,
  }
}
