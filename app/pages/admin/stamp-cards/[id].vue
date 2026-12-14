<template>
  <IonPage>
    <AdminShell
      :title="card?.name || 'Stamp card'"
      :lede="lede"
      :status="pageStatus"
      :error="pageError"
    >
      <template v-if="card" #actions>
        <button
          v-if="canEnd"
          type="button"
          class="admin-btn admin-btn--ghost"
          :disabled="Boolean(busy)"
          :aria-busy="busy === 'end' || undefined"
          @click="onEnd"
        >
          <AdminBusyLabel :busy="busy === 'end'">{{ busy === 'end' ? 'Ending…' : 'End card' }}</AdminBusyLabel>
        </button>
        <button
          type="button"
          class="admin-btn admin-btn--danger"
          :disabled="Boolean(busy)"
          :aria-busy="busy === 'delete' || undefined"
          @click="onDelete"
        >
          <AdminBusyLabel :busy="busy === 'delete'">{{ busy === 'delete' ? 'Deleting…' : 'Delete' }}</AdminBusyLabel>
        </button>
      </template>

      <template v-if="card">
        <div class="stamp-detail__summary">
        <span class="admin-status" :class="`admin-status--${cardStatus}`">{{ adminLoyaltyStatusLabel(cardStatus) }}</span>
        <p class="admin-facts stamp-detail__facts" aria-live="polite">
          <template v-if="activityStatus === 'ready'">
            {{ customerCount }} <span>{{ customerCount === 1 ? 'customer' : 'customers' }}</span>
            {{ enrollments.length }} <span>{{ enrollments.length === 1 ? 'card in wallets' : 'cards in wallets' }}</span>
            {{ openVoucherCount }} <span>open {{ openVoucherCount === 1 ? 'voucher' : 'vouchers' }}</span>
            {{ redeemedCount }} <span>redeemed</span>
          </template>
          <span v-else-if="activityStatus === 'loading'">Counting customers…</span>
        </p>
        </div>

        <div class="admin-toolbar" role="tablist" aria-label="Stamp card sections">
          <button
            v-for="tab in ADMIN_LOYALTY_TABS"
            :id="`stamp-tab-${tab.id}`"
            :key="tab.id"
            type="button"
            role="tab"
            class="admin-chip"
            :class="{ 'is-active': activeTab === tab.id }"
            :aria-selected="activeTab === tab.id"
            :aria-controls="`stamp-panel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            @click="activeTab = tab.id"
            @keydown="onTabKey"
          >
            {{ tab.label }}
            <span v-if="tabCount(tab.id) !== null" class="stamp-detail__count">{{ tabCount(tab.id) }}</span>
          </button>
        </div>

        <!-- Details -->
        <div
          v-show="activeTab === 'details'"
          id="stamp-panel-details"
          role="tabpanel"
          aria-labelledby="stamp-tab-details"
        >
          <p v-if="activityStatus === 'loading'" class="admin-meta" role="status">Checking whether customers joined…</p>
          <AdminLoyaltyCardForm
            v-else
            :key="formKey"
            :card="card"
            :locked="locked"
            :customers="customerCount"
            :cafe-options="cafeOptions"
            :picker-status="pickerStatus"
            :saving="saving"
            :form-error="formError"
            submit-label="Save changes"
            @submit="onSave"
            @invalid="(message) => toast.warning('Check the card', message)"
          />
        </div>

        <!-- Customers -->
        <div
          v-show="activeTab === 'customers'"
          id="stamp-panel-customers"
          class="stamp-detail__panel"
          role="tabpanel"
          aria-labelledby="stamp-tab-customers"
        >
          <p v-if="activityError" class="admin-error" role="alert">{{ activityError }}</p>
          <p v-else-if="activityStatus === 'loading'" class="admin-meta" role="status">Loading customers…</p>
          <p v-else-if="enrollments.length === 0" class="admin-empty">No customer has added this card yet.</p>
          <template v-else>
            <label class="admin-field stamp-detail__search">
              Search customers
              <input v-model="customerQuery" type="search" placeholder="Name or code" autocomplete="off" />
            </label>
            <p v-if="visibleEnrollments.length === 0" class="admin-empty">No customers match that search.</p>
            <template v-else>
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Code</th>
                      <th>Cycle</th>
                      <th>Stamps</th>
                      <th>Status</th>
                      <th>Last stamp</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in visibleEnrollments" :key="row.id">
                      <td>{{ row.customer_name }}</td>
                      <td><span class="stamp-detail__code">{{ row.short_code }}</span></td>
                      <td>{{ row.cycle }}</td>
                      <td class="stamp-detail__num">{{ row.stamps }} / {{ card.total_stamps }}</td>
                      <td>
                        <span class="admin-status" :class="`admin-status--${adminEnrollmentStatusTone(row.status)}`">{{ row.status }}</span>
                      </td>
                      <td><span class="admin-range">{{ formatAdminDate(row.last_stamped_at) }}</span></td>
                      <td>
                        <button
                          v-if="row.status === 'active'"
                          type="button"
                          class="admin-btn admin-btn--ghost"
                          @click="openAdjust(row)"
                        >
                          Adjust stamps
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="admin-cards">
                <article v-for="row in visibleEnrollments" :key="row.id" class="admin-card">
                  <h2>{{ row.customer_name }}</h2>
                  <p><span class="stamp-detail__code">{{ row.short_code }}</span> · cycle {{ row.cycle }}</p>
                  <p class="stamp-detail__num">{{ row.stamps }} / {{ card.total_stamps }} stamps</p>
                  <p>
                    <span class="admin-status" :class="`admin-status--${adminEnrollmentStatusTone(row.status)}`">{{ row.status }}</span>
                  </p>
                  <p class="admin-range">Last stamp {{ formatAdminDate(row.last_stamped_at) }}</p>
                  <div v-if="row.status === 'active'" class="admin-row-actions stamp-detail__card-actions">
                    <button type="button" class="admin-btn admin-btn--ghost" @click="openAdjust(row)">Adjust stamps</button>
                  </div>
                </article>
              </div>
            </template>
          </template>
        </div>

        <!-- Vouchers -->
        <div
          v-show="activeTab === 'vouchers'"
          id="stamp-panel-vouchers"
          class="stamp-detail__panel"
          role="tabpanel"
          aria-labelledby="stamp-tab-vouchers"
        >
          <p v-if="activityError" class="admin-error" role="alert">{{ activityError }}</p>
          <p v-else-if="activityStatus === 'loading'" class="admin-meta" role="status">Loading vouchers…</p>
          <p v-else-if="vouchers.length === 0" class="admin-empty">No rewards unlocked yet.</p>
          <template v-else>
            <div class="admin-toolbar" role="group" aria-label="Filter vouchers">
              <button
                v-for="filter in voucherFilters"
                :key="filter.id"
                type="button"
                class="admin-chip"
                :class="{ 'is-active': voucherFilter === filter.id }"
                :aria-pressed="voucherFilter === filter.id"
                @click="voucherFilter = filter.id"
              >
                {{ filter.label }}
                <span class="stamp-detail__count">{{ voucherCount(filter.id) }}</span>
              </button>
            </div>
            <p v-if="visibleVouchers.length === 0" class="admin-empty">No vouchers in this filter.</p>
            <template v-else>
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Reward</th>
                      <th>Customer</th>
                      <th>Code</th>
                      <th>Status</th>
                      <th>Expires</th>
                      <th>Settled</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in visibleVouchers" :key="row.id">
                      <td class="stamp-detail__reward">
                        {{ row.title_snapshot }}
                        <span class="stamp-detail__sub">Stamp {{ row.at_stamp }} · cycle {{ row.cycle }}</span>
                      </td>
                      <td>{{ row.customer_name }}</td>
                      <td><span class="stamp-detail__code">{{ row.short_code }}</span></td>
                      <td>
                        <span class="admin-status" :class="`admin-status--${adminVoucherStatusTone(voucherState(row))}`">
                          {{ adminVoucherStatusLabel(voucherState(row)) }}
                        </span>
                      </td>
                      <td><span class="admin-range">{{ formatAdminDate(row.expires_at) }}</span></td>
                      <td>{{ settledCopy(row) }}</td>
                      <td>
                        <div class="admin-row-actions stamp-detail__actions">
                          <button
                            v-if="row.status === 'issued'"
                            type="button"
                            class="admin-btn admin-btn--danger"
                            :disabled="busy === `void:${row.id}`"
                            :aria-busy="busy === `void:${row.id}` || undefined"
                            @click="onVoid(row)"
                          >
                            <AdminBusyLabel :busy="busy === `void:${row.id}`">Void</AdminBusyLabel>
                          </button>
                          <button
                            v-if="row.status !== 'redeemed'"
                            type="button"
                            class="admin-btn admin-btn--ghost"
                            @click="openRedeem(row)"
                          >
                            Mark redeemed
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="admin-cards">
                <article v-for="row in visibleVouchers" :key="row.id" class="admin-card">
                  <h2>{{ row.title_snapshot }}</h2>
                  <p>{{ row.customer_name }} · <span class="stamp-detail__code">{{ row.short_code }}</span></p>
                  <p>Stamp {{ row.at_stamp }} · cycle {{ row.cycle }}</p>
                  <p>
                    <span class="admin-status" :class="`admin-status--${adminVoucherStatusTone(voucherState(row))}`">
                      {{ adminVoucherStatusLabel(voucherState(row)) }}
                    </span>
                  </p>
                  <p class="admin-range">Expires {{ formatAdminDate(row.expires_at) }}</p>
                  <p v-if="row.status !== 'issued'">{{ settledCopy(row) }}</p>
                  <div v-if="row.status !== 'redeemed'" class="admin-row-actions stamp-detail__card-actions">
                    <button
                      v-if="row.status === 'issued'"
                      type="button"
                      class="admin-btn admin-btn--danger"
                      :disabled="busy === `void:${row.id}`"
                      :aria-busy="busy === `void:${row.id}` || undefined"
                      @click="onVoid(row)"
                    >
                      <AdminBusyLabel :busy="busy === `void:${row.id}`">Void</AdminBusyLabel>
                    </button>
                    <button type="button" class="admin-btn admin-btn--ghost" @click="openRedeem(row)">Mark redeemed</button>
                  </div>
                </article>
              </div>
            </template>
          </template>
        </div>

        <!-- Ledger -->
        <div
          v-show="activeTab === 'ledger'"
          id="stamp-panel-ledger"
          class="stamp-detail__panel"
          role="tabpanel"
          aria-labelledby="stamp-tab-ledger"
        >
          <p v-if="activityError" class="admin-error" role="alert">{{ activityError }}</p>
          <p v-else-if="activityStatus === 'loading'" class="admin-meta" role="status">Loading the ledger…</p>
          <p v-else-if="events.length === 0" class="admin-empty">No stamps given yet.</p>
          <template v-else>
            <p class="admin-meta">Read-only. Every stamp, undo, and admin fix, newest first.</p>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Customer</th>
                    <th>Change</th>
                    <th>After</th>
                    <th>Kind</th>
                    <th>Cafe</th>
                    <th>By</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in events" :key="row.id">
                    <td><span class="admin-range">{{ formatAdminDate(row.created_at) }}</span></td>
                    <td>{{ row.customer_name }}</td>
                    <td class="stamp-detail__num" :class="{ 'is-negative': row.delta < 0 }">{{ adminSignedDelta(row.delta) }}</td>
                    <td class="stamp-detail__num">{{ row.stamps_after }}</td>
                    <td>{{ adminLedgerKindLabel(row.kind) }}</td>
                    <td>{{ row.shop_id ? shopName(row.shop_id) : '—' }}</td>
                    <td>{{ row.staff_name || (row.kind === 'admin_adjust' ? 'Admin' : '—') }}</td>
                    <td class="stamp-detail__note">{{ row.note || '' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="admin-cards">
              <article v-for="row in events" :key="row.id" class="admin-card">
                <h2>
                  <span class="stamp-detail__num" :class="{ 'is-negative': row.delta < 0 }">{{ adminSignedDelta(row.delta) }}</span>
                  {{ adminLedgerKindLabel(row.kind) }} · {{ row.customer_name }}
                </h2>
                <p class="admin-range">{{ formatAdminDate(row.created_at) }}</p>
                <p>{{ row.stamps_after }} after · {{ row.shop_id ? shopName(row.shop_id) : 'No cafe' }}</p>
                <p v-if="row.staff_name">By {{ row.staff_name }}</p>
                <p v-if="row.note">{{ row.note }}</p>
              </article>
            </div>
          </template>
        </div>
      </template>

      <AdminLoyaltyDialog
        :open="Boolean(adjusting)"
        :title="adjusting ? `Adjust stamps for ${adjusting.customer_name}` : 'Adjust stamps'"
        :message="adjusting ? `Now ${adjusting.stamps} of ${card?.total_stamps ?? 0}. Adding stamps issues any rewards crossed; removing them leaves issued vouchers alone.` : ''"
        confirm-label="Save adjustment"
        :busy="busy === 'adjust'"
        :error="adjustError"
        @confirm="onAdjust"
        @cancel="closeAdjust"
      >
        <label>
          Change (use a minus sign to remove)
          <input v-model.number="adjustDelta" type="number" inputmode="numeric" step="1" :min="-ADMIN_ADJUST_MAX" :max="ADMIN_ADJUST_MAX" />
        </label>
        <p v-if="adjusting" class="loyalty-dialog__meta">
          Result: {{ Math.max(0, adjusting.stamps + (Number(adjustDelta) || 0)) }} of {{ card?.total_stamps ?? 0 }}
        </p>
        <label>
          Reason (required, shown in the ledger)
          <textarea v-model="adjustNote" rows="3" :maxlength="ADMIN_REASON_MAX" placeholder="Missed stamp at the counter on Dec 12" />
        </label>
      </AdminLoyaltyDialog>

      <AdminLoyaltyDialog
        :open="Boolean(redeeming)"
        :title="redeeming ? `Mark ${redeeming.title_snapshot} redeemed?` : 'Mark redeemed'"
        message="For a reward the counter could not record. This works even if the voucher expired or was voided."
        confirm-label="Mark redeemed"
        :busy="busy === 'redeem'"
        :error="redeemError"
        @confirm="onRedeem"
        @cancel="closeRedeem"
      >
        <label>
          Cafe (optional)
          <select v-model="redeemShopId">
            <option value="">Not recorded</option>
            <option v-for="id in card?.shop_ids ?? []" :key="id" :value="id">{{ shopName(id) }}</option>
          </select>
        </label>
      </AdminLoyaltyDialog>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { useIonRouter } from '@ionic/vue'
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminLoyaltyCardForm from '~/components/admin/AdminLoyaltyCardForm.vue'
import AdminLoyaltyDialog from '~/components/admin/AdminLoyaltyDialog.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import type {
  AdminLoyaltyCard,
  AdminLoyaltyEnrollment,
  AdminLoyaltyStampEvent,
  AdminLoyaltyVoucher,
} from '~/types/admin'
import type { LoyaltyWalletVoucherStatus } from '~/types/loyalty'
import { adminActionErrorMessage } from '~/utils/admin-feedback'
import {
  ADMIN_ADJUST_MAX,
  ADMIN_LOYALTY_TABS,
  ADMIN_REASON_MAX,
  adminAdjustError,
  adminDeleteCardMessage,
  adminEndCardMessage,
  adminEnrollmentStatusTone,
  adminLedgerKindLabel,
  adminLoyaltyCafeOptions,
  adminLoyaltyStatus,
  adminLoyaltyStatusLabel,
  adminReasonError,
  adminSignedDelta,
  adminVoucherStatus,
  adminVoucherStatusLabel,
  adminVoucherStatusTone,
  stampCardIdFromRoute,
  type AdminLoyaltyFormSubmit,
  type AdminLoyaltyTab,
} from '~/utils/admin-loyalty'
import { formatAdminDate } from '~/utils/admin-nav'
import { loyaltyCardWhen } from '~/utils/loyalty-cards'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const route = useRoute()
const ionRouter = useIonRouter()
const admin = useAdminData()
const loyalty = useAdminLoyalty()
const toast = useAdminToast()
const { ask: askAdmin } = useAdminConfirm()

const card = ref<AdminLoyaltyCard | null>(null)
const cardState = ref<'loading' | 'ready' | 'error'>('loading')
const cardError = ref('')
const enrollments = ref<AdminLoyaltyEnrollment[]>([])
const vouchers = ref<AdminLoyaltyVoucher[]>([])
const events = ref<AdminLoyaltyStampEvent[]>([])
const activityStatus = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const activityError = ref('')
const activeTab = ref<AdminLoyaltyTab>('details')
const formKey = ref(0)
const saving = ref(false)
const formError = ref('')
const busy = ref('')
const now = ref(new Date())

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (cardState.value === 'error') return 'error' as const
  if (cardState.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => cardError.value)
const lede = computed(() => (card.value ? `${loyaltyCardWhen(card.value)}. ${card.value.event_label || ''}`.trim() : ''))

const shopNames = computed(() => new Map(admin.shops.value.map((shop) => [shop.id, shop.name])))
const shopName = (id: string) => shopNames.value.get(id) ?? 'Unknown cafe'
const cafeOptions = computed(() => adminLoyaltyCafeOptions(admin.shops.value, card.value?.shop_ids ?? []))
const pickerStatus = computed(() => {
  if (admin.status.value === 'ready') return 'ready' as const
  if (admin.status.value === 'error' || admin.status.value === 'forbidden') return 'error' as const
  return 'loading' as const
})

const cardStatus = computed(() => (card.value ? adminLoyaltyStatus(card.value, now.value) : 'ended'))
const canEnd = computed(() => cardStatus.value !== 'ended')
const locked = computed(() => enrollments.value.length > 0)
const customerCount = computed(() => new Set(enrollments.value.map((row) => row.customer_id)).size)
const voucherState = (row: AdminLoyaltyVoucher) => adminVoucherStatus(row, now.value)
const openVoucherCount = computed(() => vouchers.value.filter((row) => voucherState(row) === 'issued').length)
const redeemedCount = computed(() => vouchers.value.filter((row) => row.status === 'redeemed').length)

const tabCount = (id: AdminLoyaltyTab): number | null => {
  if (activityStatus.value !== 'ready') return null
  if (id === 'customers') return enrollments.value.length
  if (id === 'vouchers') return vouchers.value.length
  if (id === 'ledger') return events.value.length
  return null
}

const onTabKey = (event: KeyboardEvent) => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return
  event.preventDefault()
  const ids = ADMIN_LOYALTY_TABS.map((tab) => tab.id)
  const index = ids.indexOf(activeTab.value)
  const next = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? ids.length - 1
      : (index + (event.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length
  activeTab.value = ids[next]!
  void nextTick(() => document.getElementById(`stamp-tab-${ids[next]}`)?.focus())
}

// --- Customers ---
const customerQuery = ref('')
const visibleEnrollments = computed(() => {
  const term = customerQuery.value.trim().toLowerCase()
  if (!term) return enrollments.value
  return enrollments.value.filter((row) => (
    row.customer_name.toLowerCase().includes(term) || row.short_code.toLowerCase().includes(term)
  ))
})

// --- Vouchers ---
const voucherFilters = [
  { id: 'all', label: 'All' },
  { id: 'issued', label: 'Open' },
  { id: 'redeemed', label: 'Redeemed' },
  { id: 'expired', label: 'Expired' },
  { id: 'void', label: 'Void' },
] as const
type VoucherFilter = (typeof voucherFilters)[number]['id']
const voucherFilter = ref<VoucherFilter>('all')
const voucherCount = (id: VoucherFilter) => (
  id === 'all' ? vouchers.value.length : vouchers.value.filter((row) => voucherState(row) === id).length
)
const visibleVouchers = computed(() => (
  voucherFilter.value === 'all'
    ? vouchers.value
    : vouchers.value.filter((row) => voucherState(row) === (voucherFilter.value as LoyaltyWalletVoucherStatus))
))
const settledCopy = (row: AdminLoyaltyVoucher) => {
  if (row.status === 'redeemed') {
    const where = row.redeemed_shop_id ? ` at ${shopName(row.redeemed_shop_id)}` : ''
    return `Redeemed ${formatAdminDate(row.redeemed_at)}${where}`
  }
  if (row.status === 'void') return `Voided ${formatAdminDate(row.voided_at)}${row.void_reason ? `: ${row.void_reason}` : ''}`
  return '—'
}

// --- Loading ---
function resolveCardId(): string {
  const param = route.params.id
  const href = import.meta.client ? `${window.location.pathname}${window.location.hash}${window.location.search}` : ''
  return (
    stampCardIdFromRoute(route.fullPath, param)
    || stampCardIdFromRoute(route.path, param)
    || stampCardIdFromRoute(String(ionRouter.routeInfo?.pathname || ''), param)
    || stampCardIdFromRoute(href, param)
  )
}

const loadActivity = async () => {
  if (!card.value) return
  activityStatus.value = 'loading'
  activityError.value = ''
  try {
    const result = await loyalty.loadActivity(card.value.id)
    enrollments.value = result.enrollments
    vouchers.value = result.vouchers
    events.value = result.events
    now.value = new Date()
    activityStatus.value = 'ready'
  } catch (err) {
    activityError.value = adminActionErrorMessage(err, 'Could not load customers for this card.')
    activityStatus.value = 'error'
  }
}

const loadCard = async () => {
  cardState.value = 'loading'
  cardError.value = ''
  let id = resolveCardId()
  if (!id && import.meta.client) {
    await nextTick()
    id = resolveCardId()
  }
  if (!id) {
    cardState.value = 'error'
    cardError.value = 'This stamp card was not found.'
    return
  }
  try {
    void admin.load({ silent: true })
    card.value = await loyalty.fetchCard(id)
    if (!card.value) {
      cardState.value = 'error'
      cardError.value = 'This stamp card was not found.'
      return
    }
    now.value = new Date()
    cardState.value = 'ready'
    await loadActivity()
  } catch (err) {
    cardState.value = 'error'
    cardError.value = adminActionErrorMessage(err, 'Could not load this stamp card.')
  }
}

// --- Card actions ---
const onSave = async (payload: AdminLoyaltyFormSubmit) => {
  if (!card.value) return
  saving.value = true
  formError.value = ''
  try {
    card.value = await loyalty.saveCard({
      draft: { ...payload.draft, id: card.value.id },
      shopIds: payload.shopIds,
      enabled: payload.enabled,
      force: payload.force,
      backgroundFile: payload.backgroundFile,
    })
    now.value = new Date()
    formKey.value += 1
    toast.success('Stamp card saved', payload.force ? `${card.value.name} was saved with locked rules changed.` : `${card.value.name} was updated.`)
  } catch (err) {
    formError.value = adminActionErrorMessage(err, 'Could not save this stamp card.')
    toast.error('Could not save this stamp card', formError.value)
  } finally {
    saving.value = false
  }
}

const onEnd = async () => {
  if (!card.value) return
  const current = card.value
  const choice = await askAdmin({
    title: `End ${current.name}?`,
    message: adminEndCardMessage(customerCount.value),
    confirmLabel: 'End card',
    variant: 'warning',
  })
  if (!choice.confirmed) return
  busy.value = 'end'
  try {
    await loyalty.endCard(current)
    card.value = (await loyalty.fetchCard(current.id)) ?? current
    now.value = new Date()
    formKey.value += 1
    toast.success('Stamp card ended', `${current.name} no longer takes stamps.`)
  } catch (err) {
    toast.error('Could not end this stamp card', adminActionErrorMessage(err, 'Could not end this stamp card.'))
  } finally {
    busy.value = ''
  }
}

const onDelete = async () => {
  if (!card.value) return
  const current = card.value
  busy.value = 'delete'
  try {
    const impact = await loyalty.countImpact(current.id)
    const choice = await askAdmin({
      title: `Delete ${current.name}?`,
      message: adminDeleteCardMessage(impact),
      confirmLabel: 'Delete for good',
      variant: 'destructive',
    })
    if (!choice.confirmed) return
    await loyalty.deleteCard(current.id)
    toast.success('Stamp card deleted', `${current.name} is gone.`)
    await navigateTo('/admin/stamp-cards')
  } catch (err) {
    toast.error('Could not delete this stamp card', adminActionErrorMessage(err, 'Could not delete this stamp card.'))
  } finally {
    busy.value = ''
  }
}

// --- Adjust stamps ---
const adjusting = ref<AdminLoyaltyEnrollment | null>(null)
const adjustDelta = ref<number>(1)
const adjustNote = ref('')
const adjustError = ref('')

const openAdjust = (row: AdminLoyaltyEnrollment) => {
  adjusting.value = row
  adjustDelta.value = 1
  adjustNote.value = ''
  adjustError.value = ''
}
const closeAdjust = () => {
  if (busy.value === 'adjust') return
  adjusting.value = null
}

const onAdjust = async () => {
  const row = adjusting.value
  if (!row || !card.value) return
  const delta = Number(adjustDelta.value)
  const issue = adminAdjustError({ delta, note: adjustNote.value, stamps: row.stamps, totalStamps: card.value.total_stamps })
  if (issue) {
    adjustError.value = issue
    return
  }
  busy.value = 'adjust'
  adjustError.value = ''
  try {
    const result = await loyalty.adjustStamps(row.id, delta, adjustNote.value.trim())
    busy.value = ''
    adjusting.value = null
    const unlocked = result?.unlocked?.length ?? 0
    toast.success(
      'Stamps adjusted',
      `${row.customer_name} now has ${result?.stamps ?? row.stamps + delta} of ${card.value.total_stamps}.${unlocked ? ` ${unlocked} reward${unlocked === 1 ? '' : 's'} unlocked.` : ''}`,
    )
    await loadActivity()
  } catch (err) {
    adjustError.value = adminActionErrorMessage(err, 'Could not adjust these stamps.')
  } finally {
    if (busy.value === 'adjust') busy.value = ''
  }
}

// --- Vouchers ---
const onVoid = async (row: AdminLoyaltyVoucher) => {
  const choice = await askAdmin({
    title: `Void ${row.title_snapshot}?`,
    message: `${row.customer_name} can no longer redeem it. You can still mark it redeemed later if it was actually used.`,
    confirmLabel: 'Void voucher',
    variant: 'destructive',
    promptLabel: 'Reason (required)',
    promptMax: ADMIN_REASON_MAX,
    validatePrompt: adminReasonError,
  })
  if (!choice.confirmed) return
  busy.value = `void:${row.id}`
  try {
    await loyalty.voidVoucher(row.id, choice.prompt)
    toast.success('Voucher voided', `${row.title_snapshot} for ${row.customer_name} is void.`)
    await loadActivity()
  } catch (err) {
    toast.error('Could not void this voucher', adminActionErrorMessage(err, 'Could not void this voucher.'))
  } finally {
    busy.value = ''
  }
}

const redeeming = ref<AdminLoyaltyVoucher | null>(null)
const redeemShopId = ref('')
const redeemError = ref('')

const openRedeem = (row: AdminLoyaltyVoucher) => {
  redeeming.value = row
  redeemShopId.value = ''
  redeemError.value = ''
}
const closeRedeem = () => {
  if (busy.value === 'redeem') return
  redeeming.value = null
}

const onRedeem = async () => {
  const row = redeeming.value
  if (!row) return
  busy.value = 'redeem'
  redeemError.value = ''
  try {
    await loyalty.markVoucherRedeemed(row.id, redeemShopId.value || null)
    busy.value = ''
    redeeming.value = null
    toast.success('Voucher redeemed', `${row.title_snapshot} for ${row.customer_name} is marked used.`)
    await loadActivity()
  } catch (err) {
    redeemError.value = adminActionErrorMessage(err, 'Could not mark this voucher redeemed.')
  } finally {
    if (busy.value === 'redeem') busy.value = ''
  }
}

onMounted(() => {
  void loadCard()
})

watch(
  () => [route.fullPath, route.path, route.params.id],
  () => {
    const id = resolveCardId()
    if (id && id !== card.value?.id) void loadCard()
  },
)
</script>

<style scoped>
.stamp-detail__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.stamp-detail__facts {
  margin: 0;
}

.stamp-detail__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stamp-detail__count {
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
}

.stamp-detail__search {
  max-width: 360px;
}

.stamp-detail__code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8125rem;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.stamp-detail__num {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.stamp-detail__num.is-negative {
  color: var(--kd-destructive);
}

.stamp-detail__actions {
  flex-wrap: nowrap;
}

.stamp-detail__reward {
  min-width: 160px;
}

.stamp-detail__sub {
  display: block;
  font-weight: 400;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
}

.stamp-detail__note {
  max-width: 280px;
  overflow-wrap: anywhere;
}

.stamp-detail__card-actions {
  margin-top: 12px;
}
</style>
