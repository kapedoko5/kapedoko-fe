<template>
  <IonPage>
    <IonContent class="counter-content" :scroll-y="true">
      <div class="counter">
        <header class="counter__chrome">
          <div class="counter__bar">
            <button type="button" class="counter__back" aria-label="Back" @click="goBack">
              <ChevronLeft :size="22" :stroke-width="2.25" aria-hidden="true" />
            </button>
            <div class="counter__heading">
              <h1>Cafe counter</h1>
              <p v-if="currentShop">{{ currentShop.shop_name }}</p>
              <p v-else>Stamps and rewards</p>
            </div>
            <button
              v-if="currentShop && shops.length > 1 && !picking"
              type="button"
              class="counter__tool"
              @click="openPicker"
            >
              <Store :size="16" :stroke-width="2.25" aria-hidden="true" />
              Change cafe
            </button>
          </div>
        </header>

        <p class="kd-counter-sr" aria-live="polite">{{ announcement }}</p>

        <div v-if="shopsStatus === 'loading' && !shops.length" class="counter__state" aria-busy="true">
          <LoaderCircle class="kd-counter-spin" :size="22" :stroke-width="2.25" aria-hidden="true" />
          <p>Loading your cafes…</p>
        </div>

        <div v-else-if="shopsStatus === 'error' && !shops.length" class="counter__state">
          <CounterBanner tone="brick" role="alert" title="Couldn’t open the counter" :body="shopsError" />
          <button type="button" class="kd-counter-btn kd-counter-btn--outline" @click="reloadShops()">Try again</button>
        </div>

        <div v-else-if="shopsStatus === 'ready' && !shops.length" class="counter__state">
          <CounterBanner
            tone="note"
            title="You’re not on a cafe counter"
            body="Ask a cafe owner for a staff invite link, then open it while signed in."
          />
          <NuxtLink class="kd-counter-btn kd-counter-btn--outline" to="/app">Back to cafes</NuxtLink>
        </div>

        <CounterShopPicker
          v-else-if="picking || !currentShop"
          ref="pickerEl"
          :shops="shops"
          :selected-id="shopId"
          @pick="pickShop"
        />

        <CounterScanner
          v-else
          :active="scannerActive"
          :disabled="sheet.open"
          @detect="onScanned"
          @type-code="openCodeEntry"
        />
      </div>
    </IonContent>

    <CounterSheet
      :open="sheet.open"
      :labelledby="sheetHeadingId"
      :busy="sheetBusy"
      :focus-key="sheetFocusKey"
      @close="closeSheet"
    >
      <div v-if="sheet.view === 'code'">
        <CounterCodeEntry :heading-id="`${sheetHeadingId}-code`" :busy="lookupBusy" @submit="lookupPayload" />
      </div>

      <section v-else-if="sheet.view === 'looking'" class="counter__looking" :aria-labelledby="sheetHeadingId">
        <LoaderCircle class="kd-counter-spin" :size="22" :stroke-width="2.25" aria-hidden="true" />
        <h2 :id="sheetHeadingId" class="kd-counter-title" tabindex="-1" data-autofocus>Checking the code…</h2>
      </section>

      <section v-else-if="sheet.view === 'problem'" class="counter__problem" :aria-labelledby="sheetHeadingId">
        <h2 :id="sheetHeadingId" class="kd-counter-title" tabindex="-1" data-autofocus>{{ problem.title }}</h2>
        <CounterBanner tone="brick" role="alert" :body="problem.body" />
        <button
          v-if="problem.retry"
          type="button"
          class="kd-counter-btn kd-counter-btn--outline kd-counter-btn--wide"
          @click="lookupPayload(payload)"
        >
          Try again
        </button>
        <button type="button" class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide" @click="scanNext">
          Scan another code
        </button>
        <button type="button" class="kd-counter-btn kd-counter-btn--quiet kd-counter-btn--wide" @click="openCodeEntry">
          Type code instead
        </button>
      </section>

      <div v-else-if="sheet.view === 'card' && cardLookup">
        <CounterCardResult
          v-model:count="stampCount"
          :lookup="cardLookup"
          :now="now"
          :busy="addBusy"
          @add="askAdd"
          @rescan="scanNext"
        />
      </div>

      <div v-else-if="sheet.view === 'stamped' && stampResult">
        <CounterStampSuccess
          :result="stampResult"
          :undone="undoResult"
          :now="now"
          :undo-busy="undoBusy"
          :undo-error="undoError"
          @undo="undo"
          @next="scanNext"
        />
      </div>

      <div v-else-if="sheet.view === 'voucher'">
        <CounterVoucherResult
          :lookup="voucherLookup"
          :redeemed="redeemOk"
          :refused="redeemRefused"
          :now="now"
          :busy="redeemBusy"
          @redeem="askRedeem"
          @rescan="scanNext"
        />
      </div>
    </CounterSheet>

    <CounterConfirmDialog
      :open="confirm.open"
      :title="confirm.title"
      :delta="confirm.delta"
      :message="confirm.message"
      :confirm-label="confirm.label"
      :busy-label="confirm.kind === 'add' ? 'Adding…' : 'Redeeming…'"
      :busy="addBusy || redeemBusy"
      :error="confirm.error"
      @confirm="onConfirm"
      @cancel="cancelConfirm"
    />
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewDidLeave, onIonViewWillEnter, useIonRouter } from '@ionic/vue'
import { ChevronLeft, LoaderCircle, Store } from 'lucide-vue-next'
import CounterBanner from '~/components/counter/CounterBanner.vue'
import CounterCardResult from '~/components/counter/CounterCardResult.vue'
import CounterCodeEntry from '~/components/counter/CounterCodeEntry.vue'
import CounterConfirmDialog from '~/components/counter/CounterConfirmDialog.vue'
import CounterScanner from '~/components/counter/CounterScanner.vue'
import CounterSheet from '~/components/counter/CounterSheet.vue'
import CounterShopPicker from '~/components/counter/CounterShopPicker.vue'
import CounterStampSuccess from '~/components/counter/CounterStampSuccess.vue'
import CounterVoucherResult from '~/components/counter/CounterVoucherResult.vue'
import type {
  CounterCardLookup,
  CounterVoucherLookup,
  LoyaltyRedeemRefused,
  LoyaltyRedeemSuccess,
  LoyaltyStampResult,
} from '~/types/loyalty'
import {
  addStampsLabel,
  cardReasonCopy,
  cardReasonTitle,
  classifyCounterPayload,
  confirmAddDelta,
  confirmAddTitle,
  counterPayloadProblem,
  isCounterNetworkError,
  pickCounterShop,
  rewardsUnlockedByAdd,
  stampSuccessTitle,
  voucherReasonTitle,
} from '~/utils/counter'

