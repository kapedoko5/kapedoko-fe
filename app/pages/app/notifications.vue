<template>
  <IonPage>
    <IonContent class="notices-content">
      <div class="notices">
        <header class="notices__chrome">
          <div class="notices__bar">
            <button type="button" class="notices__back" aria-label="Back" @click="goBack">
              <ChevronLeft :size="22" :stroke-width="2.25" aria-hidden="true" />
            </button>
            <div class="notices__heading">
              <h1>Notifications</h1>
              <p>{{ unreadLine }}</p>
            </div>
            <button
              type="button"
              class="notices__tool"
              :class="{ 'is-active': settingsOpen }"
              :aria-expanded="settingsOpen"
              aria-controls="notice-settings"
              @click="settingsOpen = !settingsOpen"
            >
              <SlidersHorizontal :size="16" :stroke-width="2.25" aria-hidden="true" />
              Settings
            </button>
          </div>
        </header>

        <Transition name="notices-sheet">
          <section
            v-if="settingsOpen"
            id="notice-settings"
            class="notices__settings"
            aria-labelledby="notice-settings-title"
          >
            <h2 id="notice-settings-title">Notification settings</h2>
            <p class="notices__settings-lede">
              Muted topics stop sending new notifications. Ones already here stay.
            </p>
            <p v-if="prefsStatus === 'loading' && !prefsReady" class="notices__settings-state" role="status">
              Loading your settings…
            </p>
            <p v-else-if="prefsStatus === 'error' && !prefsReady" class="notices__settings-state notices__error" role="alert">
              {{ prefsError }}
              <button type="button" class="notices__text" @click="loadPreferences">Try again</button>
            </p>
            <ul v-else class="notices__prefs">
              <li v-for="category in settingsCategories" :key="category" class="notices__pref">
                <div class="notices__pref-copy">
                  <p :id="`pref-${category}`" class="notices__pref-label">{{ NOTIFICATION_CATEGORY_LABELS[category] }}</p>
                  <p :id="`pref-${category}-hint`" class="notices__pref-hint">{{ NOTIFICATION_CATEGORY_HINTS[category] }}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  class="notices__switch"
                  :aria-checked="!isMuted(category)"
                  :aria-labelledby="`pref-${category}`"
                  :aria-describedby="`pref-${category}-hint`"
                  @click="setMuted(category, !isMuted(category))"
                >
                  <span class="notices__switch-track" aria-hidden="true">
                    <span class="notices__switch-knob" />
                  </span>
                  <span class="notices__switch-word" aria-hidden="true">{{ isMuted(category) ? 'Muted' : 'On' }}</span>
                </button>
              </li>
            </ul>
            <p v-if="prefsError && prefsReady" class="notices__error" role="alert">{{ prefsError }}</p>
          </section>
        </Transition>

        <div v-if="items.length" class="notices__toolbar">
          <button
            type="button"
            class="notices__text notices__mark-all"
            :disabled="unreadCount === 0"
            @click="markAllRead"
          >
            <CheckCheck :size="16" :stroke-width="2.25" aria-hidden="true" />
            Mark all read
          </button>
        </div>

        <p class="sr-only" aria-live="polite">{{ announcement }}</p>
        <p v-if="error && items.length" class="notices__error notices__inline-error" role="alert">{{ error }}</p>

        <div v-if="(status === 'loading' || status === 'idle') && !items.length" class="notices__skeleton" aria-busy="true" aria-label="Loading notifications">
          <span v-for="n in 3" :key="n" class="notices__ghost" />
        </div>

        <section v-else-if="status === 'error' && !items.length" class="notices__empty">
          <span class="notices__empty-slot notices__empty-slot--alert" aria-hidden="true">
            <WifiOff :size="20" :stroke-width="2.25" />
          </span>
          <p class="notices__empty-title">Couldn’t load notifications</p>
          <p class="notices__empty-copy">{{ error }}</p>
          <button type="button" class="notices__primary" @click="refresh">Try again</button>
        </section>

        <section v-else-if="status === 'ready' && !items.length" class="notices__empty" aria-labelledby="notices-empty-title">
          <span class="notices__empty-slot" aria-hidden="true">
            <BellOff :size="20" :stroke-width="2.25" />
          </span>
          <p id="notices-empty-title" class="notices__empty-title">Nothing new on the counter</p>
          <p class="notices__empty-copy">
            When a cafe you added gets reviewed, or a claim you sent is checked, it lands here.
          </p>
          <button type="button" class="notices__primary" @click="goHome">Find a cafe to work from</button>
        </section>

        <template v-else>
          <section
            v-for="group in groups"
            :key="group.key"
            class="notices__group"
            :aria-labelledby="`notices-${group.key}`"
          >
            <h2 :id="`notices-${group.key}`" class="notices__group-title">
              {{ group.label }}
              <span class="notices__group-count">{{ group.items.length }}</span>
            </h2>
            <ul class="notices__list">
              <li v-for="item in group.items" :key="item.id">
                <button
                  type="button"
                  class="notice"
                  :class="{ 'is-unread': !item.read_at }"
                  @click="openNotice(item)"
                >
                  <NotificationIcon :visual="notificationVisual(item.type, item.category)" />
                  <span class="notice__copy">
                    <span class="notice__meta">
                      <span class="notice__stamp">{{ notificationCategoryLabel(item.category) }}</span>
                      <time
                        class="notice__time"
                        :datetime="item.created_at"
                        :title="notificationTimeTitle(item.created_at)"
                      >{{ formatNotificationTime(item.created_at, now) }}</time>
                    </span>
                    <span class="notice__title">
                      <span v-if="!item.read_at" class="sr-only">Unread: </span>{{ item.title }}
                    </span>
                    <span v-if="item.body" class="notice__body">{{ item.body }}</span>
                  </span>
                  <span v-if="!item.read_at" class="notice__dot" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </section>

          <div v-if="hasMore" class="notices__more">
            <button type="button" class="notices__outline" :disabled="loadingMore" @click="loadMore">
              {{ loadingMore ? 'Loading…' : 'Show older' }}
            </button>
          </div>
          <p v-else-if="items.length > 4" class="notices__end">That’s everything.</p>
        </template>
      </div>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter, useIonRouter } from '@ionic/vue'
