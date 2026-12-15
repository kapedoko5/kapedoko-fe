<template>
  <IonPage>
    <OwnerShell
      title="Choose stamp cards"
      lede="When a plan ends, pick which stamp cards keep running. Paused cards keep their stamps and rewards."
      :status="pageStatus"
      :error="pageError"
      :claim-count="waitingClaims.length"
    >
      <div class="owner-downgrade">
        <div v-if="cafes.length === 0 && downgradeStatus === 'ready'" class="owner-empty owner-empty--actions">
          <span>Nothing to choose right now. Every stamp card fits your plan.</span>
          <NuxtLink class="owner-btn owner-btn--ghost" :to="OWNER_PLAN_PATH" @click="goOwner($event, OWNER_PLAN_PATH)">
            Back to your plan
          </NuxtLink>
        </div>

        <section
          v-for="view in views"
          :key="view.cafe.shopId"
          class="owner-downgrade__panel"
          :aria-labelledby="`owner-downgrade-${view.cafe.shopId}`"
        >
          <div class="owner-downgrade__head">
            <h2 :id="`owner-downgrade-${view.cafe.shopId}`">{{ view.cafe.name }}</h2>
            <span class="owner-downgrade__tier">
              {{ view.cafe.inGrace ? `${view.cafe.currentTierLabel} to ${view.cafe.targetTierLabel}` : view.cafe.targetTierLabel }}
            </span>
            <p class="admin-status" :class="`admin-status--${cafeDowngradeStateTone(view.cafe)}`">
              {{ cafeDowngradeStateLabel(view.cafe) }}
            </p>
          </div>

          <p v-if="view.when" class="owner-downgrade__when">{{ view.when }}</p>

          <div class="owner-downgrade__note" :class="{ 'is-now': !view.cafe.inGrace }" role="note">
            <TriangleAlert v-if="!view.cafe.inGrace" :size="16" :stroke-width="2.25" aria-hidden="true" />
            <Info v-else :size="16" :stroke-width="2.25" aria-hidden="true" />
            <span>{{ pickerIntroText(view.cafe) }}</span>
          </div>

          <div class="owner-downgrade__limit">
            <p class="owner-downgrade__strong">{{ keepLimitText(view.cafe.stampCards.limit) }}</p>
            <p class="owner-downgrade__count" aria-live="polite">
              {{ selectionCountText(view.selected.length, view.cafe.stampCards.limit) }}
            </p>
          </div>
          <p class="owner-downgrade__muted">{{ defaultKeepText(view.cafe) }}</p>
          <p v-if="view.cafe.stampCards.chosenIds.length === 0" class="owner-downgrade__muted">
            No choice saved yet. The newest cards are picked below to start.
          </p>

          <fieldset class="owner-downgrade__fieldset">
            <legend class="sr-only">Stamp cards to keep at {{ view.cafe.name }}</legend>
            <ul class="owner-downgrade__cards">
              <li v-for="row in view.rows" :key="row.card.id">
                <label
                  class="owner-downgrade__card"
                  :class="{ 'is-selected': row.selected, 'is-disabled': row.disabled }"
                >
                  <input
                    type="checkbox"
                    class="owner-downgrade__check"
                    :checked="row.selected"
                    :disabled="row.disabled"
                    :aria-describedby="`owner-downgrade-card-${view.cafe.shopId}-${row.card.id}`"
                    @change="toggle(view.cafe, row.card.id)"
                  />
                  <span class="owner-downgrade__card-body">
                    <span class="owner-downgrade__card-head">
                      <span class="owner-downgrade__card-title">{{ row.card.title }}</span>
                      <span class="admin-status" :class="`admin-status--${downgradeCardStateTone(row.card.state)}`">
                        {{ downgradeCardStateLabel(row.card.state) }}
                      </span>
                    </span>
                    <span :id="`owner-downgrade-card-${view.cafe.shopId}-${row.card.id}`" class="owner-downgrade__card-notes">
                      <span v-if="row.meta" class="owner-downgrade__muted">{{ row.meta }}</span>
                      <span class="owner-downgrade__outcome" :class="row.keep ? 'is-keep' : 'is-pause'">
                        {{ row.keep ? 'Keeps running' : row.card.state === 'inactive' ? 'Stays paused' : 'Will be paused' }}
                        <template v-if="row.isDefault"> · default</template>
                      </span>
                      <span v-if="row.shared" class="owner-downgrade__muted">{{ row.shared }}</span>
                      <span v-if="row.paused" class="owner-downgrade__muted">{{ row.paused }}</span>
                    </span>
                  </span>
                </label>
              </li>
            </ul>
          </fieldset>

          <p v-if="view.atLimit && view.limitText" class="owner-downgrade__muted" role="status">{{ view.limitText }}</p>
          <p v-if="errors[view.cafe.shopId]" class="owner-downgrade__error" role="alert">{{ errors[view.cafe.shopId] }}</p>

          <div class="owner-downgrade__actions">
            <button
              type="button"
              class="owner-btn"
              :disabled="choosing || view.selected.length === 0"
              :aria-busy="(savingId === view.cafe.shopId && savingMode === 'save') || undefined"
              @click="onSave(view.cafe, false)"
            >
              <OwnerBusyLabel :busy="savingId === view.cafe.shopId && savingMode === 'save'">
                {{ savingId === view.cafe.shopId && savingMode === 'save' ? 'Saving…' : view.cafe.inGrace ? 'Save choice' : 'Save and apply now' }}
              </OwnerBusyLabel>
            </button>
            <button
              type="button"
              class="owner-btn owner-btn--ghost"
              :disabled="choosing"
              :aria-busy="(savingId === view.cafe.shopId && savingMode === 'default') || undefined"
              @click="onSave(view.cafe, true)"
            >
              <OwnerBusyLabel :busy="savingId === view.cafe.shopId && savingMode === 'default'">
                {{ savingId === view.cafe.shopId && savingMode === 'default' ? 'Saving…' : 'Use default' }}
              </OwnerBusyLabel>
            </button>
          </div>
          <p class="owner-downgrade__muted">
            {{ view.cafe.inGrace
              ? 'You can change this until grace ends.'
              : 'Saving pauses or restarts cards right away.' }}
          </p>
        </section>

        <p v-if="cafes.length" class="owner-downgrade__muted">
          Need more cards running?
          <NuxtLink :to="OWNER_PLAN_PATH" @click="goOwner($event, OWNER_PLAN_PATH)">
            {{ isNative ? 'See your plan' : 'See plans and upgrade' }}
          </NuxtLink>.
          Upgrading brings paused cards back.
        </p>
      </div>
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { onIonViewWillEnter } from '@ionic/vue'
import { Info, TriangleAlert } from 'lucide-vue-next'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import { settleOwnerIonPages } from '~/utils/owner-nav'
import {
  cafeDowngradeStateLabel,
  cafeDowngradeStateTone,
  cardMetaLine,
  choosableCafes,
  defaultKeepText,
  downgradeCardStateLabel,
  downgradeCardStateTone,
  graceEndText,
  initialSelection,
  isAtLimit,
  keepLimitText,
  limitReachedText,
  pausedCardNote,
  pickerIntroText,
  previewKeepIds,
  saveResultCopy,
  selectionCountText,
  sharedCardNote,
  toggleSelection,
  type CardStampsInfo,
  type DowngradeCafe,
} from '~/utils/plan-downgrade'
import { OWNER_PLAN_PATH } from '~/utils/plan-ui'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const loyalty = useOwnerLoyalty()
const toast = useOwnerToast()
const confirm = useOwnerConfirm()
const { waitingClaims, status, error: deskError, loadDesk } = desk
const { downgrade, downgradeStatus, downgradeError, choosing, loadDowngrade, chooseCards } = useDowngradeStatus()

