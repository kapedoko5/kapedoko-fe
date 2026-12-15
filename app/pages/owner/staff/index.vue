<template>
  <IonPage>
    <OwnerShell
      title="Counter staff"
      :lede="ownerStaffLede()"
      :status="pageStatus"
      :error="pageError"
      :claim-count="waitingClaims.length"
    >
      <p v-if="cafes.length === 0" class="owner-empty">{{ ownerStampCardsNoCafesCopy() }}</p>

      <div v-else class="kd-loyalty-staff">
        <PlanLocked
          v-if="seatsLocked"
          feature="Counter staff"
          :tier="gates.seatTier.value"
          title="Counter staff are not on your plan yet"
        >
          Cashier seats come with the {{ gates.seatTier.value }} plan. On your current plan you work the counter yourself.
        </PlanLocked>

        <!-- Invite -->
        <form v-else class="kd-loyalty-staff__panel" aria-labelledby="kd-staff-invite" @submit.prevent="onCreate">
          <h2 id="kd-staff-invite">Invite someone</h2>
          <p class="kd-loyalty-staff__muted">
            Each link works once, for 7 days. Send it only to the person you are adding.
          </p>

          <div v-if="seatMeters.length" class="kd-loyalty-staff__seats">
            <PlanMeter v-for="item in seatMeters" :key="item.shopId" :meter="item.meter" />
          </div>

          <p v-if="cafes.length === 1" class="kd-loyalty-staff__one">
            <span class="kd-loyalty-staff__label">Cafe</span>
            <span>{{ cafes[0]?.name }}</span>
          </p>
          <fieldset v-else class="kd-loyalty-staff__cafes">
            <legend class="kd-loyalty-staff__label">They can work the counter at</legend>
            <button type="button" class="owner-btn owner-btn--ghost kd-loyalty-staff__all" @click="toggleAll">
              {{ allSelected ? 'Clear all' : 'Select all' }}
            </button>
            <label v-for="shop in cafes" :key="shop.id" class="kd-loyalty-staff__check">
              <input v-model="inviteIds" type="checkbox" :value="shop.id" :disabled="Boolean(seatBlock(shop.id))" />
              {{ shop.name }}
              <span v-if="seatBlock(shop.id)" class="kd-loyalty-staff__muted">{{ seatBlock(shop.id) }}</span>
            </label>
          </fieldset>

          <p v-if="noFreeSeat" id="kd-staff-seats-full" class="kd-loyalty-staff__muted">
            Every cashier seat is in use. Remove a staff member or revoke an open invite to free one, or
            <NuxtLink class="kd-loyalty-staff__plan-link" :to="OWNER_PLAN_PATH" @click="goPlan">see plans</NuxtLink>.
          </p>
          <p v-if="inviteError" class="kd-loyalty-staff__error" role="alert">{{ inviteError }}</p>

          <button
            class="owner-btn kd-loyalty-staff__submit"
            type="submit"
            :aria-describedby="noFreeSeat ? 'kd-staff-seats-full' : undefined"
            :disabled="creating || noFreeSeat"
            :aria-busy="creating || undefined"
          >
            <OwnerBusyLabel :busy="creating">
              {{ creating ? 'Making link…' : 'Make invite link' }}
            </OwnerBusyLabel>
          </button>

          <div v-if="created" class="kd-loyalty-staff__link" role="status" aria-live="polite">
            <p class="kd-loyalty-staff__label">
              Invite link for {{ createdNames }}
            </p>
            <p class="kd-loyalty-staff__muted">
              Copy it now. For safety, this link is shown only once. Expires {{ formatOwnerDate(created.expires_at) }}.
            </p>
            <div class="kd-loyalty-staff__link-row">
              <input
                ref="linkInput"
                class="kd-loyalty-staff__link-input"
                type="text"
                readonly
                :value="createdUrl"
                aria-label="Invite link"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <button type="button" class="owner-btn" @click="copyLink">
                <Check v-if="copied" :size="16" :stroke-width="2.5" aria-hidden="true" />
                <Copy v-else :size="16" :stroke-width="2.25" aria-hidden="true" />
                {{ copied ? 'Copied' : 'Copy link' }}
              </button>
              <button v-if="canShare" type="button" class="owner-btn owner-btn--ghost" @click="shareLink">
                <Share2 :size="16" :stroke-width="2.25" aria-hidden="true" />
                Share
              </button>
            </div>
            <button type="button" class="kd-loyalty-staff__text-btn" @click="dismissLink">I sent it, hide the link</button>
          </div>
        </form>

        <!-- Staff -->
        <section class="kd-loyalty-staff__panel" aria-labelledby="kd-staff-list">
          <h2 id="kd-staff-list">Staff by cafe</h2>
          <p v-if="staff.length === 0" class="kd-loyalty-staff__muted">
            No staff yet. You can always work the counter yourself.
          </p>
          <div v-for="group in staffGroups" :key="group.shopId" class="kd-loyalty-staff__group">
            <h3>{{ group.shopName }}</h3>
            <ul class="kd-loyalty-staff__rows">
              <li v-for="row in group.rows" :key="`${row.shop_id}:${row.user_id}`" class="kd-loyalty-staff__row">
                <div>
                  <p class="kd-loyalty-staff__name">{{ row.display_name }}</p>
                  <p class="kd-loyalty-staff__muted">Since {{ formatOwnerDate(row.created_at) }}</p>
                </div>
                <button
                  type="button"
                  class="owner-btn owner-btn--danger"
                  :disabled="removingKey === `${row.shop_id}:${row.user_id}`"
                  :aria-busy="removingKey === `${row.shop_id}:${row.user_id}` || undefined"
                  :aria-label="`Remove ${row.display_name} from ${row.shop_name}`"
                  @click="onRemove(row)"
                >
                  <OwnerBusyLabel :busy="removingKey === `${row.shop_id}:${row.user_id}`">
                    {{ removingKey === `${row.shop_id}:${row.user_id}` ? 'Removing…' : 'Remove' }}
                  </OwnerBusyLabel>
                </button>
              </li>
            </ul>
          </div>
        </section>

        <!-- Invites -->
        <section class="kd-loyalty-staff__panel" aria-labelledby="kd-staff-invites">
          <h2 id="kd-staff-invites">Invite links</h2>
          <p class="kd-loyalty-staff__muted">Links from the last 30 days. Open links can be revoked.</p>
          <p v-if="invites.length === 0" class="kd-loyalty-staff__muted">No invite links yet.</p>
          <ul v-else class="kd-loyalty-staff__rows">
            <li v-for="invite in invites" :key="invite.id" class="kd-loyalty-staff__row">
              <div>
                <p class="kd-loyalty-staff__name">
                  {{ invite.shop_names.join(', ') || 'Cafes' }}
                </p>
                <p class="kd-loyalty-staff__muted">
                  <template v-if="invite.state === 'used'">
                    Used by {{ invite.used_by_name || 'someone' }} · {{ formatOwnerDate(invite.used_at) }}
                  </template>
                  <template v-else-if="invite.state === 'open'">
                    Expires {{ formatOwnerDate(invite.expires_at) }}
                  </template>
                  <template v-else-if="invite.state === 'revoked'">
                    Revoked {{ formatOwnerDate(invite.revoked_at) }}
                  </template>
                  <template v-else>
                    Expired {{ formatOwnerDate(invite.expires_at) }}
                  </template>
                </p>
              </div>
              <div class="kd-loyalty-staff__row-end">
                <p class="admin-status" :class="`admin-status--${inviteTone(invite.state)}`">
                  {{ staffInviteStateLabel(invite.state) }}
                </p>
                <button
                  v-if="invite.state === 'open'"
                  type="button"
                  class="owner-btn owner-btn--ghost"
                  :disabled="revokingId === invite.id"
                  :aria-busy="revokingId === invite.id || undefined"
                  :aria-label="`Revoke invite link for ${invite.shop_names.join(', ')}`"
                  @click="onRevoke(invite)"
                >
                  <OwnerBusyLabel :busy="revokingId === invite.id">
                    {{ revokingId === invite.id ? 'Revoking…' : 'Revoke' }}
                  </OwnerBusyLabel>
                </button>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { Check, Copy, Share2 } from 'lucide-vue-next'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import PlanLocked from '~/components/plan/PlanLocked.vue'
