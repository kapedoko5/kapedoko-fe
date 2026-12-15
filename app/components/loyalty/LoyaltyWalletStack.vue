<template>
  <div
    ref="stackEl"
    class="kd-wallet"
    :class="{ 'is-open': Boolean(openItem), 'is-measured': measured, 'is-reduced': reduced }"
    :style="{ height: `${stackHeight}px` }"
    @keydown.esc="openItem && close(true)"
  >
    <p class="kd-wallet__sr" aria-live="polite">{{ announcement }}</p>

    <template v-for="(item, index) in items" :key="item.enrollment.id">
      <div
        :ref="(el) => setCardEl(item.enrollment.id, el)"
        class="kd-wallet__card"
        :class="{
          'is-open': openId === item.enrollment.id,
          'is-pile': Boolean(openItem) && openId !== item.enrollment.id,
        }"
        :style="{ zIndex: openId === item.enrollment.id ? items.length + 2 : index + 1 }"
      >
        <div
          :ref="(el) => setFlipperEl(item.enrollment.id, el)"
          class="kd-wallet__flipper"
          :class="{ 'is-flipped': openId === item.enrollment.id && flipped }"
        >
          <div
            class="kd-wallet__side kd-wallet__side--front"
            :inert="(openId === item.enrollment.id && flipped) || undefined"
          >
            <div
              class="kd-wallet__face"
              :class="{ 'is-strip': openId !== item.enrollment.id, 'has-logo': Boolean(views[item.enrollment.id]!.cafeLogoKey) }"
              :style="{ color: views[item.enrollment.id]!.textHex }"
              aria-hidden="true"
            >
              <LoyaltyCardFace :card="views[item.enrollment.id]!" />
              <span v-if="openId !== item.enrollment.id" class="kd-wallet__strip">
                <strong>{{ item.card.name }}</strong>
                <span v-if="views[item.enrollment.id]!.cafeName">{{ views[item.enrollment.id]!.cafeName }}</span>
              </span>
              <span
                v-if="punches[item.enrollment.id]"
                :key="`punch-${punchKey}`"
                class="kd-wallet__punch"
              >+{{ punches[item.enrollment.id] }}</span>
            </div>
            <button
              type="button"
              class="kd-wallet__hit"
              :aria-expanded="openId === item.enrollment.id"
              :aria-label="cardButtonLabel(item)"
              @click="onCardClick(item)"
              @pointerdown="onPointerDown($event, item)"
              @pointerup="onPointerUp($event, item)"
              @pointercancel="swipeStart = null"
            />
          </div>
          <div
            v-if="openId === item.enrollment.id"
            :ref="(el) => setBackEl(el)"
            class="kd-wallet__side kd-wallet__side--back"
            :aria-hidden="flipped ? undefined : 'true'"
            :inert="!flipped || undefined"
          >
            <LoyaltyCardBack :card="views[item.enrollment.id]!" :fixed-ratio="false">
              <template #qr>
                <div v-if="item.card.state === 'inactive'" class="kd-wallet__qr">
                  <p class="kd-wallet__qr-hint">This card is paused by the cafe. Your stamps are kept, but it can’t take new stamps for now.</p>
                </div>
                <div v-else class="kd-wallet__qr">
                  <LoyaltyQr
                    :value="encodeLoyaltyCardQr(item.enrollment.qr_token)"
                    :short-code="item.enrollment.short_code"
                    :kind="`Stamp card QR for ${item.card.name}`"
                  />
                  <p class="kd-wallet__qr-hint">Show this at the counter. Turn your screen brightness up if it won’t scan.</p>
                </div>
              </template>
            </LoyaltyCardBack>
          </div>
        </div>
      </div>

      <section
        v-if="openId === item.enrollment.id"
        ref="detailsEl"
        class="kd-wallet__details"
        :style="{ top: `${visibleCardHeight + 12}px`, zIndex: items.length + 1 }"
        :aria-label="`${item.card.name} actions and rewards`"
      >
        <div class="kd-wallet__controls">
          <button
            type="button"
            class="kd-wallet__btn kd-wallet__btn--primary"
            :aria-pressed="flipped"
            @click="flipped = !flipped"
          >
            <RotateCcw :size="16" :stroke-width="2.25" aria-hidden="true" />
            {{ flipped ? 'Show front' : 'Show back' }}
          </button>
          <button type="button" class="kd-wallet__btn" @click="close(true)">
            <ChevronDown :size="16" :stroke-width="2.25" aria-hidden="true" />
            All cards
          </button>
        </div>

        <p class="kd-wallet__progress">
          <strong>{{ stampProgressLabel(item.enrollment.stamps, item.card.total_stamps) }}</strong> stamps<template v-if="nextFor(item)"> · next: {{ nextFor(item)!.title }} at {{ nextFor(item)!.at_stamp }}</template>
        </p>

        <div v-if="vouchersFor(item).length" class="kd-wallet__vouchers">
          <h3 class="kd-wallet__vouchers-title">Rewards</h3>
          <LoyaltyVoucherTicket
            v-for="voucher in vouchersFor(item)"
            :key="voucher.id"
            :voucher="voucher"
            :card-name="item.card.name"
            :accent-hex="item.card.accent_hex"
          />
        </div>

        <div class="kd-wallet__remove">
          <template v-if="confirmRemove">
            <p :id="`kd-wallet-remove-${item.enrollment.id}`">
              Remove {{ item.card.name }} from your wallet? Your stamps are kept, and adding it again from the cafe brings it back.
            </p>
            <div class="kd-wallet__controls">
              <button
                type="button"
                class="kd-wallet__btn kd-wallet__btn--danger"
                :aria-describedby="`kd-wallet-remove-${item.enrollment.id}`"
                :disabled="removing"
                @click="remove(item)"
              >
                {{ removing ? 'Removing…' : 'Remove card' }}
              </button>
              <button type="button" class="kd-wallet__btn" @click="confirmRemove = false">Keep it</button>
            </div>
          </template>
          <button v-else type="button" class="kd-wallet__text" @click="confirmRemove = true">
            Remove from wallet
          </button>
          <p v-if="removeError" class="kd-wallet__error" role="alert">{{ removeError }}</p>
        </div>
      </section>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { ChevronDown, RotateCcw } from 'lucide-vue-next'
