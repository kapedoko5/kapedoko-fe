<template>
  <article
    class="kd-voucher"
    :class="[`is-${state}`, { 'is-revealed': revealed }]"
    :style="{ '--kd-voucher-accent': accent }"
    :aria-labelledby="`${uid}-title`"
  >
    <div class="kd-voucher__stub">
      <span class="kd-voucher__at" aria-hidden="true">{{ voucher.at_stamp }}</span>
      <div class="kd-voucher__copy">
        <p class="kd-voucher__eyebrow">
          {{ state === 'ready' ? 'Reward ready' : 'Reward' }}<template v-if="cardName"> · {{ cardName }}</template>
        </p>
        <h4 :id="`${uid}-title`" class="kd-voucher__title">{{ voucher.title }}</h4>
        <p class="kd-voucher__status">
          <span v-if="state !== 'ready'" class="kd-voucher__pill">{{ stateWord }}</span>
          {{ statusLine }}
        </p>
      </div>
      <button
        v-if="state === 'ready'"
        type="button"
        class="kd-voucher__reveal"
        :aria-expanded="revealed"
        :aria-controls="`${uid}-body`"
        @click="revealed = !revealed"
      >
        {{ revealed ? 'Hide voucher' : 'Reveal voucher' }}
      </button>
    </div>

    <div v-if="state === 'ready'" class="kd-voucher__perf" aria-hidden="true" />

    <Transition name="kd-voucher-tear">
      <div v-if="state === 'ready' && revealed" :id="`${uid}-body`" class="kd-voucher__body">
        <p v-if="voucher.details" class="kd-voucher__details">{{ voucher.details }}</p>
        <LoyaltyQr
          v-if="voucher.token"
          :value="encodeLoyaltyVoucherQr(voucher.token)"
          :short-code="voucher.short_code"
          :kind="`Voucher QR for ${voucher.title}`"
          :size="152"
        />
        <p class="kd-voucher__hint">
          Show this at the counter. It works once{{ expiry ? `, until ${expiry}` : '' }}.
        </p>
      </div>
    </Transition>
  </article>
</template>

<script lang="ts" setup>
import LoyaltyQr from '~/components/loyalty/LoyaltyQr.vue'
import type { LoyaltyWalletVoucher } from '~/types/loyalty'
import { parseCafeThemeHex } from '~/utils/cafe-theme'
import { formatWalletDate, voucherStatusLine, voucherTicketState } from '~/utils/loyalty-customer'
import { encodeLoyaltyVoucherQr } from '~/utils/loyalty-qr'

/**
 * One unlocked reward as a ticket. "Reveal voucher" tears the stub open to show
 * the voucher QR, short code and expiry. Redeemed / expired tickets are greyed
 * and never show a QR.
 */
const props = defineProps<{
  voucher: LoyaltyWalletVoucher
  cardName?: string | null
  accentHex?: string | null
}>()

const uid = `kd-voucher-${useId()}`
const revealed = ref(false)
const now = ref(new Date())

const state = computed(() => voucherTicketState(props.voucher, now.value))
const statusLine = computed(() => voucherStatusLine(props.voucher, now.value))
const expiry = computed(() => formatWalletDate(props.voucher.expires_at))
const accent = computed(() => parseCafeThemeHex(props.accentHex ?? '') ?? '#D9793B')
const stateWord = computed(() => {
  if (state.value === 'redeemed') return 'Used'
  if (state.value === 'expired') return 'Expired'
  if (state.value === 'void') return 'Void'
  return ''
})

watch(state, (next) => {
  if (next !== 'ready') revealed.value = false
})

let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  clock = setInterval(() => {
    now.value = new Date()
  }, 60_000)
})
onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
})
</script>

