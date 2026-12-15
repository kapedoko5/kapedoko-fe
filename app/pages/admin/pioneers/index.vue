<template>
  <IonPage>
    <AdminShell
      title="Pioneers"
      lede="Pioneer Partner slots across the whole listing. Active and graduated Pioneers hold a slot; forfeited and revoked free it."
      :status="pageStatus"
      :error="pageError"
    >
      <template #actions>
        <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/plans">Pioneer settings</NuxtLink>
      </template>

      <p v-if="overview" class="admin-facts" aria-live="polite">
        {{ pioneerSlotsText(overview.slotsUsed, overview.slotsTotal) }} <span>slots</span>
        {{ pioneerSlotsLeftText(overview.slotsRemaining) }}
        <span>{{ overview.settings.enabled ? 'Program open' : 'Program switched off' }}</span>
        {{ overview.settings.freeDays }} <span>free days by default</span>
      </p>

      <form class="admin-panel admin-form" novalidate @submit.prevent="onEnroll">
        <h2 class="admin-span">Enroll a cafe</h2>
        <label class="admin-field">
          Cafe
          <AdminSearchPicker
            v-model="enrollShopId"
            :options="cafeOptions"
            :status="pickerStatus"
            title="Choose an approved cafe"
            placeholder="Choose an approved cafe"
            search-placeholder="Search cafe name or address"
            empty-copy="No approved cafes yet."
            no-match-copy="No cafes match that search."
            item-label="cafe"
          />
        </label>
        <label class="admin-field">
          Free days
          <input v-model="enrollDays" type="text" inputmode="numeric" :placeholder="String(overview?.settings.freeDays ?? 365)" />
        </label>
        <label class="admin-field">
          Discount after the free period (%, optional)
          <input v-model="enrollDiscount" type="text" inputmode="decimal" :placeholder="overview?.settings.discountPct == null ? 'None' : String(overview.settings.discountPct)" />
        </label>
        <label class="admin-field">
          Notes (admins only)
          <input v-model="enrollNotes" type="text" maxlength="2000" />
        </label>
        <div v-if="enrollShopId" class="admin-span">
          <p class="admin-meta">Owner: {{ enrollOwnerCopy }}</p>
          <ul v-if="enrollIssues.length" class="pioneer-issues" role="list">
            <li v-for="code in enrollIssues" :key="code">{{ pioneerReasonLabel(code) }}</li>
          </ul>
          <p v-else class="admin-meta">Eligible. The server checks again when you enroll.</p>
        </div>
        <div class="admin-span admin-row-actions">
          <button class="admin-btn" type="submit" :disabled="busy || !enrollShopId || enrollIssues.length > 0" :aria-busy="busy === 'enroll' || undefined">
            <AdminBusyLabel :busy="busy === 'enroll'">{{ busy === 'enroll' ? 'Enrolling…' : 'Enroll as Pioneer Partner' }}</AdminBusyLabel>
          </button>
          <p v-if="enrollError" class="admin-error" role="alert">{{ enrollError }}</p>
        </div>
      </form>

      <div class="admin-toolbar" role="group" aria-label="Filter by status">
        <button
          v-for="filter in filters"
          :key="filter.id"
          type="button"
          class="admin-chip"
          :class="{ 'is-active': statusFilter === filter.id }"
          :aria-pressed="statusFilter === filter.id"
          @click="statusFilter = filter.id"
        >
          {{ filter.label }} <span>{{ countFor(filter.id) }}</span>
        </button>
      </div>

      <p v-if="visible.length === 0" class="admin-empty">No Pioneers in this filter.</p>
      <template v-else>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr><th>Cafe</th><th>Slot</th><th>Owner</th><th>Status</th><th>Free until</th><th>Actions</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in visible" :key="row.id">
                <td><NuxtLink :to="`/admin/cafes/${row.shopId}`">{{ row.shopName }}</NuxtLink></td>
                <td>{{ row.slotNumber ?? '—' }}</td>
                <td>
                  <NuxtLink :to="`/admin/owners?owner=${row.ownerId}`">{{ row.ownerDisplayName || row.ownerEmail || 'Unknown' }}</NuxtLink>
                  <p v-if="!row.ownerStillVerified && row.status === 'active'" class="admin-error">No longer the verified owner</p>
                </td>
                <td>
                  <span class="admin-status" :class="`admin-status--${pioneerStatusTone(row.status)}`">{{ pioneerStatusLabel(row.status) }}</span>
                  <p v-if="row.endReason" class="admin-meta">{{ row.endReason }}</p>
                </td>
                <td>{{ formatAdminDate(row.freeUntil) }}</td>
                <td>
                  <div v-if="row.status === 'active'" class="admin-row-actions">
                    <button type="button" class="admin-btn admin-btn--ghost" :disabled="Boolean(busy)" @click="openExtend(row)">Extend</button>
                    <button type="button" class="admin-btn admin-btn--danger" :disabled="Boolean(busy)" @click="openEnd(row)">End</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="admin-cards">
          <article v-for="row in visible" :key="row.id" class="admin-card">
            <h2><NuxtLink :to="`/admin/cafes/${row.shopId}`">{{ row.shopName }}</NuxtLink></h2>
            <p>Slot {{ row.slotNumber ?? '—' }} · {{ row.ownerDisplayName || row.ownerEmail || 'Unknown owner' }}</p>
            <p><span class="admin-status" :class="`admin-status--${pioneerStatusTone(row.status)}`">{{ pioneerStatusLabel(row.status) }}</span></p>
            <p>Free until {{ formatAdminDate(row.freeUntil) }}</p>
            <div v-if="row.status === 'active'" class="admin-row-actions">
              <button type="button" class="admin-btn admin-btn--ghost" :disabled="Boolean(busy)" @click="openExtend(row)">Extend</button>
              <button type="button" class="admin-btn admin-btn--danger" :disabled="Boolean(busy)" @click="openEnd(row)">End</button>
            </div>
          </article>
        </div>
      </template>

      <AdminLoyaltyDialog
        :open="dialog === 'extend'"
        :title="`Extend ${editing?.shopName ?? ''}`"
        :message="editing?.freeUntil ? `Free until ${formatAdminDate(editing.freeUntil)} now.` : ''"
        confirm-label="Extend"
        busy-label="Extending…"
        :busy="busy === 'dialog'"
        :error="dialogError"
        @confirm="submitExtend"
        @cancel="closeDialog"
      >
        <label>
          How
          <select v-model="extendDraft.mode">
            <option value="days">Add days</option>
            <option value="date">Set a new free-until date</option>
          </select>
        </label>
        <label v-if="extendDraft.mode === 'days'">
          Days to add
          <input v-model="extendDraft.days" type="text" inputmode="numeric" />
        </label>
        <label v-else>
          Free until
          <input v-model="extendDraft.date" type="datetime-local" />
        </label>
        <label>
          Note (optional, dated)
          <textarea v-model="extendDraft.note" rows="2" maxlength="2000" />
        </label>
      </AdminLoyaltyDialog>

      <AdminLoyaltyDialog
        :open="dialog === 'end'"
        :title="`End the Pioneer slot for ${editing?.shopName ?? ''}?`"
        message="The Pioneer plan ends now and the default grace period runs."
        confirm-label="End slot"
        busy-label="Ending…"
        variant="destructive"
        :busy="busy === 'dialog'"
        :error="dialogError"
        @confirm="submitEnd"
        @cancel="closeDialog"
      >
        <label>
          Outcome
          <select v-model="endStatus">
            <option v-for="choice in PIONEER_END_CHOICES" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
          </select>
          <span class="loyalty-dialog__meta">{{ PIONEER_END_CHOICES.find((c) => c.id === endStatus)?.hint }}</span>
        </label>
        <label>
          Reason
          <textarea v-model="endReason" rows="3" maxlength="280" />
        </label>
      </AdminLoyaltyDialog>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminLoyaltyDialog from '~/components/admin/AdminLoyaltyDialog.vue'