import { animate } from 'motion'
import type { ComponentPublicInstance } from 'vue'
import LoyaltyCardBack from '~/components/loyalty/LoyaltyCardBack.vue'
import LoyaltyCardFace from '~/components/loyalty/LoyaltyCardFace.vue'
import LoyaltyQr from '~/components/loyalty/LoyaltyQr.vue'
import LoyaltyVoucherTicket from '~/components/loyalty/LoyaltyVoucherTicket.vue'
import type { LoyaltyWalletItem } from '~/types/loyalty'
import { nextReward } from '~/utils/loyalty-cards'
import { walletCardView, walletCardVouchers, walletOpenOffsets } from '~/utils/loyalty-customer'
import type { LoyaltyCardView } from '~/utils/loyalty-face'
import { encodeLoyaltyCardQr } from '~/utils/loyalty-qr'
import { stampProgressLabel, walletOpenLayout, walletStackLayout } from '~/utils/loyalty-wallet'

/**
 * Apple-Wallet-style stack. Closed: each card shows a ~56px strip. Tapping a card
 * lifts it to the top (motion springs) and the rest drop into a pile at the bottom;
 * tapping the open card (or "Show back") flips it to the QR. Swipe down, Escape, or
 * tapping the pile returns to the stack. Reduced motion: no slide or 3D, a 150ms
 * crossfade instead. Depth is flat print: 1px ink borders and offsets, no shadows.
 */
const props = withDefaults(defineProps<{
  /** Cards in the stack, top first. */
  items: LoyaltyWalletItem[]
  /** Every wallet copy, so earlier cycles' vouchers show with their card. */
  allItems?: LoyaltyWalletItem[]
  /** New stamps per enrollment from the latest refetch. */
  gains?: Record<string, number>
  /** Changes on every refetch that found new stamps. */
  gainsAt?: number
  /** Hides a card from the wallet; rejects with a readable Error on failure. */
  archive?: (enrollmentId: string) => Promise<void>
}>(), {
  allItems: undefined,
  gains: () => ({}),
  gainsAt: 0,
  archive: undefined,
})