import PlanMeter from '~/components/plan/PlanMeter.vue'
import { cafesWithFreeSeat, OWNER_PLAN_PATH, seatBlockReason, seatMeter } from '~/utils/plan-ui'
import type { ShopStaffRow, StaffInviteCreated, StaffInviteRow, StaffInviteState } from '~/types/loyalty'
import { loyaltyCafeError } from '~/utils/loyalty-cards'
import { approvedOwnedCafes } from '~/utils/owner-ads'
import {
  ownerRemoveStaffMessage,
  ownerRemoveStaffTitle,
  ownerStaffLede,
  ownerStampCardsNoCafesCopy,
  staffInviteOrigin,
  staffInviteStateLabel,
  staffInviteUrl,
} from '~/utils/owner-loyalty'
import { formatOwnerDate, settleOwnerIonPages } from '~/utils/owner-nav'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const loyalty = useOwnerLoyalty()
const toast = useOwnerToast()
const confirm = useOwnerConfirm()
const config = useRuntimeConfig()
const { ownedShops, waitingClaims, status, error: deskError, loadDesk } = desk
const { invites, staff, staffStatus, loadStaffDesk, createInvite, revokeInvite, removeStaff } = loyalty

const cafes = computed(() => approvedOwnedCafes(ownedShops.value))
const gates = useOwnerPlanGates(cafes)
const seatViews = gates.seatViews
/** Starter everywhere: no seats to give out. */
const seatsLocked = computed(() => seatViews.value.length > 0 && seatViews.value.every((view) => view.state.limit === 0))
const freeSeatIds = computed(() => (gates.gated.value ? new Set(cafesWithFreeSeat(seatViews.value)) : null))
const noFreeSeat = computed(() => Boolean(freeSeatIds.value && freeSeatIds.value.size === 0))
const seatMeters = computed(() => seatViews.value.map((view) => ({
  shopId: view.shopId,
  meter: seatMeter(view, seatViews.value.length === 1 ? `Cashier seats on ${view.label}` : `${view.name} · ${view.label}`),
})))
const seatBlock = (shopId: string): string | null => {
  const view = seatViews.value.find((item) => item.shopId === shopId)
  return view ? seatBlockReason(view) : null
}