<style scoped>
.kd-voucher {
  position: relative;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-voucher__stub {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  grid-template-areas:
    'at copy'
    'action action';
  align-items: center;
  gap: 10px 12px;
  padding: 12px 14px;
  transform-origin: 0 100%;
}

@media (min-width: 420px) {
  .kd-voucher__stub {
    grid-template-columns: 40px minmax(0, 1fr) auto;
    grid-template-areas: 'at copy action';
  }
}

.kd-voucher__at {
  grid-area: at;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  box-sizing: border-box;
  border: 2px solid var(--kd-ink);
  border-radius: 50%;
  background: var(--kd-voucher-accent);
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kd-voucher__copy {
  grid-area: copy;
  min-width: 0;
}

.kd-voucher__eyebrow,
.kd-voucher__title,
.kd-voucher__status,
.kd-voucher__details,
.kd-voucher__hint {
  margin: 0;
}

.kd-voucher__eyebrow {
  overflow: hidden;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kd-voucher__title {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.kd-voucher__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
  font-size: 0.75rem;
  line-height: 1.3;
}

.kd-voucher__pill {
  display: inline-flex;
  align-items: center;
  min-height: 20px;
  padding: 0 8px;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 700;
}

.kd-voucher__reveal {
  grid-area: action;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--kd-ink);
  border-radius: 16px;
  background: var(--kd-accent, #d9793b);
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kd-voucher.is-revealed .kd-voucher__reveal {
  background: transparent;
}

.kd-voucher__reveal:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-voucher__perf {
  position: relative;
  margin: 0 14px;
  border-top: 2px dashed color-mix(in srgb, var(--kd-ink) 30%, transparent);
}

/* Notches where the ticket tears. */
.kd-voucher__perf::before,
.kd-voucher__perf::after {
  content: '';
  position: absolute;
  top: -10px;
  width: 18px;
  height: 18px;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 50%;
  background: #f2f2f2;
}

.kd-voucher__perf::before {
  left: -24px;
  clip-path: inset(0 0 0 50%);
}

.kd-voucher__perf::after {
  right: -24px;
  clip-path: inset(0 50% 0 0);
}

.kd-voucher__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 14px 14px 16px;
  text-align: center;
}

.kd-voucher__details {
  font-size: 0.8125rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.kd-voucher__hint {
  font-size: 0.75rem;
  line-height: 1.35;
}

/* Used / expired: greyed, no QR. Text stays at AA contrast. */
.kd-voucher.is-redeemed,
.kd-voucher.is-expired,
.kd-voucher.is-void {
  border-style: dashed;
  background: #ecebe8;
  color: color-mix(in srgb, var(--kd-ink) 80%, #ecebe8);
}

.kd-voucher.is-redeemed .kd-voucher__at,
.kd-voucher.is-expired .kd-voucher__at,
.kd-voucher.is-void .kd-voucher__at {
  border-color: color-mix(in srgb, var(--kd-ink) 45%, transparent);
  background: transparent;
  color: inherit;
}

/* Tear open: the stub rips up a touch and the voucher unrolls below it. */
.kd-voucher.is-revealed .kd-voucher__stub {
  animation: kd-voucher-rip 420ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.kd-voucher.is-revealed .kd-voucher__perf {
  border-top-style: solid;
  border-top-width: 1px;
}

@keyframes kd-voucher-rip {
  0% { transform: none; }
  35% { transform: translateY(-3px) rotate(-1.4deg); }
  100% { transform: none; }
}

.kd-voucher-tear-enter-active {
  transition: clip-path 460ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease;
}

.kd-voucher-tear-leave-active {
  transition: clip-path 220ms ease-in, opacity 160ms ease;
}

.kd-voucher-tear-enter-from,
.kd-voucher-tear-leave-to {
  clip-path: polygon(0 0, 100% 0, 100% 0, 92% 0, 84% 0, 76% 0, 68% 0, 60% 0, 52% 0, 44% 0, 36% 0, 28% 0, 20% 0, 12% 0, 4% 0, 0 0);
  opacity: 0;
}

.kd-voucher-tear-enter-to,
.kd-voucher-tear-leave-from {
  clip-path: polygon(0 0, 100% 0, 100% 100%, 92% 97%, 84% 100%, 76% 97%, 68% 100%, 60% 97%, 52% 100%, 44% 97%, 36% 100%, 28% 97%, 20% 100%, 12% 97%, 4% 100%, 0 97%);
}

@media (prefers-reduced-motion: reduce) {
  .kd-voucher.is-revealed .kd-voucher__stub {
    animation: none;
  }

  .kd-voucher-tear-enter-active,
  .kd-voucher-tear-leave-active {
    transition: opacity 150ms ease;
  }

  .kd-voucher-tear-enter-from,
  .kd-voucher-tear-leave-to,
  .kd-voucher-tear-enter-to,
  .kd-voucher-tear-leave-from {
    clip-path: none;
  }
}
</style>
