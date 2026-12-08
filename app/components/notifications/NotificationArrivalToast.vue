<template>
  <Teleport to="body">
    <div class="notice-toasts" aria-live="polite" aria-relevant="additions">
      <TransitionGroup name="notice-toast">
        <article
          v-for="toast in toasts"
          :key="toast.id"
          class="notice-toast"
          @mouseenter="pause(toast.id)"
          @mouseleave="resume(toast.id)"
          @focusin="pause(toast.id)"
          @focusout="resume(toast.id)"
        >
          <NotificationIcon :visual="notificationVisual(toast.type, toast.category)" :size="16" />
          <div class="notice-toast__copy">
            <p class="notice-toast__title">{{ toast.title }}</p>
            <p v-if="toast.body" class="notice-toast__body">{{ toast.body }}</p>
          </div>
          <div class="notice-toast__actions">
            <button type="button" class="notice-toast__view" @click="view(toast)">View</button>
            <button
              type="button"
              class="notice-toast__close"
              :aria-label="`Dismiss ${toast.title}`"
              @click="dismiss(toast.id)"
            >
              <X :size="16" :stroke-width="2.25" aria-hidden="true" />
            </button>
          </div>
        </article>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { X } from 'lucide-vue-next'
import NotificationIcon from '~/components/notifications/NotificationIcon.vue'
import type { AppNotification } from '~/types/notification'
import { pathFromHref } from '~/utils/app-tabs'
import { NOTIFICATIONS_PATH, notificationVisual, resolveNotificationLink } from '~/utils/notifications'

const TOAST_MS = 5600
const TOAST_LIMIT = 2

const route = useRoute()
const { arrival, userId, markRead } = useNotifications()
const toasts = ref<AppNotification[]>([])
const timers = new Map<string, ReturnType<typeof setTimeout>>()

const onNotificationsPage = () => {
  const path = import.meta.client ? pathFromHref(window.location.href) : route.path
  return path === NOTIFICATIONS_PATH || route.path === NOTIFICATIONS_PATH
}

const clearTimer = (id: string) => {
  const timer = timers.get(id)
  if (timer) clearTimeout(timer)
  timers.delete(id)
}

const dismiss = (id: string) => {
  clearTimer(id)
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

const arm = (id: string) => {
  clearTimer(id)
  timers.set(id, setTimeout(() => dismiss(id), TOAST_MS))
}

const pause = (id: string) => clearTimer(id)
const resume = (id: string) => {
  if (toasts.value.some((toast) => toast.id === id)) arm(id)
}

const view = async (toast: AppNotification) => {
  dismiss(toast.id)
  void markRead(toast.id)
  await navigateTo(resolveNotificationLink(toast.link, toast.category))
}

watch(arrival, (next) => {
  if (!next || onNotificationsPage()) return
  const kept = toasts.value.filter((toast) => toast.id !== next.id)
  const overflow = kept.slice(0, Math.max(0, kept.length - (TOAST_LIMIT - 1)))
  for (const toast of overflow) clearTimer(toast.id)
  toasts.value = [...kept.slice(overflow.length), next]
  arm(next.id)
})

// Sign-out or an account switch clears the arrival; drop anything still showing.
watch(userId, () => {
  for (const id of timers.keys()) clearTimer(id)
  toasts.value = []
})

onBeforeUnmount(() => {
  for (const id of timers.keys()) clearTimer(id)
})
</script>

<style scoped>
.notice-toasts {
  position: fixed;
  z-index: 46;
  top: 0;
  right: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  padding: 12px 16px;
  padding-top: max(12px, env(safe-area-inset-top));
  pointer-events: none;
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

/* A slip off the same label stock: flat face, ink hairline, orange tear-strip on the left. */
.notice-toast {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: min(420px, 100%);
  padding: 12px 6px 12px 14px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 28%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  pointer-events: auto;
}

.notice-toast::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--kd-accent);
}

.notice-toast__copy {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}

.notice-toast__title,
.notice-toast__body {
  margin: 0;
  overflow-wrap: anywhere;
}

.notice-toast__title {
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.25;
}

.notice-toast__body {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  font-size: 0.7875rem;
  line-height: 1.3;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.notice-toast__actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
}

.notice-toast__view,
.notice-toast__close {
  display: grid;
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0 8px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.notice-toast__view {
  color: var(--kd-primary);
  font-size: 0.8125rem;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.notice-toast__view:focus-visible,
.notice-toast__close:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: -2px;
}

.notice-toast-enter-active {
  transition: opacity 200ms ease, transform 260ms cubic-bezier(0.16, 1, 0.3, 1);
}

.notice-toast-leave-active {
  transition: opacity 160ms ease;
}

.notice-toast-enter-from {
  opacity: 0;
  transform: translateY(-8px);
}

.notice-toast-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .notice-toast-enter-active {
    transition: opacity 120ms ease;
  }

  .notice-toast-enter-from {
    transform: none;
  }
}
</style>