const SPRING = { type: 'spring', stiffness: 380, damping: 34, mass: 0.9 } as const
const SWIPE_CLOSE_PX = 56

const stackEl = ref<HTMLElement | null>(null)
const detailsEl = ref<HTMLElement | HTMLElement[] | null>(null)
const cardEls = new Map<string, HTMLElement>()
const flipperEls = new Map<string, HTMLElement>()
const backEl = ref<HTMLElement | null>(null)

const openId = ref<string | null>(null)
const flipped = ref(false)
const width = ref(343)
const viewportHeight = ref(640)
const detailsHeight = ref(0)
const backHeight = ref(0)
const measured = ref(false)
const reduced = ref(false)
const confirmRemove = ref(false)
const removing = ref(false)
const removeError = ref('')
const announcement = ref('')
const punches = ref<Record<string, number>>({})
const punchKey = ref(0)
let swipeStart: { id: string; y: number } | null = null
let suppressClick = false
const placed = new Map<string, number>()

const setCardEl = (id: string, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) cardEls.set(id, el)
  else cardEls.delete(id)
}
const setFlipperEl = (id: string, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) flipperEls.set(id, el)
  else flipperEls.delete(id)
}
const setBackEl = (el: Element | ComponentPublicInstance | null) => {
  backEl.value = el instanceof HTMLElement ? el : null
}

const views = computed<Record<string, LoyaltyCardView>>(() => {
  const out: Record<string, LoyaltyCardView> = {}
  for (const item of props.items) out[item.enrollment.id] = walletCardView(item)
  return out
})

const openIndex = computed(() => props.items.findIndex((item) => item.enrollment.id === openId.value))
const openItem = computed(() => (openIndex.value >= 0 ? props.items[openIndex.value]! : null))

const closedLayout = computed(() => walletStackLayout({
  count: props.items.length,
  viewportHeight: viewportHeight.value,
  cardWidth: width.value,
}))

const visibleCardHeight = computed(() => (
  flipped.value && backHeight.value ? backHeight.value : closedLayout.value.cardHeight
))

const openPlacement = computed(() => {
  if (openIndex.value < 0) return null
  const layout = walletOpenLayout({
    count: props.items.length,
    openIndex: openIndex.value,
    viewportHeight: viewportHeight.value,
    cardWidth: width.value,
  })
  return walletOpenOffsets({
    layoutOffsets: layout.offsets,
    openIndex: openIndex.value,
    minPileTop: visibleCardHeight.value + 12 + detailsHeight.value + 20,
  })
})

const offsets = computed(() => openPlacement.value?.offsets ?? closedLayout.value.offsets)

const stackHeight = computed(() => {
  if (!openPlacement.value) return closedLayout.value.height
  const pileBottom = props.items.length > 1
    ? Math.max(...offsets.value.filter((_, i) => i !== openIndex.value)) + closedLayout.value.cardHeight * 0.35
    : 0
  return Math.max(openPlacement.value.height, pileBottom, visibleCardHeight.value + 12 + detailsHeight.value)
})

const cardButtonLabel = (item: LoyaltyWalletItem) => {
  const view = views.value[item.enrollment.id]
  const parts = [item.card.name]
  if (item.card.event_label) parts.push(item.card.event_label)
  if (view?.cafeName) parts.push(view.cafeName)
  parts.push(`${stampProgressLabel(item.enrollment.stamps, item.card.total_stamps)} stamps`)
  if (openId.value === item.enrollment.id) parts.push(flipped.value ? 'Show front' : 'Show back')
  else if (openItem.value) parts.push('Show all cards')
  return parts.join(', ')
}

const nextFor = (item: LoyaltyWalletItem) => nextReward(item.enrollment.stamps, item.rewards)
const vouchersFor = (item: LoyaltyWalletItem) => walletCardVouchers(props.allItems ?? props.items, item)

const isReduced = () => (
  !import.meta.client || window.matchMedia('(prefers-reduced-motion: reduce)').matches
)

