<template>
  <div class="stamp-card" role="tablist" aria-label="Your stamp card">
    <p class="stamp-card__label" aria-live="polite">
      {{ complete ? 'Stamp card full!' : `Stamp card · ${count}/${ONBOARDING_STEP_COUNT}` }}
    </p>
    <div class="stamp-card__row">
      <button
        v-for="(item, index) in items"
        :key="item.label"
        type="button"
        role="tab"
        class="stamp-card__slot"
        :class="{ 'is-on': activeStep === index, 'is-earned': earned[index] }"
        :aria-selected="activeStep === index"
        :aria-label="`Step ${index + 1}: ${item.label}${earned[index] ? ', stamped' : ''}`"
        @click="emit('goTo', index)"
      >
        <component :is="item.icon" :size="18" :stroke-width="2.25" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { MapPin, Smile, Wifi } from 'lucide-vue-next'
import { ONBOARDING_STEP_COUNT } from '~/utils/onboarding'

const props = defineProps<{
  activeStep: number
  earned: boolean[]
}>()

const emit = defineEmits<{
  goTo: [step: number]
}>()

const items = [
  { label: 'WiFi and outlets', icon: Wifi },
  { label: 'Vibe', icon: Smile },
  { label: 'Map', icon: MapPin },
]
const count = computed(() => props.earned.filter(Boolean).length)
const complete = computed(() => count.value === ONBOARDING_STEP_COUNT)
</script>

<style scoped>
.stamp-card { margin-top: 12px; }

.stamp-card__label {
  margin: 0 0 2px;
  text-align: center;
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.stamp-card__row { display: flex; justify-content: center; gap: 10px; }

.stamp-card__slot {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1.5px dashed color-mix(in srgb, var(--kd-ink) 40%, transparent);
  border-radius: 50%;
  background: transparent;
  color: color-mix(in srgb, var(--kd-ink) 40%, transparent);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.stamp-card__slot.is-on { border-color: var(--kd-ink); }

.stamp-card__slot.is-earned {
  border-style: solid;
  border-color: var(--kd-accent);
  background: var(--kd-accent);
  color: var(--kd-ink);
  animation: stamp-punch 420ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.stamp-card__slot:focus-visible { outline: 2px solid var(--kd-primary); outline-offset: 2px; }

@keyframes stamp-punch {
  0% { transform: scale(1.5) rotate(-16deg); }
  100% { transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .stamp-card__slot.is-earned { animation: none; }
}
</style>