const isNative = ref(false)
const selections = ref<Record<string, string[]>>({})
const dirty = ref<Record<string, boolean>>({})
const errors = ref<Record<string, string>>({})
const savingId = ref('')
const savingMode = ref<'save' | 'default' | ''>('')
const stampsById = ref<Record<string, CardStampsInfo>>({})

const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  if (status.value !== 'ready') return status.value
  if (downgradeStatus.value === 'idle' || (downgradeStatus.value === 'loading' && !downgrade.value)) return 'loading' as const
  return 'ready' as const
})
const pageError = computed(() => downgradeError.value || deskError.value)

const cafes = computed(() => choosableCafes(downgrade.value))

// Keep each cafe's selection in step with the server until the owner edits it.
watch(cafes, (list) => {
  const next = { ...selections.value }
  for (const cafe of list) {
    if (!dirty.value[cafe.shopId] || !next[cafe.shopId]) next[cafe.shopId] = initialSelection(cafe)
  }
  selections.value = next
}, { immediate: true })

const views = computed(() => {
  const now = new Date()
  return cafes.value.map((cafe) => {
    const selected = selections.value[cafe.shopId] ?? []
    const limit = cafe.stampCards.limit
    const atLimit = isAtLimit(selected, limit)
    const keep = new Set(previewKeepIds(cafe, selected))
    const defaults = new Set(cafe.stampCards.defaultKeepIds)
    return {
      cafe,
      selected,
      atLimit,
      limitText: limitReachedText(limit),
      when: graceEndText(cafe, now),
      rows: cafe.stampCards.cards.map((card) => {
        const isSelected = selected.includes(card.id)
        return {
          card,
          selected: isSelected,
          disabled: !isSelected && (atLimit || choosing.value),
          keep: keep.has(card.id),
          isDefault: defaults.has(card.id),
          meta: cardMetaLine(card, stampsById.value[card.id]),
          shared: sharedCardNote(card),
          paused: pausedCardNote(card),
        }
      }),
    }
  })
})

