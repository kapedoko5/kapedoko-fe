<template>
  <button
    v-if="userId"
    type="button"
    class="notice-bell"
    :class="{ 'has-unread': badge, 'is-quiet': tone === 'quiet' }"
    :aria-label="label"
    @click="open"
  >
    <Bell :size="22" :stroke-width="2" aria-hidden="true" />
    <span v-if="badge" :key="badge" class="notice-bell__badge" aria-hidden="true">{{ badge }}</span>
  </button>
</template>

<script lang="ts" setup>
import { Bell } from 'lucide-vue-next'
import { NOTIFICATIONS_PATH, notificationBadgeLabel, notificationBellLabel } from '~/utils/notifications'

const props = withDefaults(
  defineProps<{
    /** `quiet` drops the border for headers that already sit on a label face. */
    tone?: 'print' | 'quiet'
    /** Shells that own their navigation (owner, admin) handle the route change themselves. */
    onOpen?: (path: string) => void | Promise<void>
  }>(),
  { tone: 'print', onOpen: undefined },
)

const { userId, unreadCount } = useNotifications()

const badge = computed(() => notificationBadgeLabel(unreadCount.value))
const label = computed(() => notificationBellLabel(unreadCount.value))

const open = async () => {
  if (props.onOpen) {
    await props.onOpen(NOTIFICATIONS_PATH)
    return
  }
  await navigateTo(NOTIFICATIONS_PATH)
}
</script>

<style scoped>
.notice-bell {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: box-shadow 160ms ease, transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.notice-bell.is-quiet {
  border-color: transparent;
}

.notice-bell:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
  transform: scale(0.97);
}

.notice-bell:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

/* A printed count stamp, ink on orange (the accent contrast rule), clipped to the corner. */
.notice-bell__badge {
  position: absolute;
  top: -6px;
  right: -6px;
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 2px solid #f2f2f2;
  border-radius: 8px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  animation: notice-bell-stamp 260ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes notice-bell-stamp {
  from {
    transform: scale(0.6) rotate(-8deg);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}

@media (hover: hover) and (pointer: fine) {
  .notice-bell:hover {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--kd-ink) 18%, transparent);
  }
}

@media (prefers-reduced-motion: reduce) {
  .notice-bell,
  .notice-bell__badge {
    transition: none;
    animation: none;
  }

  .notice-bell:active {
    transform: none;
  }
}
</style>
