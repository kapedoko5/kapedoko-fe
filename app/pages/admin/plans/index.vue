<template>
  <IonPage>
    <AdminShell
      title="Plans & settings"
      lede="Prices, features and limits for each plan, plus the Pioneer program, grace period and Chain threshold. Every save is audited."
      :status="pageStatus"
      :error="pageError"
    >
      <template #actions>
        <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/owners">Owners</NuxtLink>
        <NuxtLink class="admin-btn admin-btn--ghost" to="/admin/pioneers">Pioneers</NuxtLink>
      </template>

      <p class="admin-meta plans-note">
        Owners call the plan pin the Pro pin. Partner and Sponsored pins are admin placements on
        <NuxtLink to="/admin/partnerships">Pins & add-ons</NuxtLink>.
      </p>

      <p v-if="tiers.length === 0" class="admin-empty">No plans found. Apply the plan migrations first.</p>
      <AdminPlanTierForm
        v-for="tier in tiers"
        :key="tier.code"
        :tier="tier"
        :busy="savingTier === tier.code"
        :server-error="tierErrors[tier.code]"
        @save="onSaveTier(tier, $event)"
      />

      <form v-if="settings && draft" class="admin-panel plan-settings" novalidate @submit.prevent="onSaveSettings">
        <h2>Pioneer Partner program</h2>
        <p class="admin-meta">
          {{ slotsCopy }}. Slots are counted across the whole listing. Changing slots or eligibility here does not
          end anyone's current slot.
        </p>
        <div class="plan-settings__grid">
          <label class="admin-field">
            <input v-model="draft.pioneerEnabled" type="checkbox" :disabled="savingSettings" />
            Program open for new enrollments
          </label>
          <label class="admin-field">
            Plan given
            <select v-model="draft.pioneerTier" :disabled="savingSettings" :aria-invalid="settingErrors.pioneerTier ? 'true' : undefined">
              <option v-for="tier in paidTiers" :key="tier.code" :value="tier.code">{{ tier.label }}</option>
            </select>
            <span v-if="settingErrors.pioneerTier" class="admin-error">{{ settingErrors.pioneerTier }}</span>
          </label>
          <label class="admin-field">
            Total slots
            <input v-model="draft.slotsTotal" type="text" inputmode="numeric" :disabled="savingSettings" :aria-invalid="settingErrors.slotsTotal ? 'true' : undefined" />
            <span v-if="settingErrors.slotsTotal" class="admin-error">{{ settingErrors.slotsTotal }}</span>
          </label>
          <label class="admin-field">
            Free days for new Pioneers
            <input v-model="draft.freeDays" type="text" inputmode="numeric" :disabled="savingSettings" :aria-invalid="settingErrors.freeDays ? 'true' : undefined" />
            <span v-if="settingErrors.freeDays" class="admin-error">{{ settingErrors.freeDays }}</span>
          </label>
          <label class="admin-field">
            Default discount after the free period (%)
            <input v-model="draft.discountPct" type="text" inputmode="decimal" placeholder="None" :disabled="savingSettings" :aria-invalid="settingErrors.discountPct ? 'true' : undefined" />
            <span v-if="settingErrors.discountPct" class="admin-error">{{ settingErrors.discountPct }}</span>
          </label>
          <label class="admin-field">
            <input v-model="draft.excludeBigChains" type="checkbox" :disabled="savingSettings" />
            Exclude big chains (national)
          </label>
          <label class="admin-field">
            <input v-model="draft.onePerOwner" type="checkbox" :disabled="savingSettings" />
            One slot per owner account
          </label>
        </div>

        <h2>Limits and downgrades</h2>
        <div class="plan-settings__grid">
          <label class="admin-field">
            Warn owners at (% of a limit)
            <input v-model="draft.nearPct" type="text" inputmode="numeric" :disabled="savingSettings" :aria-invalid="settingErrors.nearPct ? 'true' : undefined" />
            <span v-if="settingErrors.nearPct" class="admin-error">{{ settingErrors.nearPct }}</span>
          </label>
          <label class="admin-field">
            Grace days after a plan ends (7 or more)
            <input v-model="draft.graceDays" type="text" inputmode="numeric" :disabled="savingSettings" :aria-invalid="settingErrors.graceDays ? 'true' : undefined" />
            <span v-if="settingErrors.graceDays" class="admin-error">{{ settingErrors.graceDays }}</span>
          </label>
          <p class="admin-meta admin-span">
            Redemption limit is soft: an earned voucher is never refused. Owners are warned and nudged to upgrade.
          </p>
        </div>

        <h2>Chain plan and stamp cards</h2>
        <div class="plan-settings__grid">
          <label class="admin-field">
            Cafes on one account to count as Chain
            <input v-model="draft.chainMinCafes" type="text" inputmode="numeric" :disabled="savingSettings" :aria-invalid="settingErrors.chainMinCafes ? 'true' : undefined" />
            <span v-if="settingErrors.chainMinCafes" class="admin-error">{{ settingErrors.chainMinCafes }}</span>
          </label>
          <label class="admin-field">
            <input v-model="draft.stampCardsGa" type="checkbox" :disabled="savingSettings" />
            Stamp cards open to every owner (within plan limits)
          </label>
        </div>

        <div class="admin-row-actions">
          <button class="admin-btn" type="submit" :disabled="savingSettings || !settingsDirty" :aria-busy="savingSettings || undefined">
            <AdminBusyLabel :busy="savingSettings">{{ savingSettings ? 'Saving…' : 'Save settings' }}</AdminBusyLabel>
          </button>
          <button type="button" class="admin-btn admin-btn--ghost" :disabled="savingSettings || !settingsDirty" @click="resetSettings">
            Undo changes
          </button>
          <p v-if="settingsError" class="admin-error" role="alert">{{ settingsError }}</p>
        </div>
      </form>
    </AdminShell>
  </IonPage>
