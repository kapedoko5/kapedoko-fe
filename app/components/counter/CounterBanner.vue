<template>
  <div
    class="counter-banner"
    :class="`counter-banner--${tone}`"
    :role="role || undefined"
  >
    <span class="counter-banner__icon" aria-hidden="true">
      <CircleCheck v-if="tone === 'teal'" :size="18" :stroke-width="2.25" />
      <Clock v-else-if="tone === 'note'" :size="18" :stroke-width="2.25" />
      <TriangleAlert v-else :size="18" :stroke-width="2.25" />
    </span>
    <div class="counter-banner__copy">
      <p v-if="title" class="counter-banner__title">{{ title }}</p>
      <p v-if="body" class="counter-banner__body">{{ body }}</p>
      <slot />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { CircleCheck, Clock, TriangleAlert } from 'lucide-vue-next'

withDefaults(defineProps<{
  /** brick: refusals and warnings; teal: done; note: neutral info. */
  tone?: 'brick' | 'teal' | 'note'
  title?: string
  body?: string
  role?: 'alert' | 'status' | ''
}>(), {
  tone: 'brick',
  title: '',
  body: '',
  role: '',
})
</script>

<style scoped>
.counter-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid;
  border-radius: 16px;
}

/* Brick on a light brick wash: #8c3a2f on ~#f3e9e6 is ~7:1. */
.counter-banner--brick {
  border-color: var(--kd-destructive);
  background: color-mix(in srgb, var(--kd-destructive) 9%, #faf8f5);
  color: var(--kd-destructive);
}

.counter-banner--teal {
  border-color: var(--kd-primary);
  background: color-mix(in srgb, var(--kd-primary) 9%, #faf8f5);
  color: var(--kd-primary);
}

.counter-banner--note {
  border-color: color-mix(in srgb, var(--kd-ink) 22%, transparent);
  background: #faf8f5;
  color: var(--kd-ink);
}

.counter-banner__icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  padding-top: 1px;
}

.counter-banner__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.counter-banner__title,
.counter-banner__body {
  margin: 0;
}

.counter-banner__title {
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.25;
}

.counter-banner__body {
  color: var(--kd-ink);
  font-size: 0.8125rem;
  line-height: 1.4;
}
</style>
