<template>
  <IonPage>
    <OwnerShell
      title="Plan"
      :lede="isNative ? 'Your plan, what it includes, and what you are using.' : 'Your plan, what each plan includes, and how to upgrade.'"
      :status="pageStatus"
      :error="pageError"
      :claim-count="waitingClaims.length"
    >
      <p v-if="!ownerPlan" class="owner-empty">
        {{ ownedShops.length === 0 ? 'Plans show here once a cafe you claimed is verified.' : 'Plan details are not available right now. Try again in a moment.' }}
      </p>

      <div v-else class="owner-plan">
        <DowngradeBanner />

        <!-- Your cafes -->
        <section class="owner-plan__panel" aria-labelledby="owner-plan-cafes">
          <h2 id="owner-plan-cafes">{{ ownerPlan.cafes.length === 1 ? 'Your cafe' : 'Your cafes' }}</h2>
          <p v-if="pioneer" class="owner-plan__strong">{{ pioneer }}</p>
          <p v-if="ownerPlan.cafes.length === 0" class="owner-plan__muted">No verified cafes yet.</p>
          <article
            v-for="cafe in cafeViews"
            :key="cafe.plan.shopId"
            class="owner-plan__cafe"
            :aria-labelledby="`owner-plan-cafe-${cafe.plan.shopId}`"
          >
            <div class="owner-plan__cafe-head">
              <h3 :id="`owner-plan-cafe-${cafe.plan.shopId}`">{{ cafe.plan.name }}</h3>
              <span class="owner-plan__tier">{{ cafe.plan.label }}</span>
              <p class="admin-status" :class="`admin-status--${cafePlanStateTone(cafe.plan)}`">
                {{ cafePlanStateLabel(cafe.plan) }}
              </p>
            </div>
            <p v-if="cafe.dates" class="owner-plan__muted">{{ cafe.dates }}</p>
            <div v-if="cafe.grace" class="owner-plan__grace" role="status">
              <TriangleAlert :size="16" :stroke-width="2.25" aria-hidden="true" />
              <span>{{ cafe.grace }}</span>
            </div>
            <NuxtLink
              v-if="choosableIds.has(cafe.plan.shopId)"
              class="owner-btn owner-btn--ghost owner-plan__choose"
              :to="OWNER_PLAN_CARDS_PATH"
            >
              {{ cafe.plan.inGrace ? 'Choose stamp cards to keep' : 'Change which stamp cards run' }}
            </NuxtLink>
            <div class="owner-plan__meters">
              <PlanMeter v-for="meter in cafe.meters" :key="meter.key" :meter="meter" />
            </div>
          </article>
        </section>

        <!-- Subscriptions -->
        <section class="owner-plan__panel" aria-labelledby="owner-plan-subs">
          <h2 id="owner-plan-subs">Plan history</h2>
          <p v-if="ownerSubscriptions.length === 0" class="owner-plan__muted">
            No Pro or Chain plan on your account yet. Your cafes use Starter.
          </p>
          <ul v-else class="owner-plan__rows">
            <li v-for="sub in ownerSubscriptions" :key="sub.id" class="owner-plan__row">
              <div>
                <p class="owner-plan__strong">{{ sub.label }} · {{ subscriptionSourceLabel(sub.source) }}</p>
                <p class="owner-plan__muted">{{ subscriptionDatesText(sub) }}</p>
                <p v-if="sub.coveredShopIds.length" class="owner-plan__muted">
                  {{ sub.coveredShopIds.map(cafeName).join(', ') }}
                </p>
              </div>
              <p class="admin-status" :class="`admin-status--${subscriptionStateTone(sub.state)}`">
                {{ subscriptionStateLabel(sub.state) }}
              </p>
            </li>
          </ul>
        </section>

        <!-- Compare -->
        <section class="owner-plan__compare" aria-labelledby="owner-plan-compare">
          <h2 id="owner-plan-compare">Compare plans</h2>
          <p v-if="tiers.length === 0" class="owner-empty">Plan details are not available right now.</p>
          <ul v-else class="owner-plan__tiers">
            <li v-for="tier in tiers" :key="tier.code">
              <article class="owner-plan__tier-card" :class="{ 'is-current': currentTiers.has(tier.code) }">
                <div class="owner-plan__tier-head">
                  <h3>{{ tier.label }}</h3>
                  <p v-if="currentTiers.has(tier.code)" class="owner-plan__current">Current plan</p>
                </div>
                <p v-if="tierPriceText(tier, isNative)" class="owner-plan__price">{{ tierPriceText(tier, isNative) }}</p>
                <ul class="owner-plan__lines">
                  <li v-for="line in tierFeatureLines(tier)" :key="line">
                    <Check :size="14" :stroke-width="2.5" aria-hidden="true" />
                    {{ line }}
                  </li>
                </ul>
              </article>
            </li>
          </ul>
          <p v-if="chainNote" class="owner-plan__muted">{{ chainNote }}</p>
        </section>

        <!-- Upgrade request -->
        <section v-if="ownerPlan.openRequest" class="owner-plan__panel" aria-labelledby="owner-plan-request">
          <h2 id="owner-plan-request">Upgrade request</h2>
          <p class="owner-plan__request" role="status">
            {{ openRequestText(ownerPlan.openRequest, cafeName, openRequestAt) }}
          </p>
          <p class="owner-plan__muted">One request at a time. You can send another after this one is handled.</p>
        </section>

        <form
          v-else-if="!isNative"
          class="owner-plan__panel"
          aria-labelledby="owner-plan-request"
          novalidate
          @submit.prevent="onRequest"
        >
          <h2 id="owner-plan-request">Request an upgrade</h2>
          <p class="owner-plan__muted">
            Send a request and the KapeDoko team will reach out to set it up. Nothing is charged here.
          </p>

          <fieldset class="owner-plan__fieldset">
            <legend class="owner-plan__label">Plan</legend>
            <div class="owner-plan__chips">
              <label
                v-for="option in tierOptions"
                :key="option.code"
                class="owner-chip"
                :class="{ 'is-active': requestTier === option.code }"
              >
                <input v-model="requestTier" class="sr-only" type="radio" :value="option.code" />
                {{ option.label }}
              </label>
            </div>
          </fieldset>

          <label v-if="ownerPlan.cafes.length > 1" class="owner-plan__field">
            <span class="owner-plan__label">Cafe (optional)</span>
            <select v-model="requestShopId">
              <option value="">All my cafes or not sure</option>
              <option v-for="cafe in ownerPlan.cafes" :key="cafe.shopId" :value="cafe.shopId">{{ cafe.name }}</option>
            </select>
          </label>

          <label class="owner-plan__field">
            <span class="owner-plan__label">Message (optional)</span>
            <textarea
              v-model="requestMessage"
              rows="4"
              :maxlength="PLAN_REQUEST_MESSAGE_MAX"
              placeholder="Best time to reach you, or what you need."
              :aria-invalid="messageError ? 'true' : undefined"
              :aria-describedby="messageError ? 'owner-plan-message-error' : undefined"
            />
            <span class="owner-plan__muted">{{ requestMessage.trim().length }} / {{ PLAN_REQUEST_MESSAGE_MAX }}</span>
            <span v-if="messageError" id="owner-plan-message-error" class="owner-plan__error">{{ messageError }}</span>
          </label>

          <p v-if="formError" class="owner-plan__error" role="alert">{{ formError }}</p>

          <button
            class="owner-btn owner-plan__submit"
            type="submit"
            :disabled="sending || Boolean(messageError)"
            :aria-busy="sending || undefined"
          >
            <OwnerBusyLabel :busy="sending">
              {{ sending ? 'Sending…' : 'Send request' }}
            </OwnerBusyLabel>
          </button>
        </form>
      </div>
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { onIonViewWillEnter } from '@ionic/vue'
import { Check, TriangleAlert } from 'lucide-vue-next'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import DowngradeBanner from '~/components/plan/DowngradeBanner.vue'
import PlanMeter from '~/components/plan/PlanMeter.vue'
import {
  cafePlanDatesText,
  cafePlanStateLabel,
  cafePlanStateTone,
  openRequestText,
  pioneerLine,
  PLAN_REQUEST_MESSAGE_MAX,
  planMeters,
  subscriptionDatesText,
  subscriptionSourceLabel,
  subscriptionStateLabel,
  subscriptionStateTone,
  tierFeatureLines,
  tierPriceText,
  upgradeMessageError,
  upgradeRequestErrorCopy,
  upgradeTierOptions,
  type UpgradeTier,
} from '~/utils/plan-ui'
import { activePioneer, graceText, pioneerStatusText } from '~/utils/plans'
import { choosableCafes, OWNER_PLAN_CARDS_PATH } from '~/utils/plan-downgrade'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const toast = useOwnerToast()
const {
  ownedShops,
  waitingClaims,
  ownerPlan,
  planCatalog,
  ownerSubscriptions,
  openRequestAt,
  status,
  error,
  loadDesk,
  requestUpgrade,
} = desk

