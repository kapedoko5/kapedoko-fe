<template>
  <IonPage>
    <AdminShell
      title="Counter staff"
      lede="People owners invited to add stamps and redeem rewards, by cafe. Removing someone takes effect at once."
      :status="pageStatus"
      :error="pageError"
    >
      <div class="admin-toolbar" role="group" aria-label="Filter by membership">
        <button
          v-for="filter in filters"
          :key="filter.id"
          type="button"
          class="admin-chip"
          :class="{ 'is-active': statusFilter === filter.id }"
          :aria-pressed="statusFilter === filter.id"
          @click="statusFilter = filter.id"
        >
          {{ filter.label }}
          <span class="staff-board__count">{{ countFor(filter.id) }}</span>
        </button>
      </div>

      <label class="admin-field staff-board__search">
        Search
        <input v-model="query" type="search" placeholder="Cafe or person" autocomplete="off" />
      </label>

      <p v-if="staff.length === 0" class="admin-empty">No counter staff yet. Owners invite them from their desk.</p>
      <p v-else-if="groups.length === 0" class="admin-empty">No staff match these filters.</p>

      <section v-for="group in groups" :key="group.shopId" class="staff-board__group" :aria-labelledby="`staff-cafe-${group.shopId}`">
        <h2 :id="`staff-cafe-${group.shopId}`" class="staff-board__cafe">
          {{ group.shopName }}
          <span class="staff-board__count">{{ group.rows.length }}</span>
        </h2>

        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Invited by</th>
                <th>Joined</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in group.rows" :key="`${row.shop_id}:${row.user_id}`">
                <td>{{ row.display_name }}</td>
                <td>{{ row.invited_by_name || '—' }}</td>
                <td><span class="admin-range">{{ formatAdminDate(row.created_at) }}</span></td>
                <td>
                  <span class="admin-status" :class="`admin-status--${row.status === 'active' ? 'active' : 'disabled'}`">
                    {{ row.status === 'active' ? 'Active' : `Removed ${formatAdminDate(row.removed_at)}` }}
                  </span>
                </td>
                <td>
                  <button
                    v-if="row.status === 'active'"
                    type="button"
                    class="admin-btn admin-btn--danger"
                    :disabled="busyKey === keyOf(row)"
                    :aria-busy="busyKey === keyOf(row) || undefined"
                    @click="onRemove(row, group.shopName)"
                  >
                    <AdminBusyLabel :busy="busyKey === keyOf(row)">{{ busyKey === keyOf(row) ? 'Removing…' : 'Remove' }}</AdminBusyLabel>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="admin-cards">
          <article v-for="row in group.rows" :key="`${row.shop_id}:${row.user_id}`" class="admin-card">
            <h2>{{ row.display_name }}</h2>
            <p>Invited by {{ row.invited_by_name || '—' }} · {{ formatAdminDate(row.created_at) }}</p>
            <p>
              <span class="admin-status" :class="`admin-status--${row.status === 'active' ? 'active' : 'disabled'}`">
                {{ row.status === 'active' ? 'Active' : `Removed ${formatAdminDate(row.removed_at)}` }}
              </span>
            </p>
            <div v-if="row.status === 'active'" class="admin-row-actions staff-board__card-actions">
              <button
                type="button"
                class="admin-btn admin-btn--danger"
                :disabled="busyKey === keyOf(row)"
                :aria-busy="busyKey === keyOf(row) || undefined"
                @click="onRemove(row, group.shopName)"
              >
                <AdminBusyLabel :busy="busyKey === keyOf(row)">{{ busyKey === keyOf(row) ? 'Removing…' : 'Remove' }}</AdminBusyLabel>
              </button>
            </div>
          </article>
        </div>
      </section>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import type { AdminShopStaffRow } from '~/types/admin'
import { adminActionErrorMessage } from '~/utils/admin-feedback'
import { adminRemoveStaffMessage } from '~/utils/admin-loyalty'
import { formatAdminDate } from '~/utils/admin-nav'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const admin = useAdminData()
const loyalty = useAdminLoyalty()
const toast = useAdminToast()
const { ask: askAdmin } = useAdminConfirm()
const { staff } = loyalty

const filters = [
  { id: 'active', label: 'Active' },
  { id: 'removed', label: 'Removed' },
  { id: 'all', label: 'All' },
] as const
type StaffFilter = (typeof filters)[number]['id']
const statusFilter = ref<StaffFilter>('active')
const query = ref('')
const busyKey = ref('')

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (loyalty.staffStatus.value === 'error') return 'error' as const
  if (admin.status.value === 'ready' && loyalty.staffStatus.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => loyalty.staffError.value || admin.error.value)

const shopNames = computed(() => new Map(admin.shops.value.map((shop) => [shop.id, shop.name])))
const shopName = (id: string) => shopNames.value.get(id) ?? 'Unknown cafe'
const keyOf = (row: AdminShopStaffRow) => `${row.shop_id}:${row.user_id}`

const countFor = (id: StaffFilter) => (id === 'all' ? staff.value.length : staff.value.filter((row) => row.status === id).length)

const groups = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const rows = staff.value.filter((row) => {
    if (statusFilter.value !== 'all' && row.status !== statusFilter.value) return false
    if (!terms.length) return true
    const haystack = `${shopName(row.shop_id)} ${row.display_name} ${row.invited_by_name ?? ''}`.toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
  const byShop = new Map<string, AdminShopStaffRow[]>()
  for (const row of rows) byShop.set(row.shop_id, [...(byShop.get(row.shop_id) ?? []), row])
  return [...byShop.entries()]
    .map(([shopId, list]) => ({
      shopId,
      shopName: shopName(shopId),
      rows: [...list].sort((a, b) => a.display_name.localeCompare(b.display_name)),
    }))
    .sort((a, b) => a.shopName.localeCompare(b.shopName))
})

const onRemove = async (row: AdminShopStaffRow, cafe: string) => {
  const choice = await askAdmin({
    title: `Remove ${row.display_name} from ${cafe}?`,
    message: adminRemoveStaffMessage(),
    confirmLabel: 'Remove',
    variant: 'destructive',
  })
  if (!choice.confirmed) return
  busyKey.value = keyOf(row)
  try {
    await loyalty.removeStaff(row.shop_id, row.user_id)
    toast.success('Removed from the counter', `${row.display_name} can no longer stamp at ${cafe}.`)
  } catch (err) {
    toast.error('Could not remove this person', adminActionErrorMessage(err, 'Could not remove this person.'))
  } finally {
    busyKey.value = ''
  }
}

onMounted(() => {
  void admin.load({ silent: true })
  void loyalty.loadStaff().catch(() => undefined)
})
</script>

<style scoped>
.staff-board__search {
  max-width: 360px;
}

.staff-board__group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.staff-board__cafe {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.staff-board__count {
  font-variant-numeric: tabular-nums;
  opacity: 0.72;
  font-weight: 400;
}

.staff-board__card-actions {
  margin-top: 12px;
}
</style>
