<template>
  <section class="admin-panel owner-detail" :aria-labelledby="`${uid}-title`">
    <div class="owner-detail__mast">
      <div>
        <h2 :id="`${uid}-title`">{{ ownerName(owner) }}</h2>
        <p class="admin-meta">
          {{ owner.email || 'No email' }} · {{ cafeCountCopy }} · Best plan {{ tierLabel(owner.bestTier) }}
        </p>
      </div>
      <div class="admin-row-actions">
        <button type="button" class="admin-btn" :disabled="busy" @click="openAssign(null)">Assign plan</button>
        <button type="button" class="admin-btn admin-btn--ghost" :disabled="busy" @click="emit('close')">Close</button>
      </div>
    </div>

    <h3 class="owner-detail__head">Cafes</h3>
    <p v-if="owner.cafes.length === 0" class="admin-meta">No verified cafes on this account.</p>
    <div v-else class="owner-detail__cafes">
      <article v-for="cafe in owner.cafes" :key="cafe.shopId" class="owner-cafe">
        <div class="owner-cafe__mast">
          <NuxtLink class="owner-cafe__name" :to="`/admin/cafes/${cafe.shopId}`">{{ cafe.name }}</NuxtLink>
          <span class="admin-status" :class="`admin-status--${planStateTone(cafe.plan.state)}`">
            {{ cafe.plan.label }} · {{ planStateLabel(cafe.plan.state) }}
          </span>
          <span v-if="cafe.isChain" class="admin-status">Big chain (national)</span>
          <span v-if="cafe.pioneer" class="admin-status" :class="`admin-status--${pioneerStatusTone(cafe.pioneer.status)}`">
            Pioneer · {{ pioneerStatusLabel(cafe.pioneer.status) }}
          </span>
        </div>
        <p class="admin-meta">
          <template v-if="cafe.plan.tier === 'starter'">Starter (no plan in force).</template>
          <template v-else>
            {{ planSourceLabel(cafe.plan.source) }} · from {{ formatAdminDate(cafe.plan.startsAt) }}
            · ends {{ cafe.plan.endsAt ? formatAdminDate(cafe.plan.endsAt) : 'never' }}
            <template v-if="cafe.plan.inGrace"> · grace until {{ formatAdminDate(cafe.plan.graceUntil) }}</template>
          </template>
          <template v-if="cafe.pioneer?.status === 'active'"> · free until {{ formatAdminDate(cafe.pioneer.freeUntil) }}</template>
        </p>
        <ul class="owner-meters">
          <li v-for="meter in usageMeters(cafe.limits, cafe.usage, nearPct)" :key="meter.key" :class="`is-${meter.status}`">
            <span class="owner-meters__label">{{ meter.label }}</span>
            <span class="owner-meters__value">{{ meter.text }}</span>
            <span
              v-if="meter.limit !== null"
              class="owner-meters__bar"
              role="meter"
              :aria-label="meter.label"
              :aria-valuenow="meter.used"
              aria-valuemin="0"
              :aria-valuemax="meter.limit"
            ><span :style="{ width: `${meter.pct}%` }" /></span>
          </li>
        </ul>
      </article>
    </div>

    <h3 class="owner-detail__head">Subscriptions</h3>
    <p v-if="owner.subscriptions.length === 0" class="admin-meta">No subscriptions. Every cafe is on Starter.</p>
    <div v-else class="owner-detail__subs">
      <article v-for="sub in owner.subscriptions" :key="sub.id" class="owner-sub">
        <div class="owner-cafe__mast">
          <strong>{{ sub.tierLabel }}</strong>
          <span class="admin-status" :class="`admin-status--${planStateTone(sub.state)}`">{{ planStateLabel(sub.state) }}</span>
          <span class="admin-meta owner-sub__source">{{ planSourceLabel(sub.source) }}</span>
        </div>
        <dl class="owner-sub__facts">
          <div><dt>Window</dt><dd class="admin-range">{{ formatAdminDate(sub.startsAt) }} – {{ sub.endsAt ? formatAdminDate(sub.endsAt) : 'no end date' }}</dd></div>
          <div v-if="sub.effectiveGraceUntil && sub.state !== 'cancelled'"><dt>Grace until</dt><dd>{{ formatAdminDate(sub.effectiveGraceUntil) }}</dd></div>
          <div><dt>Cafes</dt><dd>{{ subCafes(sub) }}</dd></div>
          <div v-if="sub.lockedMonthlyPrice !== null || sub.discountPct !== null">
            <dt>Price</dt>
            <dd>
              <template v-if="sub.lockedMonthlyPrice !== null">Locked at {{ formatAdminPrice(sub.lockedMonthlyPrice) }}</template>
              <template v-if="sub.discountPct !== null"> {{ sub.lockedMonthlyPrice !== null ? '·' : '' }} {{ sub.discountPct }}% off</template>
            </dd>
          </div>
          <div v-if="sub.billingRef"><dt>Billing ref</dt><dd>{{ sub.billingRef }}</dd></div>
          <div v-if="sub.adminNotes"><dt>Notes</dt><dd class="owner-sub__notes">{{ sub.adminNotes }}</dd></div>
        </dl>
        <div v-if="sub.status === 'active'" class="admin-row-actions">
          <template v-if="sub.source === 'pioneer'">
            <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/pioneers">Manage on Pioneers</NuxtLink>
          </template>
          <template v-else>
            <button type="button" class="admin-btn admin-btn--ghost" :disabled="busy" @click="openAssign(sub)">Override</button>
            <button v-if="sub.endsAt" type="button" class="admin-btn admin-btn--ghost" :disabled="busy" @click="openExtend(sub)">Extend</button>
            <button type="button" class="admin-btn admin-btn--danger" :disabled="busy" @click="openCancel(sub)">Cancel</button>
          </template>
        </div>
      </article>
    </div>

    <h3 class="owner-detail__head">Open plan requests</h3>
    <p v-if="owner.openRequests.length === 0" class="admin-meta">No open requests.</p>
    <div v-else class="owner-detail__subs">
      <article v-for="req in owner.openRequests" :key="req.id" class="owner-sub">
        <div class="owner-cafe__mast">
          <strong>Wants {{ req.requestedTierLabel }}</strong>
          <span class="admin-status" :class="`admin-status--${planRequestStatusTone(req.status)}`">{{ planRequestStatusLabel(req.status) }}</span>
        </div>
        <p class="admin-meta">
          {{ req.shopName || 'Whole account' }}<template v-if="req.currentTier"> · now {{ tierLabel(req.currentTier) }}</template>
          · sent {{ formatAdminDate(req.createdAt) }}
        </p>
        <p v-if="req.message" class="owner-sub__notes">“{{ req.message }}”</p>
        <p v-if="req.adminNotes" class="admin-meta owner-sub__notes">Notes: {{ req.adminNotes }}</p>
        <div class="admin-row-actions">
          <button type="button" class="admin-btn admin-btn--ghost" :disabled="busy" @click="openRequest(req)">Handle request</button>
        </div>
      </article>
    </div>

    <!-- Assign / override -->
    <AdminLoyaltyDialog
      :open="dialog === 'assign'"
      :title="editingSub ? `Override ${editingSub.tierLabel} plan` : `Assign a plan to ${ownerName(owner)}`"
      :message="editingSub ? 'Every field below replaces the stored value.' : 'Pioneer plans come from Pioneer enrollment, not from here.'"
      :confirm-label="editingSub ? 'Save override' : 'Assign plan'"
      :busy="busy"
      :error="dialogError"
      @confirm="submitAssign"
      @cancel="closeDialog"
    >
      <label>
        Plan
        <select v-model="subDraft.tier">
          <option v-for="tier in paidTiers" :key="tier.code" :value="tier.code">{{ tier.label }}</option>
        </select>
        <span v-if="subErrors.tier" class="owner-detail__err">{{ subErrors.tier }}</span>
      </label>
      <label>
        Source
        <select v-model="subDraft.source">
          <option v-for="source in ASSIGNABLE_SOURCES" :key="source" :value="source">{{ planSourceLabel(source) }}</option>
        </select>
      </label>
      <fieldset class="owner-detail__fieldset">
        <legend>Cafes covered</legend>
        <label v-for="cafe in cafeChoices" :key="cafe.id" class="owner-detail__check">
          <input v-model="subDraft.shopIds" type="checkbox" :value="cafe.id" />
          {{ cafe.name }}
        </label>
        <span v-if="subErrors.shopIds" class="owner-detail__err">{{ subErrors.shopIds }}</span>
      </fieldset>
      <label>
        Starts
        <input v-model="subDraft.startsAt" type="datetime-local" />
        <span class="loyalty-dialog__meta">Blank starts now{{ editingSub ? ' (keeps the stored start)' : '' }}.</span>
      </label>
      <label>
        Ends
        <input v-model="subDraft.endsAt" type="datetime-local" />
        <span class="loyalty-dialog__meta">Blank runs until cancelled.</span>
        <span v-if="subErrors.endsAt" class="owner-detail__err">{{ subErrors.endsAt }}</span>
      </label>
      <label>
        Grace until (optional)
        <input v-model="subDraft.graceUntil" type="datetime-local" />
        <span class="loyalty-dialog__meta">Blank uses the default grace days after the end.</span>
        <span v-if="subErrors.graceUntil" class="owner-detail__err">{{ subErrors.graceUntil }}</span>
      </label>
      <label>
        Locked monthly price (PHP, optional)
        <input v-model="subDraft.lockedPrice" type="text" inputmode="decimal" />
        <span v-if="subErrors.lockedPrice" class="owner-detail__err">{{ subErrors.lockedPrice }}</span>
      </label>
      <label>
        Discount % (optional)
        <input v-model="subDraft.discountPct" type="text" inputmode="decimal" />
        <span v-if="subErrors.discountPct" class="owner-detail__err">{{ subErrors.discountPct }}</span>
      </label>
      <label>
        Billing reference (optional)
        <input v-model="subDraft.billingRef" type="text" maxlength="120" />
        <span v-if="subErrors.billingRef" class="owner-detail__err">{{ subErrors.billingRef }}</span>
      </label>
      <label>
        Notes (admins only)
        <textarea v-model="subDraft.notes" rows="3" maxlength="2000" />
        <span v-if="subErrors.notes" class="owner-detail__err">{{ subErrors.notes }}</span>
      </label>
    </AdminLoyaltyDialog>

    <!-- Extend -->
    <AdminLoyaltyDialog
      :open="dialog === 'extend'"
      :title="`Extend ${editingSub?.tierLabel ?? ''} plan`"
      :message="editingSub?.endsAt ? `Ends ${formatAdminDate(editingSub.endsAt)} now.` : ''"
      confirm-label="Extend"
      busy-label="Extending…"
      :busy="busy"
      :error="dialogError"
      @confirm="submitExtend"
      @cancel="closeDialog"
    >
      <label>
        How
        <select v-model="extendDraft.mode">
          <option value="days">Add days</option>
          <option value="date">Set a new end date</option>
        </select>
      </label>
      <label v-if="extendDraft.mode === 'days'">
        Days to add
        <input v-model="extendDraft.days" type="text" inputmode="numeric" />
        <span class="loyalty-dialog__meta">Added to the later of the current end and today.</span>
      </label>
      <label v-else>
        New end
        <input v-model="extendDraft.date" type="datetime-local" />
      </label>
      <label>
        Billing reference (optional)
        <input v-model="extendDraft.billingRef" type="text" maxlength="120" />
      </label>
      <label>
        Note (optional, dated)
        <textarea v-model="extendDraft.note" rows="2" maxlength="2000" />
      </label>
    </AdminLoyaltyDialog>

    <!-- Cancel -->
    <AdminLoyaltyDialog
      :open="dialog === 'cancel'"
      :title="`Cancel ${editingSub?.tierLabel ?? ''} plan?`"
      message="With grace, the plan ends now and the owner keeps access for the grace days while they choose which stamp cards to keep. Immediately drops every covered cafe to Starter now."
      confirm-label="Cancel plan"
      busy-label="Cancelling…"
      variant="destructive"
      :busy="busy"
      :error="dialogError"
      @confirm="submitCancel"
      @cancel="closeDialog"
    >
      <fieldset class="owner-detail__fieldset">
        <legend>When</legend>
        <label class="owner-detail__check">
          <input v-model="cancelImmediate" type="radio" :value="false" name="cancel-when" />
          End now, let grace run
        </label>
        <label class="owner-detail__check">
          <input v-model="cancelImmediate" type="radio" :value="true" name="cancel-when" />
          Immediately, no grace
        </label>
      </fieldset>
      <label>
        Reason (kept in the notes)
        <textarea v-model="cancelReason" rows="3" maxlength="500" />
      </label>
    </AdminLoyaltyDialog>

    <!-- Plan request -->
    <AdminLoyaltyDialog
      :open="dialog === 'request'"
      :title="editingRequest ? `Request for ${editingRequest.requestedTierLabel}` : 'Plan request'"
      message="Approving does not assign a plan. Assign or override the plan first, then link it here."
      confirm-label="Save request"
      :busy="busy"
      :error="dialogError"
      @confirm="submitRequest"
      @cancel="closeDialog"
    >
      <label>
        Status
        <select v-model="requestStatus">
          <option v-for="status in requestStatuses" :key="status" :value="status">
            {{ status === editingRequest?.status ? `${planRequestStatusLabel(status)} (notes only)` : planRequestStatusLabel(status) }}
          </option>
        </select>
      </label>
      <label v-if="requestStatus === 'approved'">
        Link a subscription (optional)
        <select v-model="requestSubId">
          <option value="">None</option>
          <option v-for="sub in owner.subscriptions" :key="sub.id" :value="sub.id">
            {{ sub.tierLabel }} · {{ planSourceLabel(sub.source) }} · {{ planStateLabel(sub.state) }}
          </option>
        </select>
      </label>
      <label>
        Notes (admins only)
        <textarea v-model="requestNotes" rows="3" maxlength="2000" />
      </label>
    </AdminLoyaltyDialog>
  </section>