const toggle = (cafe: DowngradeCafe, id: string) => {
  const result = toggleSelection(selections.value[cafe.shopId] ?? [], id, cafe.stampCards.limit)
  selections.value = { ...selections.value, [cafe.shopId]: result.selected }
  dirty.value = { ...dirty.value, [cafe.shopId]: true }
  errors.value = { ...errors.value, [cafe.shopId]: '' }
}

const onSave = async (cafe: DowngradeCafe, useDefault: boolean) => {
  const ids = useDefault ? [] : [...(selections.value[cafe.shopId] ?? [])]
  if (!cafe.inGrace) {
    const choice = await confirm.ask({
      title: useDefault ? 'Use the default now?' : 'Apply this choice now?',
      message: `${cafe.name} is already on ${cafe.targetTierLabel}, so this applies right away. Cards not kept are paused; their stamps and rewards are kept.`,
      confirmLabel: 'Apply now',
    })
    if (!choice.confirmed) return
  }
  savingId.value = cafe.shopId
  savingMode.value = useDefault ? 'default' : 'save'
  errors.value = { ...errors.value, [cafe.shopId]: '' }
  try {
    const result = await chooseCards(cafe.shopId, ids)
    const updated = result.cafe
    dirty.value = { ...dirty.value, [cafe.shopId]: false }
    if (updated) selections.value = { ...selections.value, [cafe.shopId]: initialSelection(updated) }
    const copy = saveResultCopy({
      appliedNow: result.appliedNow,
      usedDefault: useDefault,
      graceEndsAt: updated?.graceEndsAt ?? cafe.graceEndsAt,
    })
    toast.success(copy.title, copy.message)
    if (result.appliedNow) {
      void desk.reloadPlan()
      void loyalty.loadCards().catch(() => {})
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not save your choice. Try again.'
    errors.value = { ...errors.value, [cafe.shopId]: message }
    toast.error('Could not save your choice', message)
  } finally {
    savingId.value = ''
    savingMode.value = ''
  }
}

const goOwner = (event: MouseEvent, to: string) => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(to).then(() => {
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  })
}

const loadStamps = async () => {
  try {
    const list = await loyalty.loadCards()
    stampsById.value = Object.fromEntries(list.map((card) => [card.id, {
      totalStamps: card.total_stamps,
      holders: card.stats?.holders ?? null,
      stampsGiven: card.stats?.stamps_given ?? null,
    }]))
  } catch {
    // Stamp counts are extra; the picker works without them.
  }
}

const boot = async () => {
  await loadDesk()
  if (desk.access.value !== 'allowed') return
  await Promise.all([loadDowngrade(), loadStamps()])
}

onMounted(() => {
  isNative.value = Capacitor.isNativePlatform()
  void boot()
})

onIonViewWillEnter(() => {
  if (downgradeStatus.value === 'ready') void loadDowngrade({ quiet: true })
})
</script>

<style scoped>
.owner-downgrade {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
}

.owner-downgrade p,
.owner-downgrade h2 {
  margin: 0;
}

.owner-downgrade__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.owner-downgrade__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

.owner-downgrade__head h2 {
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
}

.owner-downgrade__tier {
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
}

.owner-downgrade__when,
.owner-downgrade__strong {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.owner-downgrade__muted {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-downgrade__muted a {
  color: var(--kd-primary);
  font-weight: 700;
}

.owner-downgrade__error {
  color: var(--kd-destructive);
  font-size: 0.7875rem;
  font-weight: 700;
}

.owner-downgrade__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
  border-radius: 16px;
  background: #ffffff;
  font-size: 0.7875rem;
  line-height: 1.35;
}

.owner-downgrade__note.is-now {
  border-color: color-mix(in srgb, var(--kd-accent) 60%, transparent);
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
}

.owner-downgrade__note svg {
  flex: 0 0 auto;
  margin-top: 1px;
}

.owner-downgrade__limit {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.owner-downgrade__count {
  color: var(--kd-primary);
  font-size: 0.85rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.owner-downgrade__fieldset {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.owner-downgrade__cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.owner-downgrade__card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-height: 44px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #ffffff;
  cursor: pointer;
}

.owner-downgrade__card.is-selected {
  border-color: var(--kd-primary);
  box-shadow: inset 0 3px 0 var(--kd-primary);
}

.owner-downgrade__card.is-disabled {
  cursor: not-allowed;
  opacity: 0.72;
}

.owner-downgrade__card:focus-within {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.owner-downgrade__check {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  margin: 2px 0 0;
  accent-color: var(--kd-primary);
}

.owner-downgrade__card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.owner-downgrade__card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

.owner-downgrade__card-head .admin-status {
  margin: 0;
}

.owner-downgrade__card-title {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.owner-downgrade__card-notes {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.owner-downgrade__outcome {
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-downgrade__outcome.is-keep {
  color: var(--kd-primary);
}

.owner-downgrade__outcome.is-pause {
  color: var(--kd-destructive);
}

.owner-downgrade__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
}

:root.is-android .owner-downgrade__card {
  min-height: 48px;
}
</style>