/** Moves every card to its offset: springs normally, a jump plus crossfade under reduced motion. */
const place = (animated: boolean) => {
  const motionOk = animated && !isReduced()
  props.items.forEach((item, index) => {
    const el = cardEls.get(item.enrollment.id)
    if (!el) return
    const to = offsets.value[index] ?? 0
    const from = placed.get(item.enrollment.id)
    placed.set(item.enrollment.id, to)
    if (!motionOk || from === undefined || from === to) {
      el.style.transform = `translateY(${to}px)`
      return
    }
    animate(el, { transform: [`translateY(${from}px)`, `translateY(${to}px)`] }, SPRING)
  })
  if (animated && isReduced() && stackEl.value) {
    animate(stackEl.value, { opacity: [0.35, 1] }, { duration: 0.15, ease: 'easeOut' })
  }
}

const scrollStackIntoView = () => {
  const el = stackEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.top >= 0 && rect.top < window.innerHeight * 0.4) return
  el.scrollIntoView({ block: 'start', behavior: isReduced() ? 'auto' : 'smooth' })
}

const open = (item: LoyaltyWalletItem) => {
  openId.value = item.enrollment.id
  flipped.value = false
  confirmRemove.value = false
  removeError.value = ''
  backHeight.value = 0
  announcement.value = `${item.card.name} opened. ${stampProgressLabel(item.enrollment.stamps, item.card.total_stamps)} stamps.`
  void nextTick(scrollStackIntoView)
}

const close = (restoreFocus = false) => {
  const id = openId.value
  if (!id) return
  openId.value = null
  flipped.value = false
  confirmRemove.value = false
  announcement.value = 'Showing all cards.'
  if (restoreFocus) {
    void nextTick(() => {
      cardEls.get(id)?.querySelector<HTMLButtonElement>('.kd-wallet__hit')?.focus({ preventScroll: true })
    })
  }
}

const onCardClick = (item: LoyaltyWalletItem) => {
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (openId.value === item.enrollment.id) {
    flipped.value = !flipped.value
    return
  }
  if (openItem.value) {
    // Tapping the pile returns to the stack.
    close()
    return
  }
  open(item)
}

const onPointerDown = (event: PointerEvent, item: LoyaltyWalletItem) => {
  if (openId.value !== item.enrollment.id) return
  swipeStart = { id: item.enrollment.id, y: event.clientY }
}

const onPointerUp = (event: PointerEvent, item: LoyaltyWalletItem) => {
  const start = swipeStart
  swipeStart = null
  if (!start || start.id !== item.enrollment.id) return
  if (event.clientY - start.y >= SWIPE_CLOSE_PX) {
    suppressClick = true
    close()
  }
}

const remove = async (item: LoyaltyWalletItem) => {
  removing.value = true
  removeError.value = ''
  try {
    await props.archive?.(item.enrollment.id)
    openId.value = null
    flipped.value = false
    confirmRemove.value = false
    announcement.value = `${item.card.name} removed from your wallet.`
  } catch (err) {
    removeError.value = err instanceof Error ? err.message : 'Could not remove the card. Try again.'
  } finally {
    removing.value = false
  }
}

// --- Measurement ---

let resizeObserver: ResizeObserver | null = null
let stackTop = 0

const measureViewport = () => {
  if (!stackEl.value) return
  width.value = Math.max(200, Math.round(stackEl.value.clientWidth))
  viewportHeight.value = Math.max(360, Math.round(window.innerHeight - stackTop - 24))
}

let observedDetails: HTMLElement | null = null
const observeDetails = () => {
  const el = (Array.isArray(detailsEl.value) ? detailsEl.value[0] : detailsEl.value) ?? null
  if (el === observedDetails) return
  if (observedDetails) resizeObserver?.unobserve(observedDetails)
  observedDetails = el
  if (el) resizeObserver?.observe(el)
  else detailsHeight.value = 0
}

onMounted(() => {
  reduced.value = isReduced()
  if (stackEl.value) stackTop = Math.max(0, stackEl.value.getBoundingClientRect().top)
  measureViewport()
  resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement
      const height = Math.round(target.getBoundingClientRect().height)
      if (target === stackEl.value) {
        width.value = Math.max(200, Math.round(target.clientWidth))
      } else if (target === backEl.value) {
        backHeight.value = height
      } else if (target === observedDetails) {
        detailsHeight.value = height
      }
    }
  })
  if (stackEl.value) resizeObserver.observe(stackEl.value)
  window.addEventListener('resize', measureViewport)
  place(false)
  requestAnimationFrame(() => {
    measured.value = true
  })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  window.removeEventListener('resize', measureViewport)
})