definePageMeta({
  middleware: ['counter'],
})

useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
useAppTabBar('hide')

type SheetView = 'code' | 'looking' | 'problem' | 'card' | 'stamped' | 'voucher'

const ionRouter = useIonRouter()
const {
  shops,
  shopsStatus,
  shopsError,
  loadShops,
  rememberShop,
  rememberedShop,
  lookup,
  addStamps,
  clearPendingStamp,
  undoStamps,
  redeemVoucher,
} = useCounter()

const shopId = ref<string | null>(null)
const picking = ref(false)
const pageVisible = ref(true)
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

const sheet = reactive<{ open: boolean; view: SheetView }>({ open: false, view: 'code' })
const sheetHeadingId = `kd-counter-sheet-${useId()}`
const payload = ref('')
const problem = reactive({ title: '', body: '', retry: false })
const announcement = ref('')

const cardLookup = ref<CounterCardLookup | null>(null)
const voucherLookup = ref<CounterVoucherLookup | null>(null)
const stampCount = ref(1)
const stampResult = ref<LoyaltyStampResult | null>(null)
const undoResult = ref<LoyaltyStampResult | null>(null)
const redeemOk = ref<LoyaltyRedeemSuccess | null>(null)
const redeemRefused = ref<LoyaltyRedeemRefused | null>(null)

const lookupBusy = ref(false)
const addBusy = ref(false)
const undoBusy = ref(false)
const undoError = ref('')
const redeemBusy = ref(false)

const confirm = reactive({
  open: false,
  kind: 'add' as 'add' | 'redeem',
  title: '',
  delta: '',
  message: '',
  label: '',
  error: '',
})

const currentShop = computed(() => shops.value.find((shop) => shop.shop_id === shopId.value) ?? null)
/** New key → the sheet moves focus to the new heading (result, success, undone, redeemed). */
const sheetFocusKey = computed(() => [
  sheet.view,
  redeemOk.value ? 'redeemed' : '',
  redeemRefused.value ? 'refused' : '',
  undoResult.value ? 'undone' : '',
].join(':'))
const sheetBusy = computed(() => lookupBusy.value || addBusy.value || undoBusy.value || redeemBusy.value)
const scannerActive = computed(() => pageVisible.value && !sheet.open && !confirm.open && !picking.value)