import AdminSearchPicker from '~/components/admin/AdminSearchPicker.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import { formatAdminDate } from '~/utils/admin-nav'
import { cafePickerOptions } from '~/utils/admin-picker'
import {
  PIONEER_END_CHOICES,
  extendTarget,
  parseDecimal,
  parseWhole,
  pioneerReasonLabel,
  pioneerShopIssues,
  pioneerSlotsLeftText,
  pioneerSlotsText,
  pioneerStatusLabel,
  pioneerStatusTone,
  reasonIssue,
  validateExtendDraft,
  type AdminPioneerEnrollment,
  type ExtendDraft,
  type PioneerEndStatus,
  type PioneerOverview,
} from '~/utils/admin-plans'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const admin = useAdminData()
const plans = useAdminPlans()
const toast = useAdminToast()
const { ask: askAdmin } = useAdminConfirm()

const loadState = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')
const overview = ref<PioneerOverview | null>(null)
const busy = ref<'' | 'enroll' | 'dialog'>('')
const enrollShopId = ref('')
const enrollDays = ref('')
const enrollDiscount = ref('')
const enrollNotes = ref('')
const enrollError = ref('')
const statusFilter = ref<'active' | 'graduated' | 'ended' | 'all'>('active')
const filters = [
  { id: 'active' as const, label: 'Active' },
  { id: 'graduated' as const, label: 'Graduated' },
  { id: 'ended' as const, label: 'Forfeited or revoked' },
  { id: 'all' as const, label: 'All' },
]
const dialog = ref<'extend' | 'end' | null>(null)
const dialogError = ref('')
const editing = ref<AdminPioneerEnrollment | null>(null)
const extendDraft = reactive<ExtendDraft>({ mode: 'days', days: '30', date: '', note: '' })
const endStatus = ref<PioneerEndStatus>('graduated')
const endReason = ref('')

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (admin.status.value === 'error' || loadState.value === 'error') return 'error' as const
  if (admin.status.value === 'ready' && loadState.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => loadError.value || admin.error.value)