watch(backEl, (el, old) => {
  if (old) resizeObserver?.unobserve(old)
  if (el) resizeObserver?.observe(el)
  else backHeight.value = 0
})

watch(detailsEl, () => {
  void nextTick(observeDetails)
}, { flush: 'post' })

watch(openId, () => {
  void nextTick(observeDetails)
})

// Re-place whenever offsets move: opening, closing, flips, resizes, new cards.
watch(
  () => offsets.value.join(','),
  () => {
    void nextTick(() => place(measured.value))
  },
  { flush: 'post' },
)

watch(
  () => props.items.map((item) => item.enrollment.id).join(','),
  (ids) => {
    if (openId.value && !ids.split(',').includes(openId.value)) close()
    for (const id of [...placed.keys()]) {
      if (!ids.split(',').includes(id)) placed.delete(id)
    }
    void nextTick(() => place(false))
  },
)

// Punch new stamps onto the strip after a refetch.
let punchTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => props.gainsAt,
  (at) => {
    if (!at) return
    const found: Record<string, number> = {}
    const lines: string[] = []
    for (const item of props.items) {
      const gain = props.gains[item.enrollment.id]
      if (!gain) continue
      found[item.enrollment.id] = gain
      lines.push(`${gain} new ${gain === 1 ? 'stamp' : 'stamps'} on ${item.card.name}`)
    }
    if (!lines.length) return
    punches.value = found
    punchKey.value += 1
    announcement.value = `${lines.join('. ')}.`
    if (punchTimer) clearTimeout(punchTimer)
    punchTimer = setTimeout(() => {
      punches.value = {}
    }, 3600)
  },
)

onBeforeUnmount(() => {
  if (punchTimer) clearTimeout(punchTimer)
})

defineExpose({ close })
</script>

