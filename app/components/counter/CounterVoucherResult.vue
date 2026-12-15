<template>
  <section class="counter-voucher" :aria-labelledby="headingId">
    <p class="kd-counter-kicker">
      <Ticket :size="14" :stroke-width="2.25" aria-hidden="true" />
      {{ redeemed ? 'Reward redeemed' : 'Reward voucher' }}
    </p>
    <h2 :id="headingId" class="kd-counter-title" tabindex="-1" data-autofocus>
      {{ title }}
    </h2>
    <p v-if="details" class="kd-counter-copy">{{ details }}</p>

    <dl class="counter-voucher__facts">
      <div v-if="customerName">
        <dt>Customer</dt>
        <dd>{{ customerName }}</dd>
      </div>
      <div v-if="cardName">
        <dt>Card</dt>
        <dd>{{ cardName }}</dd>
      </div>
      <div v-if="!redeemed && lookup?.expires_at && lookup.ok">
        <dt>Use by</dt>
        <dd>{{ useBy }}</dd>
      </div>
    </dl>

    <CounterBanner
      v-if="redeemed"
      tone="teal"
      role="status"
      :title="redeemed.replayed ? 'Already redeemed just now' : 'Redeemed. Hand over the reward.'"
      :body="`Marked used ${formatCounterTime(redeemed.redeemed_at, now)} at ${redeemed.shop_name}.`"
    />

    <!-- Owner only: the server adds plan_redemptions just for the cafe's owner. Never blocks. -->
    <CounterBanner
      v-if="redeemed && planNote"
      tone="note"
      :title="planNote.title"
      :body="planNote.body"
    />

    <CounterBanner
      v-else-if="refusal"
      tone="brick"
      role="alert"
      :title="voucherReasonTitle(refusal.reason)"
      :body="voucherReasonCopy(refusal.reason, refusal.ctx, now)"
    />

    <template v-else-if="lookup?.ok">
      <p v-if="error" class="kd-counter-error" role="alert">{{ error }}</p>
      <button
        type="button"
        class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide"
        :disabled="busy"
        @click="emit('redeem')"
      >
        Redeem
      </button>
    </template>

    <button
      type="button"
      class="kd-counter-btn kd-counter-btn--wide"
      :class="redeemed ? 'kd-counter-btn--primary' : 'kd-counter-btn--quiet'"
      :disabled="busy"
      @click="emit('rescan')"
    >
      {{ redeemed ? 'Scan next customer' : 'Scan another code' }}
    </button>
  </section>
</template>

<script lang="ts" setup>
import { Ticket } from 'lucide-vue-next'
import CounterBanner from '~/components/counter/CounterBanner.vue'
import type {
  CounterVoucherLookup,
  CounterVoucherReason,
  LoyaltyRedeemRefused,
  LoyaltyRedeemSuccess,
} from '~/types/loyalty'
import type { VoucherReasonContext } from '~/utils/counter'
import { formatCounterTime, voucherReasonCopy, voucherReasonTitle } from '~/utils/counter'
import { redemptionNote } from '~/utils/plan-ui'

const props = withDefaults(defineProps<{
  lookup: CounterVoucherLookup | null
  /** Set after a successful redeem. */
  redeemed?: LoyaltyRedeemSuccess | null
  /** Set when redeem_loyalty_voucher refused (state changed after lookup). */
  refused?: LoyaltyRedeemRefused | null
  now: number
  busy?: boolean
  error?: string
}>(), {
  redeemed: null,
  refused: null,
  busy: false,
  error: '',
})

const emit = defineEmits<{ redeem: []; rescan: [] }>()

const headingId = `kd-counter-voucher-${useId()}`

const planNote = computed(() => redemptionNote(props.redeemed?.plan_redemptions))
const title = computed(() => props.redeemed?.title ?? props.refused?.title ?? props.lookup?.title ?? 'Reward')
const details = computed(() => props.redeemed?.details ?? props.lookup?.details ?? null)
const customerName = computed(() => props.redeemed?.customer_name ?? props.lookup?.customer_name ?? '')
const cardName = computed(() => props.redeemed?.card_name ?? props.refused?.card_name ?? props.lookup?.card_name ?? '')
const useBy = computed(() => {
  const at = props.lookup?.expires_at
  if (!at) return ''
  return new Date(at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
})

const refusal = computed<{ reason: CounterVoucherReason; ctx: VoucherReasonContext } | null>(() => {
  if (props.refused) {
    return {
      reason: props.refused.reason,
      ctx: {
        cardName: props.refused.card_name ?? props.lookup?.card_name,
        redeemedAt: props.refused.redeemed_at,
        redeemedShopName: props.refused.redeemed_shop_name,
        expiresAt: props.refused.expires_at ?? props.lookup?.expires_at,
      },
    }
  }
  if (props.lookup && !props.lookup.ok && props.lookup.reason) {
    return {
      reason: props.lookup.reason,
      ctx: {
        cardName: props.lookup.card_name,
        redeemedAt: props.lookup.redeemed_at,
        redeemedShopName: props.lookup.redeemed_shop_name,
        expiresAt: props.lookup.expires_at,
      },
    }
  }
  return null
})
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-voucher {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.kd-counter-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.counter-voucher__facts {
  display: grid;
  gap: 0;
  margin: 0;
  border-top: 1px dashed color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.counter-voucher__facts > div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.counter-voucher__facts dt {
  font-size: 0.8125rem;
}

.counter-voucher__facts dd {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  text-align: right;
}
</style>