const pickerStatus = computed(() => (admin.status.value === 'ready' ? 'ready' as const : 'loading' as const))
const cafeOptions = computed(() => cafePickerOptions(admin.shops.value))

const enrollments = computed(() => overview.value?.enrollments ?? [])
const matches = (row: AdminPioneerEnrollment, id: typeof statusFilter.value) => {
  if (id === 'all') return true
  if (id === 'ended') return row.status === 'forfeited' || row.status === 'revoked'
  return row.status === id
}
const countFor = (id: typeof statusFilter.value) => enrollments.value.filter((row) => matches(row, id)).length
const visible = computed(() => enrollments.value.filter((row) => matches(row, statusFilter.value)))

const verifiedOwnerOf = (shopId: string) =>
  admin.claims.value.find((claim) => claim.shop_id === shopId && claim.status === 'verified')?.claimant_id ?? null
const enrollShop = computed(() => admin.shops.value.find((shop) => shop.id === enrollShopId.value) ?? null)
const enrollIssues = computed(() => {
  if (!overview.value || !enrollShop.value) return []
  return pioneerShopIssues({
    shop: enrollShop.value,
    verifiedOwnerId: verifiedOwnerOf(enrollShop.value.id),
    enrollments: enrollments.value,
    settings: overview.value.settings,
    slotsRemaining: overview.value.slotsRemaining,
  })
})
const enrollOwnerCopy = computed(() => {
  const id = enrollShop.value ? verifiedOwnerOf(enrollShop.value.id) : null
  return id ? 'verified owner on file' : 'no verified owner'
})

const refresh = async () => {
  overview.value = await plans.pioneerOverview()
}

const load = async () => {
  loadState.value = 'loading'
  loadError.value = ''
  try {
    await Promise.all([refresh(), admin.loadClaims()])
    loadState.value = 'ready'
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load Pioneers.'
    loadState.value = 'error'
  }
}