</template>

<script lang="ts" setup>
import AdminLoyaltyDialog from '~/components/admin/AdminLoyaltyDialog.vue'
import { formatAdminDate, toLocalInput } from '~/utils/admin-nav'
import {
  ASSIGNABLE_SOURCES,
  extendTarget,
  formatAdminPrice,
  ownerName,
  planRequestNextStatuses,
  planRequestStatusLabel,
  planRequestStatusTone,
  planSourceLabel,
  planStateLabel,
  planStateTone,
  pioneerStatusLabel,
  pioneerStatusTone,
  reasonIssue,
  usageMeters,
  validateExtendDraft,
  validateSubscriptionDraft,
  type AdminOwner,
  type AdminPlanRequest,
  type AdminPlanTier,
  type AdminSubscription,
  type ExtendDraft,
  type SubscriptionDraft,
  type SubscriptionErrors,
} from '~/utils/admin-plans'
import { planLabel } from '~/utils/plans'

const props = withDefaults(defineProps<{
  owner: AdminOwner
  tiers: AdminPlanTier[]
  nearPct?: number
}>(), {
  nearPct: 80,
})

const emit = defineEmits<{
  changed: []
  close: []
}>()

const plans = useAdminPlans()
const toast = useAdminToast()
const uid = useId()

type DialogKind = 'assign' | 'extend' | 'cancel' | 'request' | null
const dialog = ref<DialogKind>(null)
const busy = ref(false)
const dialogError = ref('')
const editingSub = ref<AdminSubscription | null>(null)
const editingRequest = ref<AdminPlanRequest | null>(null)

