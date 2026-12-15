<template>
  <IonPage>
    <AdminShell
      title="Owners & subscriptions"
      lede="Every account with a verified cafe, a plan, a request or a Pioneer slot. Owners with an open request come first."
      :status="pageStatus"
      :error="pageError"
    >
      <template #actions>
        <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/plans">Plans & settings</NuxtLink>
      </template>

      <AdminOwnerDetail
        v-if="selected"
        ref="detailEl"
        :owner="selected"
        :tiers="tiers"
        :near-pct="nearPct"
        @changed="refreshSelected"
        @close="closeDetail"
      />
      <p v-else-if="selectedMissing" class="admin-empty">That owner was not found.</p>

      <div class="admin-toolbar">
        <input
          v-model="query"
          class="admin-search"
          type="search"
          placeholder="Search name or email"
          aria-label="Search owners by name or email"
          @keydown.enter.prevent="search"
        />
        <button type="button" class="admin-btn" :disabled="listBusy" @click="search">Search</button>
      </div>

      <p v-if="listError" class="admin-error" role="alert">{{ listError }}</p>
      <p v-if="owners.length === 0 && !listBusy" class="admin-empty">
        {{ appliedQuery ? 'No owners match that search.' : 'No owners yet. Owners appear once a claim is verified.' }}
      </p>

      <div v-else class="admin-ledger" :aria-busy="listBusy || undefined">
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Owner</th>
                <th>Cafes</th>
                <th>Best plan</th>
                <th>Subscriptions</th>
                <th>Requests</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="owner in owners" :key="owner.ownerId">
                <td>
                  <strong>{{ ownerName(owner) }}</strong>
                  <p class="admin-meta">{{ owner.email }}</p>
                </td>
                <td>{{ cafeList(owner) }}</td>
                <td>
                  <span class="admin-status" :class="owner.bestTier === 'starter' ? 'admin-status--idle' : 'admin-status--active'">
                    {{ tierLabel(owner.bestTier) }}
                  </span>
                  <span v-if="hasActivePioneer(owner)" class="admin-status admin-status--verified owners-pioneer">Pioneer</span>
                </td>
                <td>{{ subsCopy(owner) }}</td>
                <td>
                  <span v-if="owner.hasOpenRequest" class="admin-status admin-status--pending">Open request</span>
                  <span v-else class="admin-meta">None</span>
                </td>
                <td>
                  <button type="button" class="admin-btn admin-btn--ghost" @click="openOwner(owner.ownerId)">Manage</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="admin-cards">
          <article v-for="owner in owners" :key="owner.ownerId" class="admin-card">
            <h2>{{ ownerName(owner) }}</h2>
            <p>{{ owner.email }}</p>
            <p>{{ cafeList(owner) }}</p>
            <p>
              <span class="admin-status" :class="owner.bestTier === 'starter' ? 'admin-status--idle' : 'admin-status--active'">
                {{ tierLabel(owner.bestTier) }}
              </span>
              <span v-if="hasActivePioneer(owner)" class="admin-status admin-status--verified owners-pioneer">Pioneer</span>
              <span v-if="owner.hasOpenRequest" class="admin-status admin-status--pending owners-pioneer">Open request</span>
            </p>
            <div class="admin-row-actions">
              <button type="button" class="admin-btn admin-btn--ghost" @click="openOwner(owner.ownerId)">Manage</button>
            </div>
          </article>
        </div>

        <div class="owners-pages">
          <p class="admin-meta" aria-live="polite">Showing {{ rangeStart }}–{{ rangeEnd }} of {{ total }}</p>
          <div class="admin-row-actions">
            <button type="button" class="admin-btn admin-btn--ghost" :disabled="listBusy || page === 0" @click="goPage(page - 1)">Previous</button>
            <button type="button" class="admin-btn admin-btn--ghost" :disabled="listBusy || rangeEnd >= total" @click="goPage(page + 1)">Next</button>
          </div>
        </div>
      </div>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter } from '@ionic/vue'
import AdminOwnerDetail from '~/components/admin/AdminOwnerDetail.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import { ownerName, type AdminOwner, type AdminPlanTier } from '~/utils/admin-plans'
import { planLabel } from '~/utils/plans'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const PAGE_SIZE = 25

const admin = useAdminData()
const plans = useAdminPlans()
const route = useRoute()

