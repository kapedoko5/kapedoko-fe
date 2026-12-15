<template>
  <section class="cafe-plan" aria-labelledby="cafe-plan-title">
    <div class="cafe-plan__mast">
      <h3 id="cafe-plan-title">Plan & Pioneer</h3>
      <p v-if="state === 'loading'" class="cafe-plan__lede">Loading plan…</p>
      <p v-else-if="state === 'error'" class="admin-error" role="alert">{{ error }}</p>
      <p v-else-if="!ownerId" class="cafe-plan__lede">No verified owner, so this cafe is on Starter. Plans follow the verified owner.</p>
      <p v-else-if="cafe" class="cafe-plan__lede">
        <span class="admin-status" :class="`admin-status--${planStateTone(cafe.plan.state)}`">
          {{ cafe.plan.label }} · {{ planStateLabel(cafe.plan.state) }}
        </span>
        <template v-if="cafe.plan.tier !== 'starter'">
          {{ planSourceLabel(cafe.plan.source) }} · ends {{ cafe.plan.endsAt ? formatAdminDate(cafe.plan.endsAt) : 'never' }}
        </template>
      </p>
      <p v-if="cafe?.pioneer" class="cafe-plan__lede">
        <span class="admin-status" :class="`admin-status--${pioneerStatusTone(cafe.pioneer.status)}`">Pioneer · {{ pioneerStatusLabel(cafe.pioneer.status) }}</span>
        <template v-if="cafe.pioneer.status === 'active'"> Free until {{ formatAdminDate(cafe.pioneer.freeUntil) }}</template>
      </p>
    </div>
    <ul v-if="cafe" class="cafe-plan__meters">
      <li v-for="meter in usageMeters(cafe.limits, cafe.usage)" :key="meter.key" :class="`is-${meter.status}`">
        {{ meter.label }}: <strong>{{ meter.text }}</strong>
      </li>
    </ul>
    <div class="admin-row-actions">
      <NuxtLink v-if="ownerId" class="admin-btn admin-btn--ghost" :to="`/admin/owners?owner=${ownerId}`">Manage owner plan</NuxtLink>
      <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/pioneers">Pioneers</NuxtLink>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { formatAdminDate } from '~/utils/admin-nav'
import {
  pioneerStatusLabel,
  pioneerStatusTone,
  planSourceLabel,
  planStateLabel,
  planStateTone,
  usageMeters,
  type AdminOwnerCafe,
} from '~/utils/admin-plans'

const props = defineProps<{ shopId: string }>()

const plans = useAdminPlans()
const state = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')
const ownerId = ref<string | null>(null)
const cafe = ref<AdminOwnerCafe | null>(null)

const load = async () => {
  state.value = 'loading'
  error.value = ''
  cafe.value = null
  try {
    ownerId.value = await plans.verifiedOwnerOf(props.shopId)
    if (ownerId.value) {
      const owner = await plans.fetchOwner(ownerId.value)
      cafe.value = owner?.cafes.find((row) => row.shopId === props.shopId) ?? null
    }
    state.value = 'ready'
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not load the plan.'
    state.value = 'error'
  }
}

watch(() => props.shopId, () => void load(), { immediate: true })
defineExpose({ reload: load })
</script>

<style scoped>
.cafe-plan {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
}

.cafe-plan__mast {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cafe-plan__mast h3 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.cafe-plan__lede,
.cafe-plan__mast .admin-error {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 78%, #faf8f5);
  font-size: 0.75rem;
  line-height: 1.5;
}

.cafe-plan__meters {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.7875rem;
}

.cafe-plan__meters .is-over strong {
  color: var(--kd-destructive);
}
</style>