const paidTiers = computed(() => props.tiers.filter((tier) => tier.code !== 'starter'))
const tierLabel = (code: string) => props.tiers.find((tier) => tier.code === code)?.label ?? planLabel(code)
const cafeCountCopy = computed(() => (props.owner.cafeCount === 1 ? '1 verified cafe' : `${props.owner.cafeCount} verified cafes`))
const subCafes = (sub: AdminSubscription) => {
  if (!sub.shops.length) return 'None'
  return sub.shops.map((shop) => (shop.covered ? shop.name : `${shop.name} (not covered: owner no longer verified)`)).join(', ')
}

const toInput = (iso: string | null) => (iso ? toLocalInput(new Date(iso)) : '')

const emptySubDraft = (): SubscriptionDraft => ({
  tier: paidTiers.value[0]?.code ?? 'pro',
  source: 'comp',
  shopIds: props.owner.cafes.map((cafe) => cafe.shopId),
  startsAt: '',
  endsAt: '',
  graceUntil: '',
  lockedPrice: '',
  discountPct: '',
  billingRef: '',
  notes: '',
})

const subDraft = reactive<SubscriptionDraft>(emptySubDraft())
const subErrors = ref<SubscriptionErrors>({})
const cafeChoices = computed(() => {
  const map = new Map(props.owner.cafes.map((cafe) => [cafe.shopId, cafe.name]))
  for (const shop of editingSub.value?.shops ?? []) if (!map.has(shop.shopId)) map.set(shop.shopId, shop.name)
  return [...map].map(([id, name]) => ({ id, name }))
})