<style scoped>
.kd-wallet {
  position: relative;
  width: 100%;
  scroll-margin-top: 120px;
  /* The pile peeks from the bottom; cards below the stack's height never cover what follows. */
  overflow-x: visible;
  overflow-y: clip;
  overflow-clip-margin: 6px;
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-wallet.is-measured:not(.is-reduced) {
  transition: height 420ms cubic-bezier(0.16, 1, 0.3, 1);
}

.kd-wallet__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.kd-wallet__card {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  perspective: 1400px;
  will-change: transform;
  /* The open card's box is as tall as its back; only the visible side takes taps. */
  pointer-events: none;
}

.kd-wallet__flipper {
  position: relative;
  display: grid;
  transform-style: preserve-3d;
  transition: transform 560ms cubic-bezier(0.16, 1, 0.3, 1);
}

.kd-wallet__flipper.is-flipped {
  transform: rotateY(180deg);
}

.kd-wallet__side {
  grid-area: 1 / 1;
  align-self: start;
  position: relative;
  min-width: 0;
  pointer-events: auto;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.kd-wallet__side--back {
  transform: rotateY(180deg);
}

.kd-wallet__flipper:not(.is-flipped) .kd-wallet__side--back,
.kd-wallet__flipper.is-flipped .kd-wallet__side--front {
  pointer-events: none;
}

.kd-wallet__face {
  position: relative;
  container-type: inline-size;
  border-radius: 16px;
  /* A shelf-colored cut line so same-colored cards stay apart (flat print, no shadow). */
  outline: 2px solid #f2f2f2;
}

/* Stacked cards only show their top strip, so name + cafe ride there (Apple Wallet style). */
.kd-wallet__face.is-strip :deep(.kd-loyalty-face__cafe) {
  visibility: hidden;
}

.kd-wallet__strip {
  position: absolute;
  top: clamp(10px, 4.2cqw, 18px);
  left: clamp(12px, 5.5cqw, 22px);
  right: calc(clamp(12px, 5.5cqw, 22px) + 64px);
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  pointer-events: none;
  font-size: clamp(0.6875rem, 3.2cqw, 0.8rem);
  line-height: 1.2;
}

.kd-wallet__face.has-logo .kd-wallet__strip {
  left: calc(clamp(12px, 5.5cqw, 22px) + clamp(24px, 9cqw, 36px) + 8px);
}

.kd-wallet__strip > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kd-wallet__strip strong {
  font-size: clamp(0.875rem, 4.4cqw, 1.05rem);
  font-weight: 700;
  line-height: 1.15;
}

.kd-wallet__hit {
  position: absolute;
  inset: 0;
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  cursor: pointer;
  touch-action: pan-y;
  -webkit-tap-highlight-color: transparent;
}

.kd-wallet__hit:focus-visible {
  outline: 3px solid var(--kd-primary);
  outline-offset: 2px;
}

/* Pile cards only show their top edge; the rest of each face is covered by the next. */
.kd-wallet__card.is-pile .kd-wallet__hit {
  cursor: zoom-out;
}

/* New stamps punch onto the strip over the progress count, then lift away. */
.kd-wallet__punch {
  position: absolute;
  top: 8px;
  right: 10px;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  box-sizing: border-box;
  border: 2px solid var(--kd-ink);
  border-radius: 50%;
  background: var(--kd-accent, #d9793b);
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  animation: kd-wallet-punch 3400ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

@keyframes kd-wallet-punch {
  0% { opacity: 0; transform: scale(1.9) rotate(-18deg); }
  10% { opacity: 1; transform: scale(0.9) rotate(-8deg); }
  16% { transform: scale(1.04) rotate(-6deg); }
  20%, 82% { opacity: 1; transform: scale(1) rotate(-6deg); }
  100% { opacity: 0; transform: scale(1) rotate(-6deg) translateY(-4px); }
}

.kd-wallet__qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}

.kd-wallet__qr-hint {
  max-width: 28ch;
  margin: 0;
  font-size: 0.6875rem;
  line-height: 1.35;
  text-align: center;
  color: color-mix(in srgb, var(--kd-ink) 80%, #faf8f5);
}

/* --- Under the open card --- */

.kd-wallet__details {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
  color: var(--kd-ink);
  animation: kd-wallet-details-in 260ms ease-out both;
}

.kd-wallet.is-measured:not(.is-reduced) .kd-wallet__details {
  transition: top 420ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes kd-wallet-details-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.kd-wallet__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.kd-wallet__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kd-wallet__btn--primary {
  flex: 1 1 auto;
  border-color: var(--kd-ink);
  background: var(--kd-accent, #d9793b);
}

.kd-wallet__btn--danger {
  border-color: var(--kd-destructive);
  background: var(--kd-destructive);
  color: #ffffff;
}

.kd-wallet__btn:disabled {
  cursor: progress;
  opacity: 0.7;
}

.kd-wallet__btn:focus-visible,
.kd-wallet__text:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-wallet__progress {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}

.kd-wallet__vouchers {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.kd-wallet__vouchers-title {
  margin: 4px 0 0;
  font-size: 0.95rem;
  font-weight: 700;
}

.kd-wallet__remove {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
  font-size: 0.75rem;
  line-height: 1.35;
}

.kd-wallet__remove p {
  margin: 0;
}

.kd-wallet__text {
  align-self: flex-start;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.kd-wallet__error {
  color: var(--kd-destructive);
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .kd-wallet__flipper {
    transform: none !important;
    transition: none;
  }

  .kd-wallet__side {
    backface-visibility: visible;
    -webkit-backface-visibility: visible;
    transition: opacity 150ms ease;
  }

  .kd-wallet__side--back {
    transform: none;
  }

  .kd-wallet__flipper:not(.is-flipped) .kd-wallet__side--back,
  .kd-wallet__flipper.is-flipped .kd-wallet__side--front {
    opacity: 0;
    visibility: hidden;
    transition: opacity 150ms ease, visibility 0s linear 150ms;
  }

  .kd-wallet__details {
    animation-duration: 150ms;
  }

  .kd-wallet__punch {
    animation: kd-wallet-punch-fade 3400ms linear forwards;
  }

  @keyframes kd-wallet-punch-fade {
    0% { opacity: 0; transform: rotate(-6deg); }
    5%, 85% { opacity: 1; transform: rotate(-6deg); }
    100% { opacity: 0; transform: rotate(-6deg); }
  }
}
</style>
