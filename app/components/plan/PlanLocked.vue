<template>
  <div
    class="plan-locked"
    :class="compact ? 'plan-locked--compact' : 'owner-empty'"
    role="note"
  >
    <Lock class="plan-locked__icon" :size="compact ? 15 : 18" :stroke-width="2.25" aria-hidden="true" />
    <div class="plan-locked__copy">
      <p v-if="!compact" class="plan-locked__title">{{ title || `${feature} is not on your plan yet` }}</p>
      <p class="plan-locked__body">
        <slot>{{ lockedFeatureCopy(feature, tier, cafeNames) }}</slot>
      </p>
    </div>
    <NuxtLink
      v-if="showLink"
      class="plan-locked__link"
      :class="compact ? '' : 'owner-btn owner-btn--ghost'"
      :to="OWNER_PLAN_PATH"
      @click="goPlan"
    >
      {{ linkLabel }}
    </NuxtLink>
  </div>
</template>

<script lang="ts" setup>
import { Lock } from 'lucide-vue-next'
import { settleOwnerIonPages } from '~/utils/owner-nav'
import { lockedFeatureCopy, OWNER_PLAN_PATH } from '~/utils/plan-ui'

// Never shows a price: the plan page decides that (and hides it in native shells).
withDefaults(defineProps<{
  /** Owner-facing feature name, e.g. "Ad Poster". */
  feature: string
  /** Plan that unlocks it, e.g. "Pro". */
  tier: string
  /** Cafes still on a plan without the feature. */
  cafeNames?: string[]
  title?: string
  compact?: boolean
  showLink?: boolean
  linkLabel?: string
}>(), {
  cafeNames: () => [],
  title: '',
  compact: false,
  showLink: true,
  linkLabel: 'See plans',
})

const goPlan = (event: MouseEvent) => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(OWNER_PLAN_PATH).then(() => {
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  })
}
</script>

<style scoped>
.plan-locked {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px 12px;
}

.plan-locked__icon {
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--kd-ink);
}

.plan-locked__copy {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.plan-locked p {
  margin: 0;
}

.plan-locked__title {
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.plan-locked__body {
  font-size: 0.7875rem;
  line-height: 1.35;
}

.plan-locked--compact {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 60%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
  color: var(--kd-ink);
}

.plan-locked--compact .plan-locked__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin: -12px 0;
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.plan-locked--compact .plan-locked__link:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
  border-radius: 8px;
}

.owner-empty.plan-locked .plan-locked__link {
  align-self: center;
}

:root.is-android .plan-locked--compact .plan-locked__link {
  min-height: 48px;
}
</style>