const extendDraft = reactive<ExtendDraft & { billingRef: string }>({ mode: 'days', days: '30', date: '', note: '', billingRef: '' })
const cancelImmediate = ref(false)
const cancelReason = ref('')
const requestStatus = ref('contacted')
const requestNotes = ref('')
const requestSubId = ref('')
const requestStatuses = computed(() => planRequestNextStatuses(editingRequest.value?.status ?? ''))

const closeDialog = () => {
  if (busy.value) return
  dialog.value = null
  dialogError.value = ''
  editingSub.value = null
  editingRequest.value = null
}

const openAssign = (sub: AdminSubscription | null) => {
  editingSub.value = sub
  Object.assign(subDraft, sub
    ? {
        tier: sub.tier,
        source: (ASSIGNABLE_SOURCES as readonly string[]).includes(sub.source) ? sub.source : 'comp',
        shopIds: sub.shops.map((shop) => shop.shopId),
        startsAt: toInput(sub.startsAt),
        endsAt: toInput(sub.endsAt),
        graceUntil: toInput(sub.graceUntil),
        lockedPrice: sub.lockedMonthlyPrice == null ? '' : String(sub.lockedMonthlyPrice),
        discountPct: sub.discountPct == null ? '' : String(sub.discountPct),
        billingRef: sub.billingRef ?? '',
        notes: sub.adminNotes ?? '',
      }
    : emptySubDraft())
  subErrors.value = {}
  dialogError.value = ''
  dialog.value = 'assign'
}