// --- Cafe ---

const settleShop = async () => {
  if (!shops.value.length) return
  if (shopId.value && shops.value.some((shop) => shop.shop_id === shopId.value)) return
  shopId.value = pickCounterShop(shops.value, await rememberedShop())
  picking.value = !shopId.value
}

const reloadShops = async (force = true) => {
  try {
    await loadShops({ force })
  } catch {
    /* shopsError shows */
  }
  await settleShop()
}

const pickShop = async (id: string) => {
  shopId.value = id
  picking.value = false
  await rememberShop(id)
  const shop = shops.value.find((s) => s.shop_id === id)
  announcement.value = shop ? `Counter set to ${shop.shop_name}.` : ''
}

const openPicker = () => {
  picking.value = true
}

// --- Sheet ---

const resetResult = () => {
  cardLookup.value = null
  voucherLookup.value = null
  stampResult.value = null
  undoResult.value = null
  redeemOk.value = null
  redeemRefused.value = null
  undoError.value = ''
  confirm.error = ''
  stampCount.value = 1
}

const showProblem = (title: string, body: string, retry = false) => {
  problem.title = title
  problem.body = body
  problem.retry = retry
  sheet.view = 'problem'
  sheet.open = true
  announcement.value = `${title}. ${body}`
}

const closeSheet = () => {
  if (sheetBusy.value) return
  sheet.open = false
  confirm.open = false
  clearPendingStamp()
}

const scanNext = () => {
  closeSheet()
  resetResult()
}

const openCodeEntry = () => {
  resetResult()
  sheet.view = 'code'
  sheet.open = true
}

const lookupPayload = async (value: string) => {
  const shop = shopId.value
  if (!shop || !value) return
  payload.value = value
  resetResult()
  clearPendingStamp()
  lookupBusy.value = true
  sheet.view = 'looking'
  sheet.open = true
  try {
    const result = await lookup(value, shop)
    now.value = Date.now()
    // Unknown code, or another cafe's card or voucher (the server answers the same).
    if (result.kind === 'unknown') {
      showProblem(cardReasonTitle('not_found'), cardReasonCopy('not_found'))
      return
    }
    if (result.kind === 'card') {
      const card = result as CounterCardLookup
      cardLookup.value = card
      stampCount.value = 1
      sheet.view = 'card'
      announcement.value = card.ok
        ? `${card.customer_name}, ${card.card.name}, ${card.stamps} of ${card.card.total_stamps} stamps.`
        : `${cardReasonTitle(card.reason ?? 'not_found')}.`
      return
    }
    const voucher = result as CounterVoucherLookup
    voucherLookup.value = voucher
    sheet.view = 'voucher'
    announcement.value = voucher.ok
      ? `Reward voucher: ${voucher.title} for ${voucher.customer_name}.`
      : `${voucherReasonTitle(voucher.reason ?? 'expired')}.`
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read that code.'
    showProblem('Couldn’t check that code', message, true)
  } finally {
    lookupBusy.value = false
  }
}

const onScanned = (raw: string) => {
  const classified = classifyCounterPayload(raw)
  if (classified.kind !== 'loyalty') {
    showProblem('Not a KapeDoko code', counterPayloadProblem(classified) ?? '')
    return
  }
  void lookupPayload(classified.payload)
}

// --- Add stamps ---

const askAdd = (count: number) => {
  const card = cardLookup.value
  if (!card) return
  const crossed = card.next_reward ? rewardsUnlockedByAdd([card.next_reward], card.stamps, count) : []
  confirm.kind = 'add'
  confirm.title = confirmAddTitle(count, card.customer_name, card.card.name)
  confirm.delta = confirmAddDelta(card.stamps, count, card.card.total_stamps)
  confirm.message = crossed.length ? `This unlocks ${crossed.map((r) => r.title).join(', ')}.` : ''
  confirm.label = addStampsLabel(count)
  confirm.error = ''
  confirm.open = true
}

