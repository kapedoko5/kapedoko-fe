<template>
  <div ref="strip" class="city-tabs" role="tablist" aria-label="Browse cafes by city">
    <button
      v-for="city in cities"
      :key="city.id"
      type="button"
      role="tab"
      class="city-tabs__tab"
      :class="{ 'is-active': city.id === activeId }"
      :data-city="city.id"
      :aria-selected="city.id === activeId"
      @click="select(city)"
    >
      {{ city.name }}
    </button>
  </div>
</template>

<script lang="ts" setup>
import type { CityTab, MapCity } from '~/utils/map-cities'

const props = defineProps<{ cities: readonly CityTab[]; activeId: string | null }>()
const emit = defineEmits<{ select: [city: MapCity] }>()

const select = (city: MapCity) => emit('select', city)

const strip = ref<HTMLElement | null>(null)

// Keep the chosen city in view without scrolling the page itself.
watch(
  () => props.activeId,
  async (id) => {
    if (!id) return
    await nextTick()
    const tab = strip.value?.querySelector<HTMLElement>(`[data-city="${id}"]`)
    if (!strip.value || !tab) return
    const target = tab.offsetLeft - (strip.value.clientWidth - tab.offsetWidth) / 2
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    strip.value.scrollTo({ left: Math.max(0, target), behavior: reduce ? 'auto' : 'smooth' })
  },
)
</script>

<style scoped>
.city-tabs {
  display: flex;
  gap: 8px;
  padding: 4px 20px 8px;
  /* Chips sit inside the same 20px gutter as the search bar and notes. */
  scroll-padding-inline: 20px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  pointer-events: auto;
}

.city-tabs::-webkit-scrollbar {
  display: none;
}

.city-tabs__tab {
  flex: none;
  min-height: 40px;
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
  border-radius: 999px;
  background: #ffffff;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 4px color-mix(in srgb, var(--kd-ink) 14%, transparent);
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease,
    transform 120ms ease;
}

.city-tabs__tab:active {
  transform: scale(0.96);
}

.city-tabs__tab.is-active {
  border-color: var(--kd-primary);
  background: var(--kd-primary);
  color: #ffffff;
}

.city-tabs__tab:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .city-tabs__tab {
    transition: none;
  }
}
</style>