const openExtend = (sub: AdminSubscription) => {
  editingSub.value = sub
  Object.assign(extendDraft, { mode: 'days', days: '30', date: '', note: '', billingRef: '' })
  dialogError.value = ''
  dialog.value = 'extend'
}

const openCancel = (sub: AdminSubscription) => {
  editingSub.value = sub
  cancelImmediate.value = false
  cancelReason.value = ''
  dialogError.value = ''
  dialog.value = 'cancel'
}

const openRequest = (req: AdminPlanRequest) => {
  editingRequest.value = req
  requestStatus.value = req.status === 'open' ? 'contacted' : req.status
  requestNotes.value = req.adminNotes ?? ''
  requestSubId.value = req.subscriptionId ?? ''
  dialogError.value = ''
  dialog.value = 'request'
}

const run = async (work: () => Promise<void>, title: string, fallback: string) => {
  busy.value = true
  dialogError.value = ''
  try {
    await work()
    busy.value = false
    closeDialog()
    emit('changed')
  } catch (err) {
    dialogError.value = err instanceof Error && err.message ? err.message : fallback
    toast.error(title, dialogError.value)
  } finally {
    busy.value = false
  }
}

const submitAssign = () => {
  subErrors.value = validateSubscriptionDraft(subDraft)
  if (Object.keys(subErrors.value).length) {
    dialogError.value = 'Check the highlighted fields.'
    return
  }
  const sub = editingSub.value
  void run(async () => {
    const saved = await plans.assignSubscription(props.owner.ownerId, subDraft, sub?.id ?? null)
    toast.success(sub ? 'Plan overridden' : 'Plan assigned', `${ownerName(props.owner)} is on ${saved.tierLabel} (${planSourceLabel(saved.source)}).`)
  }, 'Could not save this plan', 'Could not save this subscription.')
}

