<template>
  <span class="notice-icon" :class="`notice-icon--${visual.tone}`" aria-hidden="true">
    <component :is="icons[visual.icon]" :size="size" :stroke-width="2.25" />
  </span>
</template>

<script lang="ts" setup>
import {
  BadgeCheck,
  Bell,
  CircleCheck,
  CircleX,
  EyeOff,
  Flag,
  Inbox,
  MessageSquare,
  Pencil,
  ShieldX,
  Store,
} from 'lucide-vue-next'
import type { NotificationIconName, NotificationVisual } from '~/types/notification'

withDefaults(defineProps<{ visual: NotificationVisual; size?: number }>(), { size: 18 })

const icons: Record<NotificationIconName, typeof Bell> = {
  store: Store,
  'circle-check': CircleCheck,
  'circle-x': CircleX,
  'badge-check': BadgeCheck,
  'shield-x': ShieldX,
  flag: Flag,
  'eye-off': EyeOff,
  'message-square': MessageSquare,
  inbox: Inbox,
  pencil: Pencil,
  bell: Bell,
}
</script>

<style scoped>
/* Logo-slot proportions: 8px corners, flat tint, no shadow. */
.notice-icon {
  display: grid;
  place-items: center;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  border-radius: 8px;
}

.notice-icon--teal {
  background: color-mix(in srgb, var(--kd-primary) 12%, #faf8f5);
  color: var(--kd-primary);
}

/* Orange is a fill, never thin text: the glyph stays ink on an orange-tinted slot. */
.notice-icon--orange {
  background: color-mix(in srgb, var(--kd-accent) 26%, #faf8f5);
  color: var(--kd-ink);
}

.notice-icon--brick {
  background: color-mix(in srgb, #8c3a2f 12%, #faf8f5);
  color: #8c3a2f;
}

.notice-icon--ink {
  background: #f2f2f2;
  color: var(--kd-ink);
}
</style>
