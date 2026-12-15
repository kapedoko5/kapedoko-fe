<template>
  <form class="admin-panel plan-tier" novalidate @submit.prevent="onSubmit">
    <div class="plan-tier__mast">
      <h2>{{ tier.label }} <span class="plan-tier__code">{{ tier.code }}</span></h2>
      <p class="admin-meta">
        {{ inForceCopy }} · Now {{ formatAdminPrice(tier.monthlyPrice, tier.currency) }}
      </p>
    </div>

    <div class="plan-tier__row">
      <label class="admin-field" :for="`${uid}-label`">
        Plan name
        <input
          :id="`${uid}-label`"
          v-model="draft.label"
          type="text"
          maxlength="40"
          :aria-invalid="errors.label ? 'true' : undefined"
          :disabled="busy"
        />
        <span v-if="errors.label" class="admin-error">{{ errors.label }}</span>
      </label>
      <div class="admin-field">
        <label :for="`${uid}-price`">Monthly price ({{ tier.currency }})</label>
        <div class="plan-tier__price">
          <input
            :id="`${uid}-price`"
            v-model="draft.price"
            type="text"
            inputmode="decimal"
            placeholder="Coming soon"
            :aria-describedby="`${uid}-price-hint`"
            :aria-invalid="errors.price ? 'true' : undefined"
            :disabled="busy"
          />
          <button
            type="button"
            class="admin-btn admin-btn--ghost"
            :disabled="busy || draft.price === ''"
            @click="draft.price = ''"
          >
            Clear price
          </button>
        </div>
        <span :id="`${uid}-price-hint`" class="admin-meta">
          {{ draft.price.trim() === '' ? 'Owners see "Coming soon". Native apps never show prices.' : 'Shown to owners on the web plan page.' }}
        </span>
        <span v-if="errors.price" class="admin-error">{{ errors.price }}</span>
      </div>
    </div>

    <fieldset class="plan-tier__group">
      <legend class="admin-label">Features</legend>
      <div class="plan-tier__checks">
        <label v-for="key in featureKeys" :key="key" class="admin-field">
          <input v-model="draft.features[key]" type="checkbox" :disabled="busy" />
          {{ planFeatureLabel(key) }}
        </label>
      </div>
    </fieldset>

    <fieldset class="plan-tier__group">
      <legend class="admin-label">Limits</legend>
      <div class="plan-tier__limits">
        <div v-for="key in limitKeys" :key="key" class="plan-tier__limit">
          <label class="admin-field" :for="`${uid}-limit-${key}`">
            {{ planLimitLabel(key) }}
            <input
              :id="`${uid}-limit-${key}`"
              v-model="draft.limits[key]!.value"
              type="text"
              inputmode="numeric"
              :placeholder="draft.limits[key]!.unlimited ? 'Unlimited' : '0'"
              :disabled="busy || draft.limits[key]!.unlimited"
              :aria-invalid="errors[`limit:${key}`] ? 'true' : undefined"
            />
          </label>
          <label class="admin-field">
            <input v-model="draft.limits[key]!.unlimited" type="checkbox" :disabled="busy" />
            Unlimited
          </label>
          <span v-if="errors[`limit:${key}`]" class="admin-error">{{ errors[`limit:${key}`] }}</span>
        </div>
      </div>
    </fieldset>

    <div class="admin-row-actions">
      <button class="admin-btn" type="submit" :disabled="busy || !dirty" :aria-busy="busy || undefined">
        <AdminBusyLabel :busy="busy">{{ busy ? 'Saving…' : `Save ${tier.label}` }}</AdminBusyLabel>
      </button>
      <button type="button" class="admin-btn admin-btn--ghost" :disabled="busy || !dirty" @click="reset">
        Undo changes
      </button>
      <p v-if="serverError" class="admin-error" role="alert">{{ serverError }}</p>
    </div>
  </form>
</template>

<script lang="ts" setup>
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import {
  formatAdminPrice,
  orderedFeatureKeys,
  planFeatureLabel,
  planLimitLabel,
  tierDraftFrom,
  tierUpdateArgs,
  validateTierDraft,
  type AdminPlanTier,
  type TierDraft,
  type TierDraftErrors,
  type TierUpdateArgs,
} from '~/utils/admin-plans'

const props = defineProps<{
  tier: AdminPlanTier
  busy?: boolean
  serverError?: string
}>()

const emit = defineEmits<{
  save: [args: TierUpdateArgs]
}>()

const uid = useId()
const draft = reactive<TierDraft>(tierDraftFrom(props.tier))
const errors = ref<TierDraftErrors>({})

const featureKeys = computed(() => orderedFeatureKeys(props.tier.features))
const limitKeys = computed(() => Object.keys(draft.limits))
const dirty = computed(() => tierUpdateArgs(props.tier, draft) !== null)
const inForceCopy = computed(() => {
  const n = props.tier.subscriptionsInForce
  return n === 1 ? '1 subscription in force' : `${n} subscriptions in force`
})

const reset = () => {
  Object.assign(draft, tierDraftFrom(props.tier))
  errors.value = {}
}

watch(() => props.tier, reset)

const onSubmit = () => {
  errors.value = validateTierDraft(draft)
  if (Object.keys(errors.value).length) return
  const args = tierUpdateArgs(props.tier, draft)
  if (args) emit('save', args)
}
</script>

<style scoped>
.plan-tier {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.plan-tier__mast .admin-meta {
  margin-top: 4px;
}

.plan-tier__code {
  margin-left: 6px;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
}

.plan-tier__row {
  display: grid;
  gap: 16px;
}

.plan-tier__price {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.plan-tier__price input {
  flex: 1 1 140px;
  width: auto;
}

.plan-tier__group {
  min-width: 0;
  margin: 0;
  padding: 12px 0 0;
  border: 0;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.plan-tier__group legend {
  padding: 12px 0 8px;
}

.plan-tier__checks {
  display: grid;
  gap: 8px 16px;
}

.plan-tier__checks .admin-field {
  font-weight: 400;
}

.plan-tier__limits {
  display: grid;
  gap: 16px;
}

.plan-tier__limit {
  display: grid;
  gap: 6px;
}

.plan-tier__limit .admin-field:has(> input[type='checkbox']) {
  font-weight: 400;
}

.plan-tier .admin-row-actions .admin-error {
  flex-basis: 100%;
}

@media (min-width: 768px) {
  .plan-tier__row {
    grid-template-columns: 1fr 1fr;
    align-items: start;
  }

  .plan-tier__checks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .plan-tier__limits {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