const runAdd = async () => {
  const card = cardLookup.value
  const shop = shopId.value
  if (!card || !shop || addBusy.value) return
  addBusy.value = true
  confirm.error = ''
  try {
    const result = await addStamps(payload.value, shop, stampCount.value)
    now.value = Date.now()
    stampResult.value = result
    undoResult.value = null
    confirm.open = false
    sheet.view = 'stamped'
    announcement.value = `${stampSuccessTitle(result)}.${result.unlocked.length ? ` ${result.unlocked.length} reward unlocked.` : ''}`
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not add stamps.'
    // Same key on retry; a network blip may have landed the first try.
    confirm.error = isCounterNetworkError(err) || /No connection/.test(message)
      ? `${message} Trying again won’t add stamps twice.`
      : message
  } finally {
    addBusy.value = false
  }
}

const undo = async () => {
  const result = stampResult.value
  if (!result || undoBusy.value) return
  undoBusy.value = true
  undoError.value = ''
  try {
    undoResult.value = await undoStamps(result.event_id)
    announcement.value = `Undid ${result.delta} stamps for ${result.customer_name}.`
  } catch (err) {
    undoError.value = err instanceof Error ? err.message : 'Could not undo.'
  } finally {
    undoBusy.value = false
  }
}

// --- Redeem ---

const askRedeem = () => {
  const voucher = voucherLookup.value
  if (!voucher) return
  confirm.kind = 'redeem'
  confirm.title = `Redeem ${voucher.title} for ${voucher.customer_name}?`
  confirm.delta = ''
  confirm.message = 'A voucher works once. Hand over the reward after you confirm.'
  confirm.label = 'Redeem'
  confirm.error = ''
  confirm.open = true
}

const runRedeem = async () => {
  const shop = shopId.value
  if (!shop || redeemBusy.value) return
  redeemBusy.value = true
  confirm.error = ''
  try {
    const result = await redeemVoucher(payload.value, shop)
    now.value = Date.now()
    confirm.open = false
    if (result.ok) {
      redeemOk.value = result
      announcement.value = `Redeemed ${result.title}. Hand over the reward.`
    } else {
      redeemRefused.value = result
      announcement.value = `${voucherReasonTitle(result.reason)}.`
    }
  } catch (err) {
    confirm.error = err instanceof Error ? err.message : 'Could not redeem.'
  } finally {
    redeemBusy.value = false
  }
}

const onConfirm = () => {
  if (confirm.kind === 'add') void runAdd()
  else void runRedeem()
}

const cancelConfirm = () => {
  if (addBusy.value || redeemBusy.value) return
  confirm.open = false
  confirm.error = ''
}

// --- Navigation ---

const goBack = async () => {
  if (picking.value && currentShop.value) {
    picking.value = false
    return
  }
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await navigateTo('/app/profile')
}

onIonViewWillEnter(() => {
  pageVisible.value = true
  void reloadShops(false)
})

onIonViewDidLeave(() => {
  pageVisible.value = false
  sheet.open = false
  confirm.open = false
})

watch(shops, () => {
  void settleShop()
}, { immediate: true })

// Tick every second only while an Undo countdown is on screen; otherwise each 30s.
watch(() => sheet.view === 'stamped' && sheet.open, (fast) => {
  if (clock) clearInterval(clock)
  clock = setInterval(() => {
    now.value = Date.now()
  }, fast ? 1000 : 30_000)
}, { immediate: true })

onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
})
</script>

<style src="~/components/counter/counter.css"></style>

<style scoped>
.counter-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.counter {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100%;
  width: min(100%, var(--kd-readable-max));
  margin-inline: auto;
  padding: 0 20px max(20px, calc(env(safe-area-inset-bottom) + 16px));
  background: #f2f2f2;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.counter__chrome {
  position: sticky;
  top: 0;
  z-index: 2;
  margin: 0 -20px;
  padding: max(2.75rem, calc(env(safe-area-inset-top) + 16px)) 20px 14px;
  background: #f2f2f2;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.counter__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
}

.counter__back {
  display: grid;
  flex: 0 0 44px;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-left: -12px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.counter__back:focus-visible,
.counter__tool:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.counter__heading {
  flex: 1;
  min-width: 0;
}

.counter__heading h1 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.counter__heading p {
  overflow: hidden;
  margin: 4px 0 0;
  font-size: 0.75rem;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.counter__tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.counter__state {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  padding-top: 16px;
}

.counter__state > p {
  margin: 0;
  font-size: 0.85rem;
}

.counter__state[aria-busy='true'] {
  align-items: center;
  padding-top: 48px;
}

.counter__looking {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 120px;
}

.counter__problem {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
