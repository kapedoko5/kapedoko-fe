<template>
  <div class="city-tabs" role="tablist" aria-label="Browse cafes by city">
    <button
      v-for="city in cities"
      :key="city.id"
      type="button"
      role="tab"
      class="city-tabs__tab"
      :class="{ 'is-active': city.id === activeId }"
      :aria-selected="city.id === activeId"
      @click="select(city)"
    >
      {{ city.name }}
    </button>
  </div>
</template>

<script lang="ts" setup>
import type { CityTab, MapCity } from '~/utils/map-cities'

defineProps<{ cities: readonly CityTab[]; activeId: string | null }>()
const emit = defineEmits<{ select: [city: MapCity] }>()

const select = (city: MapCity) => emit('select', city)
</script>

<style scoped>
.city-tabs {
  display: flex;
  gap: 8px;
  padding: 2px 20px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  pointer-events: auto;
}

.city-tabs::-webkit-scrollbar {
  display: none;
}

.city-tabs__tab {
  flex: none;
  scroll-snap-align: start;
  min-height: 36px;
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
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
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