</template>

<script lang="ts" setup>
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminPlanTierForm from '~/components/admin/AdminPlanTierForm.vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import {
  pioneerSlotsText,
  settingsDraftFrom,
  settingsPatches,
  validateSettingsDraft,
  type AdminPlanTier,
  type ProgramSettings,
  type SettingsDraft,
  type SettingsErrors,
  type TierUpdateArgs,
} from '~/utils/admin-plans'

definePageMeta({
  middleware: ['auth', 'admin'],
})

const admin = useAdminData()
const plans = useAdminPlans()
const toast = useAdminToast()

const loadState = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')
const tiers = ref<AdminPlanTier[]>([])
const settings = ref<ProgramSettings | null>(null)
const draft = ref<SettingsDraft | null>(null)
const slots = ref<{ used: number; total: number } | null>(null)
const savingTier = ref('')
const tierErrors = ref<Record<string, string>>({})
const savingSettings = ref(false)
const settingsError = ref('')
const settingErrors = ref<SettingsErrors>({})

const pageStatus = computed(() => {
  if (admin.status.value === 'forbidden') return 'forbidden' as const
  if (admin.status.value === 'error' || loadState.value === 'error') return 'error' as const
  if (admin.status.value === 'ready' && loadState.value === 'ready') return 'ready' as const
  return 'loading' as const
})
const pageError = computed(() => loadError.value || admin.error.value)

const paidTiers = computed(() => tiers.value.filter((tier) => tier.code !== 'starter'))
const slotsCopy = computed(() => slots.value
  ? `${pioneerSlotsText(slots.value.used, slots.value.total)} right now`
  : 'Slot use could not be loaded')
const settingsDirty = computed(() => Boolean(settings.value && draft.value && settingsPatches(settings.value, draft.value).length))

const resetSettings = () => {
  if (!settings.value) return
  draft.value = settingsDraftFrom(settings.value)
  settingErrors.value = {}
  settingsError.value = ''
}

const load = async () => {
  loadState.value = 'loading'
  loadError.value = ''
  try {
    const [tierRows, settingRows, overview] = await Promise.all([
      plans.listTiers(),
      plans.listSettings(),
      plans.pioneerOverview().catch(() => null),
    ])
    tiers.value = tierRows
    settings.value = settingRows
    slots.value = overview ? { used: overview.slotsUsed, total: overview.slotsTotal } : null
    resetSettings()
    loadState.value = 'ready'
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load plans.'
    loadState.value = 'error'
  }
}

const onSaveTier = async (tier: AdminPlanTier, args: TierUpdateArgs) => {
  savingTier.value = tier.code
  tierErrors.value = { ...tierErrors.value, [tier.code]: '' }
  try {
    const saved = await plans.updateTier(args)
    tiers.value = tiers.value.map((row) => (row.code === saved.code ? saved : row))
    toast.success('Plan saved', `${saved.label} is updated for every owner on it.`)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not save this plan.'
    tierErrors.value = { ...tierErrors.value, [tier.code]: message }
    toast.error(`Could not save ${tier.label}`, message)
  } finally {
    savingTier.value = ''
  }
}

const onSaveSettings = async () => {
  if (!settings.value || !draft.value) return
  settingsError.value = ''
  settingErrors.value = validateSettingsDraft(draft.value, {
    slotsUsed: slots.value?.used,
    paidTiers: paidTiers.value.map((tier) => tier.code),
  })
  if (Object.keys(settingErrors.value).length) {
    toast.warning('Check the settings', 'Some values are out of range.')
    return
  }
  const patches = settingsPatches(settings.value, draft.value)
  if (!patches.length) return
  savingSettings.value = true
  let failure: unknown = null
  try {
    await plans.saveSettings(patches)
  } catch (err) {
    failure = err
  }
  // Reload either way: a later section may have failed after earlier ones saved.
  try {
    const [fresh, overview] = await Promise.all([plans.listSettings(), plans.pioneerOverview().catch(() => null)])
    const kept = draft.value
    settings.value = fresh
    if (overview) slots.value = { used: overview.slotsUsed, total: overview.slotsTotal }
    if (failure) draft.value = kept
    else resetSettings()
  } catch {
    // Keep the draft; the error below explains what to do.
  }
  savingSettings.value = false
  if (failure) {
    settingsError.value = failure instanceof Error ? failure.message : 'Could not save these settings.'
    toast.error('Could not save settings', settingsError.value)
  } else {
    toast.success('Settings saved', 'New values apply from now on.')
  }
}

onMounted(() => {
  void admin.load({ silent: true })
  void load()
})
</script>

<style scoped>
.plans-note {
  margin: 0;
  max-width: 68ch;
}

.plans-note a {
  color: var(--kd-primary);
  font-weight: 700;
}

.plan-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.plan-settings h2:not(:first-child) {
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.plan-settings > .admin-meta {
  margin: 0;
}

.plan-settings__grid {
  display: grid;
  gap: 16px;
  align-items: start;
}

.plan-settings__grid .admin-meta {
  margin: 0;
}

.plan-settings .admin-row-actions .admin-error {
  flex-basis: 100%;
}

@media (min-width: 768px) {
  .plan-settings__grid {
    grid-template-columns: 1fr 1fr;
  }

  .plan-settings__grid .admin-span {
    grid-column: 1 / -1;
  }
}
</style>
