<template>
  <IonPage>
    <AdminShell
      title="Stamp cards"
      lede="Every cafe stamp card, whoever made it. Edit rules, fix customer progress, settle vouchers, and manage counter staff."
      :status="pageStatus"
      :error="pageError"
    >
      <template #actions>
        <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/stamp-cards/staff">Counter staff</NuxtLink>
        <NuxtLink class="admin-btn" to="/admin/stamp-cards/new">New stamp card</NuxtLink>
      </template>

      <p v-if="cards.length === 0" class="admin-empty">
        No stamp cards yet. Owners make them from their desk, or add one here.
      </p>

      <template v-else>
        <div class="admin-toolbar" role="group" aria-label="Filter by status">
          <button
            v-for="filter in ADMIN_LOYALTY_STATUS_FILTERS"
            :key="filter.id"
            type="button"
            class="admin-chip"
            :class="{ 'is-active': statusFilter === filter.id }"
            :aria-pressed="statusFilter === filter.id"
            @click="statusFilter = filter.id"
          >
            {{ filter.label }}
            <span class="stamp-board__count">{{ countFor(filter.id) }}</span>
          </button>
        </div>

        <div class="stamp-board__filters">
          <label class="admin-field">
            Search
            <input v-model="query" type="search" placeholder="Card, event, or cafe" autocomplete="off" />
          </label>
          <label class="admin-field">
            Cafe
            <select v-model="shopFilter">
              <option value="">All cafes</option>
              <option v-for="option in cafeFilterOptions" :key="option.id" :value="option.id">{{ option.name }}</option>
            </select>
          </label>
        </div>

        <p v-if="visible.length === 0" class="admin-empty">No stamp cards match these filters.</p>

        <template v-else>
          <div class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>Card</th>
                  <th>Cafes</th>
                  <th>Stamps</th>
                  <th>Window</th>
                  <th>State</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in visible" :key="row.id">
                  <td>
                    <span class="stamp-board__name">
                      <span class="stamp-board__swatch" :style="{ background: row.accent_hex }" aria-hidden="true" />
                      <span>
                        {{ row.name }}
                        <span v-if="row.event_label" class="stamp-board__sub">{{ row.event_label }}</span>
                      </span>
                    </span>
                  </td>
                  <td class="stamp-board__cafes">{{ cafeCopy(row) }}</td>
                  <td>{{ row.total_stamps }} · {{ rewardCopy(row) }}</td>
                  <td>
                    <span class="admin-range">{{ formatAdminDate(row.starts_at) }} – {{ formatAdminDate(row.ends_at) }}</span>
                  </td>
                  <td>
                    <span class="admin-status" :class="`admin-status--${statusOf(row)}`">{{ adminLoyaltyStatusLabel(statusOf(row)) }}</span>
                  </td>
                  <td>
                    <div class="admin-row-actions stamp-board__actions">
                      <NuxtLink class="admin-btn admin-btn--ghost" :to="`/admin/stamp-cards/${row.id}`">Edit</NuxtLink>
                      <button
                        v-if="canEnd(row)"
                        type="button"
                        class="admin-btn admin-btn--ghost"
                        :disabled="Boolean(busyId)"
                        :aria-busy="busyId === `end:${row.id}` || undefined"
                        @click="onEnd(row)"
                      >
                        <AdminBusyLabel :busy="busyId === `end:${row.id}`">
                          {{ busyId === `end:${row.id}` ? 'Ending…' : 'End' }}
                        </AdminBusyLabel>
                      </button>
                      <button
                        type="button"
                        class="admin-btn admin-btn--danger"
                        :disabled="Boolean(busyId)"
                        :aria-busy="busyId === `delete:${row.id}` || undefined"
                        @click="onDelete(row)"
                      >
                        <AdminBusyLabel :busy="busyId === `delete:${row.id}`">
                          {{ busyId === `delete:${row.id}` ? 'Deleting…' : 'Delete' }}
                        </AdminBusyLabel>
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="admin-cards">
            <article v-for="row in visible" :key="row.id" class="admin-card">
              <h2 class="stamp-board__name">
                <span class="stamp-board__swatch" :style="{ background: row.accent_hex }" aria-hidden="true" />
                {{ row.name }}
              </h2>
              <p v-if="row.event_label">{{ row.event_label }}</p>
              <p>{{ cafeCopy(row) }}</p>
              <p>{{ row.total_stamps }} stamps · {{ rewardCopy(row) }}</p>
              <p class="admin-range">{{ formatAdminDate(row.starts_at) }} – {{ formatAdminDate(row.ends_at) }}</p>
              <p>
                <span class="admin-status" :class="`admin-status--${statusOf(row)}`">{{ adminLoyaltyStatusLabel(statusOf(row)) }}</span>
              </p>
              <div class="admin-row-actions stamp-board__card-actions">
                <NuxtLink class="admin-btn admin-btn--ghost" :to="`/admin/stamp-cards/${row.id}`">Edit</NuxtLink>
                <button
                  v-if="canEnd(row)"
                  type="button"
                  class="admin-btn admin-btn--ghost"
                  :disabled="Boolean(busyId)"
                  :aria-busy="busyId === `end:${row.id}` || undefined"
                  @click="onEnd(row)"
                >
                  <AdminBusyLabel :busy="busyId === `end:${row.id}`">
                    {{ busyId === `end:${row.id}` ? 'Ending…' : 'End' }}
                  </AdminBusyLabel>
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--danger"
                  :disabled="Boolean(busyId)"
                  :aria-busy="busyId === `delete:${row.id}` || undefined"
                  @click="onDelete(row)"
                >
                  <AdminBusyLabel :busy="busyId === `delete:${row.id}`">
                    {{ busyId === `delete:${row.id}` ? 'Deleting…' : 'Delete' }}
                  </AdminBusyLabel>
                </button>
              </div>
            </article>
          </div>
        </template>
      </template>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter } from '@ionic/vue'
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import type { AdminLoyaltyCard } from '~/types/admin'
import { adminActionErrorMessage } from '~/utils/admin-feedback'
import {
  ADMIN_LOYALTY_STATUS_FILTERS,
  adminDeleteCardMessage,
  adminEndCardMessage,
  adminLoyaltyCafeCopy,
  adminLoyaltyStatus,
  adminLoyaltyStatusLabel,
  filterAdminLoyaltyCards,
  type AdminLoyaltyStatusFilter,
} from '~/utils/admin-loyalty'
import { formatAdminDate } from '~/utils/admin-nav'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const admin = useAdminData()
const loyalty = useAdminLoyalty()
const toast = useAdminToast()
const { ask: askAdmin } = useAdminConfirm()
const { cards } = loyalty

