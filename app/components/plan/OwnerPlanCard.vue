<template>
  <section v-if="cafes.length" class="owner-plan-card" aria-labelledby="owner-plan-card-title">
    <div class="owner-plan-card__head">
      <div class="owner-plan-card__name">
        <p class="owner-plan-card__kicker">Your plan</p>
        <h2 id="owner-plan-card-title">{{ headline }}</h2>
      </div>
      <p v-if="single" class="admin-status" :class="`admin-status--${cafePlanStateTone(single)}`">
        {{ cafePlanStateLabel(single) }}
      </p>
    </div>

    <p v-if="pioneer" class="owner-plan-card__pioneer">{{ pioneer }}</p>
    <p v-if="single && datesLine" class="owner-plan-card__muted">{{ datesLine }}</p>

    <div v-for="line in graceLines" :key="line.shopId" class="owner-plan-card__grace" role="status">
      <TriangleAlert :size="16" :stroke-width="2.25" aria-hidden="true" />
      <span>
        <template v-if="!single">{{ line.name }}: </template>{{ line.text }}
      </span>
    </div>

    <div v-if="single" class="owner-plan-card__meters">
      <PlanMeter v-for="meter in singleMeters" :key="meter.key" :meter="meter" />
    </div>

    <ul v-else class="owner-plan-card__cafes">
      <li v-for="row in cafeRows" :key="row.plan.shopId" class="owner-plan-card__cafe">
        <div class="owner-plan-card__cafe-head">
          <span class="owner-plan-card__cafe-name">{{ row.plan.name }}</span>
          <span class="owner-plan-card__cafe-tier">{{ row.plan.label }}</span>
        </div>
        <p class="owner-plan-card__muted">
          {{ row.usage }}
          <span v-if="row.flag" class="owner-plan-card__flag" :class="`is-${row.status}`">· {{ row.flag }}</span>
        </p>
      </li>
    </ul>

    <div class="owner-plan-card__actions">
      <NuxtLink class="owner-btn" :to="OWNER_PLAN_PATH" @click="goPlan">{{ deskPlanCta(cafes, isNative) }}</NuxtLink>
      <p v-if="ownerPlan?.openRequest" class="owner-plan-card__muted">
        {{ planLabel(ownerPlan.openRequest.requestedTier) }} upgrade request sent.
      </p>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { TriangleAlert } from 'lucide-vue-next'
import PlanMeter from '~/components/plan/PlanMeter.vue'
import { settleOwnerIonPages } from '~/utils/owner-nav'
import {
  cafePlanDatesText,
  cafePlanStateLabel,
  cafePlanStateTone,
  compactUsageLine,
  deskPlanCta,
  deskPlanHeadline,
  limitFlag,
  OWNER_PLAN_PATH,
  pioneerLine,
  planMeters,
  worstLimitStatus,
} from '~/utils/plan-ui'
import { activePioneer, graceText, isInGrace, pioneerStatusText, planLabel } from '~/utils/plans'

const { ownerPlan, planCatalog } = useShopOwnership()

const isNative = ref(false)
onMounted(() => {
  isNative.value = Capacitor.isNativePlatform()
})

const nearPct = computed(() => planCatalog.value?.settings.nearPct)
const cafes = computed(() => ownerPlan.value?.cafes ?? [])
const single = computed(() => (cafes.value.length === 1 ? cafes.value[0]! : null))
const headline = computed(() => deskPlanHeadline(cafes.value))
const singleMeters = computed(() => (single.value ? planMeters(single.value, nearPct.value) : []))
const datesLine = computed(() => (single.value ? cafePlanDatesText(single.value) : null))

const pioneer = computed(() => {
  const list = ownerPlan.value?.pioneer ?? []
  return pioneerLine(pioneerStatusText(activePioneer(list)))
})

const graceLines = computed(() =>
  cafes.value
    .filter((plan) => isInGrace(plan))
    .map((plan) => ({ shopId: plan.shopId, name: plan.name, text: graceText(plan) ?? '' }))
    .filter((line) => line.text),
)

const cafeRows = computed(() =>
  cafes.value.map((plan) => {
    const meters = planMeters(plan, nearPct.value)
    const status = worstLimitStatus(meters)
    return { plan, usage: compactUsageLine(meters), status, flag: limitFlag(status) }
  }),
)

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
.owner-plan-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
}

.owner-plan-card p,
.owner-plan-card h2 {
  margin: 0;
}

.owner-plan-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px 12px;
}

.owner-plan-card__kicker {
  color: var(--kd-primary);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-plan-card__name h2 {
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.owner-plan-card__pioneer {
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-plan-card__muted {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-plan-card__grace {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 60%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.35;
}

.owner-plan-card__grace svg {
  flex: 0 0 auto;
  margin-top: 1px;
}

.owner-plan-card__meters {
  display: grid;
  gap: 12px;
  padding-top: 4px;
}

@media (min-width: 720px) {
  .owner-plan-card__meters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 24px;
  }
}

.owner-plan-card__cafes {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.owner-plan-card__cafe {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 10%, transparent);
}

.owner-plan-card__cafe:first-child {
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 10%, transparent);
}

.owner-plan-card__cafe-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.owner-plan-card__cafe-name {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.owner-plan-card__cafe-tier {
  color: var(--kd-primary);
  font-size: 0.75rem;
  font-weight: 700;
}

.owner-plan-card__flag {
  font-weight: 700;
}

.owner-plan-card__flag.is-at,
.owner-plan-card__flag.is-over {
  color: var(--kd-destructive);
}

.owner-plan-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding-top: 4px;
}
</style>