const isNative = ref(false)
const requestTier = ref<UpgradeTier>('pro')
const requestShopId = ref('')
const requestMessage = ref('')
const formError = ref('')
const sending = ref(false)

const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  return status.value
})
// requestUpgrade also writes the shared desk error; the form shows its own copy.
const pageError = computed(() => (formError.value ? '' : error.value))

const nearPct = computed(() => planCatalog.value?.settings.nearPct)
const tiers = computed(() => [...(planCatalog.value?.tiers ?? [])].sort((a, b) => a.sortOrder - b.sortOrder))
const tierOptions = computed(() => upgradeTierOptions(planCatalog.value?.tiers))
const currentTiers = computed(() => new Set((ownerPlan.value?.cafes ?? []).map((cafe) => cafe.tier)))
const messageError = computed(() => upgradeMessageError(requestMessage.value))

const pioneer = computed(() => pioneerLine(pioneerStatusText(activePioneer(ownerPlan.value?.pioneer ?? []))))

const { downgrade } = useDowngradeStatus()
const choosableIds = computed(() => new Set(choosableCafes(downgrade.value).map((cafe) => cafe.shopId)))

const cafeViews = computed(() =>
  (ownerPlan.value?.cafes ?? []).map((plan) => ({
    plan,
    dates: cafePlanDatesText(plan),
    grace: graceText(plan),
    meters: planMeters(plan, nearPct.value),
  })),
)

