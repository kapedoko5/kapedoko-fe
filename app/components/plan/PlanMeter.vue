<template>
  <div class="plan-meter" :class="`is-${meter.state.status}`">
    <div class="plan-meter__head">
      <span class="plan-meter__label">{{ label || meter.label }}</span>
      <span class="plan-meter__value">
        {{ meter.text }}
        <span v-if="meter.flag" class="plan-meter__flag">{{ meter.flag }}</span>
      </span>
    </div>
    <div
      v-if="meter.state.limit !== null && meter.state.limit > 0"
      class="plan-meter__track"
      role="meter"
      :aria-label="label || meter.label"
      :aria-valuenow="Math.min(meter.state.used, meter.state.limit)"
      aria-valuemin="0"
      :aria-valuemax="meter.state.limit"
      :aria-valuetext="meter.flag ? `${meter.text}, ${meter.flag}` : meter.text"
    >
      <span class="plan-meter__fill" :style="{ width: `${meter.pct}%` }" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { PlanMeter } from '~/utils/plan-ui'

defineProps<{
  meter: PlanMeter
  label?: string
}>()
</script>

<style scoped>
.plan-meter {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plan-meter__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  font-size: 0.7875rem;
  line-height: 1.3;
}

.plan-meter__label {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
}

.plan-meter__value {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.plan-meter__flag {
  font-size: 0.75rem;
}

.plan-meter.is-near .plan-meter__flag {
  color: color-mix(in srgb, var(--kd-accent) 70%, var(--kd-ink));
}

.plan-meter.is-at .plan-meter__flag,
.plan-meter.is-over .plan-meter__flag {
  color: var(--kd-destructive);
}

.plan-meter__track {
  height: 6px;
  overflow: hidden;
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-ink) 10%, #faf8f5);
}

.plan-meter__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--kd-primary);
  transition: width 240ms cubic-bezier(0.16, 1, 0.3, 1);
}

.plan-meter.is-near .plan-meter__fill {
  background: var(--kd-accent);
}

.plan-meter.is-at .plan-meter__fill,
.plan-meter.is-over .plan-meter__fill {
  background: var(--kd-destructive);
}

@media (prefers-reduced-motion: reduce) {
  .plan-meter__fill {
    transition: none;
  }
}
</style>