const goPlan = (event: MouseEvent) => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(OWNER_PLAN_PATH).then(() => {
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  })
}
const inviteIds = ref<string[]>([])
const inviteError = ref('')
const loadError = ref('')
const creating = ref(false)
const created = ref<StaffInviteCreated | null>(null)
const copied = ref(false)
const revokingId = ref('')
const removingKey = ref('')
const linkInput = ref<HTMLInputElement | null>(null)
const canShare = ref(false)

const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  if (status.value !== 'ready') return status.value
  if (cafes.value.length && (staffStatus.value === 'idle' || staffStatus.value === 'loading')) return 'loading' as const
  return 'ready' as const
})
const pageError = computed(() => loadError.value || deskError.value)

const selectableIds = computed(() => cafes.value.filter((shop) => !seatBlock(shop.id)).map((shop) => shop.id))
const allSelected = computed(() => selectableIds.value.length > 0 && inviteIds.value.length === selectableIds.value.length)
const selectedIds = computed(() => {
  if (cafes.value.length === 1) return [cafes.value[0]!.id]
  const owned = new Set(cafes.value.map((shop) => shop.id))
  return inviteIds.value.filter((id) => owned.has(id))
})

const shopName = (id: string) => cafes.value.find((shop) => shop.id === id)?.name ?? 'a cafe'
const createdNames = computed(() => (created.value?.shop_ids ?? []).map(shopName).join(', '))
const createdUrl = computed(() => {
  if (!created.value) return ''
  const origin = import.meta.client ? window.location.origin : ''
  const native = import.meta.client ? Capacitor.isNativePlatform() : false
  return staffInviteUrl(staffInviteOrigin(origin, String(config.public.siteUrl || ''), native), created.value.token)
})

const staffGroups = computed(() => {
  const groups = new Map<string, { shopId: string; shopName: string; rows: ShopStaffRow[] }>()
  for (const row of staff.value) {
    const group = groups.get(row.shop_id) ?? { shopId: row.shop_id, shopName: row.shop_name, rows: [] }
    group.rows.push(row)
    groups.set(row.shop_id, group)
  }
  return [...groups.values()]
})

const inviteTone = (state: StaffInviteState) => {
  if (state === 'open') return 'live'
  if (state === 'used') return 'approved'
  return 'ended'
}

const toggleAll = () => {
  inviteIds.value = allSelected.value ? [] : [...selectableIds.value]
}

const onCreate = async () => {
  inviteError.value = loyaltyCafeError(selectedIds.value) ?? ''
  if (inviteError.value) {
    toast.warning('Choose a cafe', inviteError.value)
    return
  }
  creating.value = true
  copied.value = false
  try {
    created.value = await createInvite(selectedIds.value)
    void desk.reloadPlan()
    await nextTick()
    linkInput.value?.focus()
  } catch (err) {
    inviteError.value = err instanceof Error ? err.message : 'Could not make an invite link.'
    toast.error('Could not make an invite link', err)
  } finally {
    creating.value = false
  }
}

const copyLink = async () => {
  const url = createdUrl.value
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    copied.value = true
    toast.success('Link copied', 'Send it to the person you are adding.')
  } catch {
    linkInput.value?.focus()
    linkInput.value?.select()
    toast.info('Copy the link', 'Your browser blocked copying. The link is selected, so copy it from the field.')
  }
}

const shareLink = async () => {
  const url = createdUrl.value
  if (!url || typeof navigator.share !== 'function') return
  try {
    await navigator.share({ title: 'KapeDoko counter invite', text: `Join the counter at ${createdNames.value}`, url })
  } catch {
    // Cancelled share sheets throw; nothing to do.
  }
}

const dismissLink = () => {
  created.value = null
  copied.value = false
}