const onEnroll = async () => {
  enrollError.value = ''
  const shop = enrollShop.value
  if (!shop || enrollIssues.value.length) return
  const days = enrollDays.value.trim() ? parseWhole(enrollDays.value) : null
  if (enrollDays.value.trim() && (days === null || days < 1 || days > 3650)) {
    enrollError.value = 'Free days must be from 1 to 3650.'
    return
  }
  const discount = enrollDiscount.value.trim() ? parseDecimal(enrollDiscount.value) : null
  if (enrollDiscount.value.trim() && (discount === null || discount > 100)) {
    enrollError.value = 'Discount must be from 0 to 100 percent.'
    return
  }
  const choice = await askAdmin({
    title: `Enroll ${shop.name} as a Pioneer Partner?`,
    message: `This uses one of ${overview.value?.slotsTotal ?? 0} slots and gives the owner the Pioneer plan free for ${days ?? overview.value?.settings.freeDays ?? 365} days. The owner is notified.`,
    confirmLabel: 'Enroll',
  })
  if (!choice.confirmed) return
  busy.value = 'enroll'
  try {
    await plans.enrollPioneer(shop.id, { freeDays: days, discountPct: discount, notes: enrollNotes.value })
    toast.success('Pioneer enrolled', `${shop.name} is a Pioneer Partner.`)
    enrollShopId.value = ''
    enrollDays.value = ''
    enrollDiscount.value = ''
    enrollNotes.value = ''
    await refresh()
  } catch (err) {
    enrollError.value = err instanceof Error ? err.message : 'Could not enroll this cafe.'
    toast.error('Could not enroll', enrollError.value)
  } finally {
    busy.value = ''
  }
}

const closeDialog = () => {
  if (busy.value === 'dialog') return
  dialog.value = null
  dialogError.value = ''
  editing.value = null
}

const openExtend = (row: AdminPioneerEnrollment) => {
  editing.value = row
  Object.assign(extendDraft, { mode: 'days', days: '30', date: '', note: '' })
  dialogError.value = ''
  dialog.value = 'extend'
}

const openEnd = (row: AdminPioneerEnrollment) => {
  editing.value = row
  endStatus.value = row.ownerStillVerified ? 'graduated' : 'forfeited'
  endReason.value = ''
  dialogError.value = ''
  dialog.value = 'end'
}

const runDialog = async (work: () => Promise<void>, title: string) => {
  busy.value = 'dialog'
  dialogError.value = ''
  try {
    await work()
    busy.value = ''
    closeDialog()
    await refresh()
  } catch (err) {
    dialogError.value = err instanceof Error ? err.message : 'Something went wrong.'
    toast.error(title, dialogError.value)
  } finally {
    busy.value = ''
  }
}

const submitExtend = () => {
  const row = editing.value
  if (!row) return
  const issue = validateExtendDraft(extendDraft, { currentEnd: row.freeUntil })
  if (issue) {
    dialogError.value = issue
    return
  }
  const target = extendTarget(extendDraft)
  void runDialog(async () => {
    const saved = await plans.extendPioneer(row.shopId, { freeUntil: target.date, addDays: target.days, notes: extendDraft.note })
    toast.success('Pioneer extended', saved?.freeUntil ? `Free until ${formatAdminDate(saved.freeUntil)}.` : '')
  }, 'Could not extend')
}

const submitEnd = () => {
  const row = editing.value
  if (!row) return
  const issue = reasonIssue(endReason.value, 280)
  if (issue) {
    dialogError.value = issue
    return
  }
  const status = endStatus.value
  void runDialog(async () => {
    await plans.endPioneer(row.shopId, status, endReason.value)
    toast.success('Pioneer slot ended', `${row.shopName} is ${pioneerStatusLabel(status).toLowerCase()}.`)
  }, 'Could not end this slot')
}

onMounted(() => {
  void admin.load({ silent: true })
  void load()
})
</script>

<style scoped>
.pioneer-issues {
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--kd-destructive);
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.4;
}

.admin-table td .admin-meta,
.admin-table td .admin-error {
  margin: 2px 0 0;
  font-size: 0.75rem;
}

.admin-table a,
.admin-card h2 a {
  color: var(--kd-ink);
}
</style>