const query = ref('')
const statusFilter = ref<AdminLoyaltyStatusFilter>('all')
const shopFilter = ref('')
const busyId = ref('')
const now = ref(new Date())

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (admin.status.value === 'error' || loyalty.cardsStatus.value === 'error') return 'error' as const
  if (admin.status.value === 'ready' && loyalty.cardsStatus.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => loyalty.cardsError.value || admin.error.value)

const shopNames = computed(() => new Map(admin.shops.value.map((shop) => [shop.id, shop.name])))
const shopName = (id: string) => shopNames.value.get(id) ?? 'Unknown cafe'
const statusOf = (row: AdminLoyaltyCard) => adminLoyaltyStatus(row, now.value)
const cafeCopy = (row: AdminLoyaltyCard) => adminLoyaltyCafeCopy(row.shop_ids.map(shopName))
const rewardCopy = (row: AdminLoyaltyCard) => {
  if (row.reward_mode === 'completion') return 'reward when full'
  return row.rewards.length === 1 ? '1 reward' : `${row.rewards.length} rewards`
}
const canEnd = (row: AdminLoyaltyCard) => {
  const state = statusOf(row)
  return state === 'live' || state === 'scheduled' || state === 'disabled'
}

const cafeFilterOptions = computed(() => {
  const ids = new Set(cards.value.flatMap((row) => row.shop_ids))
  return [...ids]
    .map((id) => ({ id, name: shopName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name))
})

const countFor = (id: AdminLoyaltyStatusFilter) => (
  id === 'all' ? cards.value.length : cards.value.filter((row) => statusOf(row) === id).length
)

const visible = computed(() => filterAdminLoyaltyCards(cards.value, {
  query: query.value,
  status: statusFilter.value,
  shopId: shopFilter.value,
  shopName,
  now: now.value,
}))

const onEnd = async (row: AdminLoyaltyCard) => {
  busyId.value = `end:${row.id}`
  try {
    const impact = await loyalty.countImpact(row.id)
    const choice = await askAdmin({
      title: `End ${row.name}?`,
      message: adminEndCardMessage(impact.customers),
      confirmLabel: 'End card',
      variant: 'warning',
    })
    if (!choice.confirmed) return
    await loyalty.endCard(row)
    now.value = new Date()
    toast.success('Stamp card ended', `${row.name} no longer takes stamps.`)
  } catch (err) {
    toast.error('Could not end this stamp card', adminActionErrorMessage(err, 'Could not end this stamp card.'))
  } finally {
    busyId.value = ''
  }
}

const onDelete = async (row: AdminLoyaltyCard) => {
  busyId.value = `delete:${row.id}`
  try {
    const impact = await loyalty.countImpact(row.id)
    const choice = await askAdmin({
      title: `Delete ${row.name}?`,
      message: adminDeleteCardMessage(impact),
      confirmLabel: 'Delete for good',
      variant: 'destructive',
    })
    if (!choice.confirmed) return
    const result = await loyalty.deleteCard(row.id)
    const lost = result?.customers ?? impact.customers
    toast.success('Stamp card deleted', lost ? `${row.name} and ${lost} customer card${lost === 1 ? '' : 's'} are gone.` : `${row.name} is gone.`)
  } catch (err) {
    toast.error('Could not delete this stamp card', adminActionErrorMessage(err, 'Could not delete this stamp card.'))
  } finally {
    busyId.value = ''
  }
}

const load = async () => {
  now.value = new Date()
  await Promise.all([
    admin.load({ silent: true }),
    loyalty.loadCards().catch(() => undefined),
  ])
}

onMounted(() => {
  void load()
})

onIonViewWillEnter(() => {
  if (pageStatus.value === 'ready') void loyalty.loadCards().catch(() => undefined)
})
</script>

<style scoped>
.stamp-board__filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.stamp-board__count {
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
}

.stamp-board__name {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.stamp-board__sub {
  display: block;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
}

.stamp-board__swatch {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 50%;
}

.stamp-board__actions {
  flex-wrap: nowrap;
}

.stamp-board__cafes {
  min-width: 140px;
}

.stamp-board__card-actions {
  margin-top: 12px;
}
</style>