const chainNote = computed(() => {
  const min = planCatalog.value?.settings.chainMinCafes ?? ownerPlan.value?.chain.minCafes
  return min ? `Chain is for owners with ${min} or more cafes.` : null
})

const cafeName = (id: string) =>
  ownerPlan.value?.cafes.find((cafe) => cafe.shopId === id)?.name
  ?? ownedShops.value.find((shop) => shop.id === id)?.name
  ?? 'a cafe'

const onRequest = async () => {
  formError.value = ''
  if (messageError.value) {
    formError.value = messageError.value
    return
  }
  sending.value = true
  try {
    await requestUpgrade(requestTier.value, requestMessage.value, requestShopId.value || null)
    error.value = ''
    requestMessage.value = ''
    toast.success('Upgrade request sent', 'The KapeDoko team will reach out.')
  } catch (err) {
    formError.value = upgradeRequestErrorCopy(err instanceof Error ? err.message : null)
    error.value = ''
    toast.error('Could not send your request', formError.value)
  } finally {
    sending.value = false
  }
}

// Owners with no cafe left on Starter start the form on Chain.
let tierTouched = false
watch(requestTier, () => {
  tierTouched = true
}, { flush: 'sync' })
watch(ownerPlan, (plan) => {
  if (tierTouched || !plan?.cafes.length) return
  if (plan.cafes.every((cafe) => cafe.tier !== 'starter')) {
    requestTier.value = 'chain'
    tierTouched = false
  }
}, { immediate: true })

watch(tierOptions, (options) => {
  if (!options.some((option) => option.code === requestTier.value) && options[0]) {
    requestTier.value = options[0].code as UpgradeTier
  }
})

onMounted(() => {
  isNative.value = Capacitor.isNativePlatform()
  void loadDesk()
})

onIonViewWillEnter(() => {
  if (status.value === 'ready') void loadDesk()
})
</script>

<style scoped>
.owner-plan {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
}

.owner-plan p,
.owner-plan h2,
.owner-plan h3 {
  margin: 0;
}

.owner-plan h2 {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.owner-plan__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.owner-plan__muted {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-plan__strong {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-plan__label {
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-plan__error {
  color: var(--kd-destructive);
  font-size: 0.7875rem;
  font-weight: 700;
}

.owner-plan__cafe {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.owner-plan__cafe-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

.owner-plan__cafe-head h3 {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.owner-plan__tier {
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
}

.owner-plan__grace {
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

.owner-plan__grace svg {
  flex: 0 0 auto;
  margin-top: 1px;
}

.owner-plan__choose {
  align-self: flex-start;
}

.owner-plan__meters {
  display: grid;
  gap: 12px;
}

@media (min-width: 720px) {
  .owner-plan__meters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 24px;
  }
}

.owner-plan__rows {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.owner-plan__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 10%, transparent);
}

.owner-plan__row:last-child {
  border-bottom: 0;
}

.owner-plan__compare {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.owner-plan__tiers {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (min-width: 720px) {
  .owner-plan__tiers {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.owner-plan__tier-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  box-sizing: border-box;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.owner-plan__tier-card.is-current {
  border-color: var(--kd-primary);
  box-shadow: inset 0 3px 0 var(--kd-primary);
}

.owner-plan__tier-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.owner-plan__tier-head h3 {
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.owner-plan__current {
  color: var(--kd-primary);
  font-size: 0.75rem;
  font-weight: 700;
}

.owner-plan__price {
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.owner-plan__lines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-plan__lines li {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.owner-plan__lines svg {
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--kd-primary);
}

.owner-plan__request {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-plan__fieldset {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
}

.owner-plan__fieldset legend {
  margin-bottom: 6px;
  padding: 0;
}

.owner-plan__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.owner-plan__chips .owner-chip:focus-within {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.owner-plan__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.owner-plan__field select,
.owner-plan__field textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 10px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #ffffff;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.85rem;
}

.owner-plan__field textarea {
  resize: vertical;
}

.owner-plan__field select:focus-visible,
.owner-plan__field textarea:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.owner-plan__submit {
  align-self: flex-start;
}

:root.is-android .owner-plan__field select {
  min-height: 48px;
}
</style>
