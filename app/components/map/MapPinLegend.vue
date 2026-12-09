<template>
  <section
    class="map-legend"
    :class="{ 'is-open': open, 'is-compact': compact }"
    aria-labelledby="map-legend-title"
    @keydown.esc="onEscape"
  >
    <button
      ref="toggle"
      type="button"
      class="map-legend__toggle"
      :aria-expanded="open"
      aria-controls="map-legend-list"
      @click="setOpen(!open)"
    >
      <MapPin class="map-legend__icon" :size="18" :stroke-width="2" aria-hidden="true" />
      <span id="map-legend-title" class="map-legend__title" :class="{ 'sr-only': compact && !open }">Map key</span>
      <ChevronDown
        v-if="!compact || open"
        class="map-legend__chevron"
        :size="16"
        :stroke-width="2"
        aria-hidden="true"
      />
    </button>

    <ul v-show="open" id="map-legend-list" class="map-legend__list">
      <li class="map-legend__row">
        <span class="map-legend__pin" aria-hidden="true" v-html="LOCAL_PIN_SVG" />
        <span class="map-legend__copy">
          <span class="map-legend__name">Local cafe</span>
          <span class="map-legend__sub">Independent spots</span>
        </span>
      </li>
      <li class="map-legend__row">
        <span class="map-legend__pin" aria-hidden="true" v-html="CUP_PIN_SVG" />
        <span class="map-legend__copy">
          <span class="map-legend__name">Big chain</span>
        </span>
      </li>
      <li v-if="showEvents" class="map-legend__row">
        <span class="map-legend__pin" aria-hidden="true" v-html="EVENT_PIN_SVG" />
        <span class="map-legend__copy">
          <span class="map-legend__name">Event</span>
        </span>
      </li>
    </ul>
  </section>
</template>

<script lang="ts" setup>
import { ChevronDown, MapPin } from 'lucide-vue-next'
import { CUP_PIN_SVG, EVENT_PIN_SVG, LOCAL_PIN_SVG } from '~/utils/map-pins'

const STORAGE_KEY = 'kd.map.legend'

const props = withDefaults(defineProps<{
  /** Compact (phone) layout: collapsed chip by default. */
  compact?: boolean
  showEvents?: boolean
}>(), {
  compact: false,
  showEvents: false,
})

const toggle = ref<HTMLButtonElement | null>(null)
const stored = ref<'open' | 'closed' | null>(null)
const open = computed(() => (stored.value ? stored.value === 'open' : !props.compact))

const readStored = (): 'open' | 'closed' | null => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === 'open' || value === 'closed' ? value : null
  } catch {
    return null
  }
}

const setOpen = (next: boolean) => {
  stored.value = next ? 'open' : 'closed'
  try {
    window.localStorage.setItem(STORAGE_KEY, stored.value)
  } catch {
    // Private mode or storage full: the choice lasts for this visit only.
  }
}

const onEscape = () => {
  if (!open.value) return
  setOpen(false)
  toggle.value?.focus()
}

onMounted(() => {
  stored.value = readStored()
})
</script>

<style scoped>
.map-legend {
  display: flex;
  flex-direction: column;
  max-width: min(240px, calc(100vw - 108px));
  border: 1px solid color-mix(in srgb, var(--kd-ink) 18%, transparent);
  border-radius: 16px;
  background: var(--kd-stock);
  color: var(--kd-ink);
}

/* Compact: the chip stays put and the card grows upward above it. */
.map-legend.is-compact {
  flex-direction: column-reverse;
}

.map-legend.is-compact:not(.is-open) {
  width: 44px;
  height: 44px;
}

.map-legend__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.map-legend.is-compact:not(.is-open) .map-legend__toggle {
  justify-content: center;
  width: 42px;
  height: 42px;
  min-height: 42px;
  padding: 0;
}

.map-legend__toggle:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.map-legend__icon {
  flex: none;
  color: var(--kd-primary);
}

.map-legend__title {
  flex: 1;
  text-align: left;
}

.map-legend__chevron {
  flex: none;
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.map-legend.is-open .map-legend__chevron {
  transform: rotate(180deg);
}

/* Compact opens upward, so the chevron points down to close. */
.map-legend.is-compact.is-open .map-legend__chevron {
  transform: none;
}

.map-legend__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 2px 14px 12px;
  list-style: none;
}

.map-legend.is-compact .map-legend__list {
  padding: 12px 14px 2px;
}

.map-legend__row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.map-legend__pin {
  display: block;
  flex: none;
  width: 26px;
  height: 26px;
}

.map-legend__pin :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.map-legend__copy {
  display: grid;
  min-width: 0;
}

.map-legend__name {
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.25;
}

.map-legend__sub {
  font-size: 0.6875rem;
  line-height: 1.3;
  color: color-mix(in srgb, var(--kd-ink) 72%, transparent);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .map-legend__chevron {
    transition: none;
  }
}
</style>