const submitExtend = () => {
  const sub = editingSub.value
  if (!sub) return
  const issue = validateExtendDraft(extendDraft, { currentEnd: sub.endsAt, mustBeLater: true })
  if (issue) {
    dialogError.value = issue
    return
  }
  const target = extendTarget(extendDraft)
  void run(async () => {
    const saved = await plans.extendSubscription(sub.id, {
      endsAt: target.date,
      addDays: target.days,
      billingRef: extendDraft.billingRef,
      note: extendDraft.note,
    })
    toast.success('Plan extended', saved?.endsAt ? `Now ends ${formatAdminDate(saved.endsAt)}.` : '')
  }, 'Could not extend this plan', 'Could not extend this subscription.')
}

const submitCancel = () => {
  const sub = editingSub.value
  if (!sub) return
  const issue = reasonIssue(cancelReason.value, 500)
  if (issue) {
    dialogError.value = issue
    return
  }
  const immediate = cancelImmediate.value
  void run(async () => {
    await plans.cancelSubscription(sub.id, cancelReason.value, immediate)
    toast.success('Plan cancelled', immediate ? 'Covered cafes are on Starter now.' : 'Grace has started for the covered cafes.')
  }, 'Could not cancel this plan', 'Could not cancel this subscription.')
}

const submitRequest = () => {
  const req = editingRequest.value
  if (!req) return
  if (requestNotes.value.trim().length > 2000) {
    dialogError.value = 'Notes can be at most 2000 characters.'
    return
  }
  const status = requestStatus.value
  void run(async () => {
    await plans.handleRequest(req.id, status, requestNotes.value, status === 'approved' && requestSubId.value ? requestSubId.value : null)
    toast.success('Request updated', `Marked ${planRequestStatusLabel(status).toLowerCase()}.`)
  }, 'Could not update this request', 'Could not update this request.')
}
</script>

<style scoped>
.owner-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.owner-detail__mast {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
}

.owner-detail__head {
  margin: 12px 0 0;
  padding-top: 16px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
  font-size: 0.875rem;
  font-weight: 700;
}

.owner-detail__cafes,
.owner-detail__subs {
  display: grid;
  gap: 12px;
}

.owner-cafe,
.owner-sub {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
  border-radius: 8px;
}

.owner-cafe .admin-meta,
.owner-sub .admin-meta,
.owner-sub p {
  margin: 0;
}

.owner-cafe__mast {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.owner-cafe__name {
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
}

.owner-sub__source {
  margin: 0;
}

.owner-sub__notes {
  font-size: 0.7875rem;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.owner-meters {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.owner-meters li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
  font-size: 0.7875rem;
}

.owner-meters__value {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.owner-meters__bar {
  grid-column: 1 / -1;
  display: block;
  height: 6px;
  overflow: hidden;
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-ink) 10%, #faf8f5);
}

.owner-meters__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--kd-primary);
}

.owner-meters .is-near .owner-meters__bar span,
.owner-meters .is-at .owner-meters__bar span {
  background: var(--kd-accent);
}

.owner-meters .is-over .owner-meters__bar span {
  background: var(--kd-destructive);
}

.owner-meters .is-over .owner-meters__value {
  color: var(--kd-destructive);
}

.owner-sub__facts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
}

.owner-sub__facts div {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  column-gap: 8px;
}

.owner-sub__facts dt,
.owner-sub__facts dd {
  margin: 0;
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-sub__facts dd {
  font-weight: 700;
  overflow-wrap: anywhere;
}

.owner-detail__fieldset {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.owner-detail__fieldset legend {
  padding: 0 0 6px;
  font-size: 13px;
  font-weight: 700;
}

.owner-detail .owner-detail__check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 400;
}

.owner-detail .owner-detail__check input {
  width: 20px;
  min-height: 20px;
  padding: 0;
  accent-color: var(--kd-primary);
}

.owner-detail__err {
  color: var(--kd-destructive);
  font-size: 0.75rem;
  font-weight: 700;
}

@media (min-width: 768px) {
  .owner-detail__cafes,
  .owner-detail__subs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