import { BellOff, CheckCheck, ChevronLeft, SlidersHorizontal, WifiOff } from 'lucide-vue-next'
import NotificationIcon from '~/components/notifications/NotificationIcon.vue'
import type { AppNotification } from '~/types/notification'
import {
  NOTIFICATIONS_PATH,
  NOTIFICATION_CATEGORY_HINTS,
  NOTIFICATION_CATEGORY_LABELS,
  formatNotificationTime,
  groupNotifications,
  notificationCategoryLabel,
  notificationTimeTitle,
  notificationVisual,
  resolveNotificationLink,
  visibleNotificationCategories,
} from '~/utils/notifications'
import { isStaffRole, parseProfileRole } from '~/utils/profile-role'

definePageMeta({
  middleware: 'auth',
})

useAppTabBar('hide')

const ionRouter = useIonRouter()
const { user, loadProfile } = useAuth()
const {
  userId,
  items,
  unreadCount,
  status,
  error,
  hasMore,
  loadingMore,
  prefsStatus,
  prefsError,
  refresh,
  loadMore,
  markRead,
  markAllRead,
  loadPreferences,
  setMuted,
  isMuted,
} = useNotifications()

const settingsOpen = ref(false)
const role = ref<string | null>(null)
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

const groups = computed(() => groupNotifications(items.value, now.value))
const prefsReady = computed(() => prefsStatus.value === 'ready')
const settingsCategories = computed(() => visibleNotificationCategories({
  isStaff: isStaffRole(role.value),
  isOwner: parseProfileRole(role.value) === 'cafe-owner',
}))

const unreadLine = computed(() => {
  if (status.value !== 'ready' && !items.value.length) return 'Checking for updates…'
  if (unreadCount.value === 0) return 'You’re all caught up'
  return `${unreadCount.value} unread`
})

const announcement = computed(() => {
  if (status.value !== 'ready') return ''
  if (!items.value.length) return 'No notifications yet.'
  return unreadCount.value ? `${unreadCount.value} unread notifications.` : 'All notifications read.'
})

const loadRole = async () => {
  if (!user.value) {
    role.value = null
    return
  }
  try {
    const profile = await loadProfile()
    role.value = profile?.role ?? 'user'
  } catch {
    role.value = 'user'
  }
}