const loadState = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')
const listError = ref('')
const listBusy = ref(false)
const owners = ref<AdminOwner[]>([])
const total = ref(0)
const page = ref(0)
const query = ref('')
const appliedQuery = ref('')
const tiers = ref<AdminPlanTier[]>([])
const nearPct = ref(80)
const selected = ref<AdminOwner | null>(null)
const selectedMissing = ref(false)
const detailEl = ref<{ $el?: HTMLElement } | null>(null)

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (admin.status.value === 'error' || loadState.value === 'error') return 'error' as const
  if (admin.status.value === 'ready' && loadState.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => loadError.value || admin.error.value)
const rangeStart = computed(() => (total.value === 0 ? 0 : page.value * PAGE_SIZE + 1))
const rangeEnd = computed(() => Math.min(total.value, page.value * PAGE_SIZE + owners.value.length))

const tierLabel = (code: string) => tiers.value.find((tier) => tier.code === code)?.label ?? planLabel(code)
const hasActivePioneer = (owner: AdminOwner) => owner.pioneer.some((p) => p.status === 'active')
const cafeList = (owner: AdminOwner) => {
  if (!owner.cafes.length) return 'No verified cafes'
  const names = owner.cafes.slice(0, 2).map((cafe) => cafe.name)
  const more = owner.cafes.length - names.length
  return more > 0 ? `${names.join(', ')} and ${more} more` : names.join(', ')
}
const subsCopy = (owner: AdminOwner) => {
  const live = owner.subscriptions.filter((sub) => sub.state === 'active' || sub.state === 'grace').length
  if (!owner.subscriptions.length) return 'None'
  return `${live} in force · ${owner.subscriptions.length} total`
}

const queryOwner = () => {
  const value = route.query.owner
  return (Array.isArray(value) ? value[0] : value)?.toString().trim() || ''
}

const loadPage = async () => {
  listBusy.value = true
  listError.value = ''
  try {
    const result = await plans.listOwners({ query: appliedQuery.value, limit: PAGE_SIZE, offset: page.value * PAGE_SIZE })
    owners.value = result.owners
    total.value = result.total
  } catch (err) {
    listError.value = err instanceof Error ? err.message : 'Could not load owners.'
    throw err
  } finally {
    listBusy.value = false
  }
}

const loadSelected = async (ownerId: string) => {
  selectedMissing.value = false
  if (!ownerId) {
    selected.value = null
    return
  }
  try {
    selected.value = await plans.fetchOwner(ownerId)
    selectedMissing.value = !selected.value
  } catch (err) {
    selected.value = null
    listError.value = err instanceof Error ? err.message : 'Could not load this owner.'
  }
}

const search = () => {
  appliedQuery.value = query.value.trim()
  page.value = 0
  void loadPage().catch(() => undefined)
}

const goPage = (next: number) => {
  page.value = Math.max(0, next)
  void loadPage().catch(() => undefined)
}

// The URL is only read on entry (?owner= deep links from Pioneers and the cafe
// page); in-page selection stays local so Ionic does not stack a new page.
const openOwner = async (ownerId: string) => {
  await loadSelected(ownerId)
  await nextTick()
  detailEl.value?.$el?.scrollIntoView?.({ block: 'start' })
}

const closeDetail = () => {
  selected.value = null
  selectedMissing.value = false
}

const refreshSelected = async () => {
  const id = selected.value?.ownerId
  await Promise.all([
    id ? loadSelected(id) : Promise.resolve(),
    loadPage().catch(() => undefined),
  ])
}

const load = async () => {
  loadState.value = 'loading'
  loadError.value = ''
  try {
    const [tierRows, settings] = await Promise.all([plans.listTiers(), plans.listSettings()])
    tiers.value = tierRows
    nearPct.value = settings.limits.nearPct
    await Promise.all([loadPage(), loadSelected(queryOwner())])
    loadState.value = 'ready'
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load owners.'
    loadState.value = 'error'
  }
}

onMounted(() => {
  void admin.load({ silent: true })
  void load()
})

// Ionic keeps this page alive; a later visit with ?owner= opens that owner.
onIonViewWillEnter(() => {
  if (loadState.value !== 'ready') return
  const id = queryOwner()
  if (id && id !== selected.value?.ownerId) void loadSelected(id)
})
</script>

<style scoped>
.owners-pioneer {
  margin-left: 6px;
}

.owners-pages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0 0;
}

.owners-pages .admin-meta {
  margin: 0;
}

.admin-table td .admin-meta {
  margin: 2px 0 0;
}
</style>