const onRevoke = async (invite: StaffInviteRow) => {
  const choice = await confirm.ask({
    title: 'Revoke this invite link?',
    message: 'Anyone holding the link can no longer use it. You can make a new one anytime.',
    confirmLabel: 'Revoke',
    variant: 'destructive',
  })
  if (!choice.confirmed) return
  revokingId.value = invite.id
  try {
    await revokeInvite(invite.id)
    void desk.reloadPlan()
    if (created.value?.id === invite.id) dismissLink()
    toast.success('Link revoked')
  } catch (err) {
    toast.error('Could not revoke this link', err)
  } finally {
    revokingId.value = ''
  }
}

const onRemove = async (row: ShopStaffRow) => {
  const choice = await confirm.ask({
    title: ownerRemoveStaffTitle(row.display_name, row.shop_name),
    message: ownerRemoveStaffMessage(),
    confirmLabel: 'Remove',
    variant: 'destructive',
  })
  if (!choice.confirmed) return
  const key = `${row.shop_id}:${row.user_id}`
  removingKey.value = key
  try {
    await removeStaff(row.shop_id, row.user_id)
    void desk.reloadPlan()
    toast.success('Removed from the counter', `${row.display_name} no longer works the counter at ${row.shop_name}.`)
  } catch (err) {
    toast.error('Could not remove this person', err)
  } finally {
    removingKey.value = ''
  }
}

watch([cafes, freeSeatIds], ([next, free]) => {
  const open = free ? next.filter((shop) => free.has(shop.id)) : next
  // Drop cafes that ran out of seats; default to the first cafe with a free seat.
  if (free) inviteIds.value = inviteIds.value.filter((id) => free.has(id))
  if (!inviteIds.value.length && open[0]) inviteIds.value = [open[0].id]
}, { immediate: true })

const boot = async () => {
  loadError.value = ''
  await loadDesk()
  if (desk.access.value !== 'allowed' || cafes.value.length === 0) return
  try {
    await loadStaffDesk()
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load counter staff.'
  }
}

onMounted(() => {
  canShare.value = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  void boot()
})

onBeforeUnmount(() => {
  // The token is never shown again; drop it with the page.
  created.value = null
})
</script>

<style scoped>
.kd-loyalty-staff {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
}

.kd-loyalty-staff__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.kd-loyalty-staff__panel h2,
.kd-loyalty-staff__group h3,
.kd-loyalty-staff__muted,
.kd-loyalty-staff__label,
.kd-loyalty-staff__name,
.kd-loyalty-staff__error {
  margin: 0;
}

.kd-loyalty-staff__panel h2 {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.kd-loyalty-staff__group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.kd-loyalty-staff__group h3 {
  font-size: 0.85rem;
  font-weight: 700;
}

.kd-loyalty-staff__muted {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  line-height: 1.3;
}

.kd-loyalty-staff__label {
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.kd-loyalty-staff__one {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  font-size: 0.95rem;
}

.kd-loyalty-staff__cafes {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: 0;
}

.kd-loyalty-staff__cafes legend {
  margin-bottom: 6px;
  padding: 0;
}

.kd-loyalty-staff__seats {
  display: grid;
  gap: 12px;
  padding: 4px 0;
}

.kd-loyalty-staff__plan-link {
  color: var(--kd-primary);
  font-weight: 700;
  text-underline-offset: 3px;
}

.kd-loyalty-staff__plan-link:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-loyalty-staff__all,
.kd-loyalty-staff__submit {
  align-self: flex-start;
}

.kd-loyalty-staff__check {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 0.7875rem;
  font-weight: 700;
}

.kd-loyalty-staff__check input {
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--kd-primary);
}

.kd-loyalty-staff__error {
  color: var(--kd-destructive);
  font-size: 0.7875rem;
  font-weight: 700;
}

.kd-loyalty-staff__link {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border: 1px solid var(--kd-primary);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-primary) 8%, #faf8f5);
}

.kd-loyalty-staff__link-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.kd-loyalty-staff__link-input {
  box-sizing: border-box;
  flex: 1 1 240px;
  min-width: 0;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #ffffff;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-staff__rows {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-loyalty-staff__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 10%, transparent);
}

.kd-loyalty-staff__row:last-child {
  border-bottom: 0;
}

.kd-loyalty-staff__row-end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.kd-loyalty-staff__name {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.kd-loyalty-staff__text-btn {
  align-self: flex-start;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.7875rem;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.kd-loyalty-staff__check input:focus-visible,
.kd-loyalty-staff__link-input:focus-visible,
.kd-loyalty-staff__text-btn:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

:root.is-android .kd-loyalty-staff__check,
:root.is-android .kd-loyalty-staff__link-input,
:root.is-android .kd-loyalty-staff__text-btn {
  min-height: 48px;
}
</style>