const openNotice = async (item: AppNotification) => {
  if (!item.read_at) void markRead(item.id)
  const target = resolveNotificationLink(item.link, item.category)
  if (target === NOTIFICATIONS_PATH) return
  await navigateTo(target)
}

const goHome = async () => {
  await navigateTo('/app')
}

const goBack = async () => {
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await goHome()
}

onIonViewWillEnter(() => {
  now.value = Date.now()
  void refresh()
  if (prefsStatus.value !== 'ready') void loadPreferences()
})

// A cold open reaches this page before the session settles; load once the account is known.
watch(userId, (id) => {
  if (id && status.value === 'idle') void refresh()
})

watch(user, () => {
  void loadRole()
}, { immediate: true })

onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, 60_000)
})

onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
})
</script>

<style scoped>
.notices-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.notices {
  min-height: 100%;
  width: min(100%, var(--kd-readable-max));
  margin-inline: auto;
  padding: 0 20px max(32px, calc(env(safe-area-inset-bottom) + 24px));
  background: #f2f2f2;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

/* ── Chrome ─────────────────────────────────────────── */

.notices__chrome {
  position: sticky;
  top: 0;
  z-index: 2;
  margin: 0 -20px;
  padding: max(2.75rem, calc(env(safe-area-inset-top) + 16px)) 20px 14px;
  background: #f2f2f2;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.notices__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
}

.notices__back {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  margin-left: -12px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.notices__heading {
  flex: 1;
  min-width: 0;
}

.notices__heading h1 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.notices__heading p {
  margin: 4px 0 0;
  font-size: 0.75rem;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.notices__tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.notices__tool.is-active {
  border-color: var(--kd-accent);
  background: var(--kd-accent);
}

/* ── Settings sheet ─────────────────────────────────── */

.notices__settings {
  margin-top: 16px;
  padding: 16px 16px 8px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  transform-origin: top center;
}

.notices__settings h2 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.notices__settings-lede,
.notices__settings-state {
  margin: 4px 0 0;
  max-width: 42ch;
  font-size: 0.7875rem;
  line-height: 1.35;
}

.notices__settings-state {
  padding: 12px 0;
}

.notices__prefs {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.notices__pref {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px dashed color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.notices__pref-copy {
  flex: 1;
  min-width: 0;
}

.notices__pref-label,
.notices__pref-hint {
  margin: 0;
}

.notices__pref-label {
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.25;
}

.notices__pref-hint {
  margin-top: 2px;
  color: color-mix(in srgb, var(--kd-ink) 74%, #faf8f5);
  font-size: 0.75rem;
  line-height: 1.3;
}

.notices__switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  min-width: 44px;
  min-height: 44px;
  padding: 0 0 0 4px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

/* Square-cornered slide, not a pill: the label-corner rule at switch scale. */
.notices__switch-track {
  position: relative;
  display: block;
  width: 44px;
  height: 26px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 8px;
  background: #f2f2f2;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.notices__switch-knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: var(--kd-ink);
  transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
}

.notices__switch[aria-checked='true'] .notices__switch-track {
  border-color: var(--kd-accent);
  background: var(--kd-accent);
}

.notices__switch[aria-checked='true'] .notices__switch-knob {
  transform: translateX(18px);
  background: #faf8f5;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kd-ink) 40%, transparent);
}

.notices__switch-word {
  width: 3.4em;
  font-size: 0.75rem;
  font-weight: 700;
  text-align: left;
}

.notices__switch[aria-checked='false'] .notices__switch-word {
  font-weight: 400;
}

/* ── List ───────────────────────────────────────────── */

.notices__toolbar {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.notices__group {
  margin-top: 12px;
}

.notices__group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.notices__group-title::after {
  content: '';
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--kd-ink) 18%, transparent);
}

.notices__group-count {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.notices__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Each notice is a small bag-label slip: flat stock face, ink hairline, 16px corners. */
.notice {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  padding: 12px 32px 12px 12px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 20%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, #faf8f5 55%, #f2f2f2);
  color: var(--kd-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  animation: notice-settle 420ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.notice.is-unread {
  border-color: color-mix(in srgb, var(--kd-ink) 34%, transparent);
  background: #faf8f5;
}

/* Unread: the orange save-spine, printed down the left edge. */
.notice.is-unread::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--kd-accent);
}

.notice:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.notice:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.notice__copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.notice__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.notice__stamp {
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1.3;
}

.notice__time {
  color: color-mix(in srgb, var(--kd-ink) 70%, #faf8f5);
  font-size: 0.6875rem;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.notice__time::before {
  content: '·';
  margin-right: 8px;
  color: color-mix(in srgb, var(--kd-ink) 40%, transparent);
}

.notice__title {
  margin-top: 4px;
  font-size: 0.9rem;
  font-weight: 400;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.notice.is-unread .notice__title {
  font-weight: 700;
}

.notice__body {
  margin-top: 3px;
  color: color-mix(in srgb, var(--kd-ink) 82%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.notice__dot {
  position: absolute;
  top: 16px;
  right: 14px;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--kd-accent);
  transform: rotate(45deg);
}

.notices__more {
  display: flex;
  justify-content: center;
  margin-top: 20px;
}

.notices__end {
  margin: 24px 0 0;
  color: color-mix(in srgb, var(--kd-ink) 70%, #f2f2f2);
  font-size: 0.75rem;
  text-align: center;
}

/* ── States ─────────────────────────────────────────── */

.notices__skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 24px;
}

.notices__ghost {
  display: block;
  height: 76px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
  border-radius: 16px;
  background: linear-gradient(90deg, #faf8f5 0%, #ffffff 50%, #faf8f5 100%);
  background-size: 200% 100%;
  animation: notices-shimmer 1.4s ease-in-out infinite;
}

.notices__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 24px;
  padding: 24px 20px 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.notices__empty-slot {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: #f2f2f2;
  color: var(--kd-ink);
}

.notices__empty-slot--alert {
  background: color-mix(in srgb, #8c3a2f 12%, #faf8f5);
  color: #8c3a2f;
}

.notices__empty-title,
.notices__empty-copy {
  margin: 0;
  max-width: 32ch;
}

.notices__empty-title {
  margin-top: 4px;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.notices__empty-copy {
  font-size: 0.7875rem;
  line-height: 1.35;
}

.notices__error {
  color: #8c3a2f;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.notices__inline-error {
  margin: 8px 0 0;
}

/* ── Buttons ────────────────────────────────────────── */

.notices__primary,
.notices__outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 16px;
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.notices__primary {
  align-self: stretch;
  margin-top: 8px;
  border: 1px solid var(--kd-accent);
  background: var(--kd-accent);
  color: var(--kd-ink);
}

.notices__outline {
  border: 1px solid var(--kd-primary);
  background: transparent;
  color: var(--kd-primary);
}

.notices__text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--kd-primary);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.notices__mark-all {
  margin-right: -4px;
}

.notices__text:disabled,
.notices__outline:disabled {
  color: color-mix(in srgb, var(--kd-ink) 48%, #f2f2f2);
  border-color: color-mix(in srgb, var(--kd-ink) 20%, transparent);
  text-decoration: none;
  cursor: default;
}

.notices__primary:active,
.notices__outline:active:not(:disabled),
.notices__tool:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.notices__back:focus-visible,
.notices__tool:focus-visible,
.notices__switch:focus-visible,
.notices__primary:focus-visible,
.notices__outline:focus-visible,
.notices__text:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .notice:hover {
    border-color: color-mix(in srgb, var(--kd-ink) 44%, transparent);
  }
}

/* ── Motion ─────────────────────────────────────────── */

.notices-sheet-enter-active {
  transition: clip-path 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease;
}

.notices-sheet-leave-active {
  transition: clip-path 240ms ease-in, opacity 160ms ease;
}

.notices-sheet-enter-from,
.notices-sheet-leave-to {
  clip-path: inset(0 0 100% 0 round 16px);
  opacity: 0;
}

.notices-sheet-enter-to,
.notices-sheet-leave-from {
  clip-path: inset(0 0 0 0 round 16px);
}

@keyframes notice-settle {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes notices-shimmer {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notice,
  .notices__ghost {
    animation: none;
  }

  .notices__switch-track,
  .notices__switch-knob {
    transition: none;
  }

  .notices-sheet-enter-active,
  .notices-sheet-leave-active {
    transition: opacity 120ms ease;
  }

  .notices-sheet-enter-from,
  .notices-sheet-leave-to,
  .notices-sheet-enter-to,
  .notices-sheet-leave-from {
    clip-path: none;
  }
}
</style>
