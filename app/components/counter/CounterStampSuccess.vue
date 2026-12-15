<template>
  <section class="counter-done" :aria-labelledby="headingId">
    <p class="kd-counter-kicker">
      <CircleCheck v-if="!undone" :size="14" :stroke-width="2.25" aria-hidden="true" />
      <Undo2 v-else :size="14" :stroke-width="2.25" aria-hidden="true" />
      {{ undone ? 'Stamps undone' : (result.replayed ? 'Already added' : 'Stamps added') }}
    </p>
    <h2 :id="headingId" class="kd-counter-title" tabindex="-1" data-autofocus>
      {{ undone ? `Undid ${result.delta} ${stampWord(result.delta)} for ${result.customer_name}` : stampSuccessTitle(result) }}
    </h2>
    <p class="kd-counter-copy">
      {{ undone ? undoneCopy(undone) : stampSuccessLine(result) }}
    </p>
    <p v-if="result.replayed && !undone" class="kd-counter-copy">
      This add already went through, so nothing was added twice.
    </p>

    <div v-if="!undone && result.unlocked.length" class="counter-done__rewards">
      <h3 class="counter-done__rewards-title">
        <Gift :size="16" :stroke-width="2.25" aria-hidden="true" />
        {{ unlockedRewardsHeading(result.unlocked.length) }}
      </h3>
      <ul>
        <li v-for="reward in result.unlocked" :key="reward.voucher_id">
          <span class="counter-done__reward-name">{{ reward.title }}</span>
          <span v-if="reward.details" class="counter-done__reward-details">{{ reward.details }}</span>
          <span class="counter-done__reward-at">At stamp {{ reward.at_stamp }} · now in their wallet</span>
        </li>
      </ul>
    </div>

    <template v-if="!undone">
      <div v-if="secondsLeft > 0" class="counter-done__undo">
        <p v-if="undoError" class="kd-counter-error" role="alert">{{ undoError }}</p>
        <button
          type="button"
          class="kd-counter-btn kd-counter-btn--outline kd-counter-btn--wide"
          :disabled="undoBusy"
          :aria-describedby="`${headingId}-undo-left`"
          @click="emit('undo')"
        >
          <LoaderCircle v-if="undoBusy" class="kd-counter-spin" :size="16" :stroke-width="2.5" aria-hidden="true" />
          <Undo2 v-else :size="16" :stroke-width="2.25" aria-hidden="true" />
          {{ undoBusy ? 'Undoing…' : 'Undo' }}
          <span class="counter-done__clock" aria-hidden="true">{{ formatCountdown(secondsLeft) }}</span>
        </button>
        <span class="counter-done__meter" aria-hidden="true">
          <span class="counter-done__meter-fill" :style="{ transform: `scaleX(${meter})` }" />
        </span>
        <p :id="`${headingId}-undo-left`" class="kd-counter-sr">{{ undoLeftLabel }}</p>
      </div>
      <p v-else class="counter-done__closed">
        Undo has closed. If this was a mistake, ask the owner or an admin to fix it.
      </p>
    </template>

    <button
      type="button"
      class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide"
      :disabled="undoBusy"
      @click="emit('next')"
    >
      Scan next customer
    </button>
  </section>
</template>

<script lang="ts" setup>
import { CircleCheck, Gift, LoaderCircle, Undo2 } from 'lucide-vue-next'
import type { LoyaltyStampResult } from '~/types/loyalty'
import {
  COUNTER_UNDO_MS,
  formatCountdown,
  stampSuccessLine,
  stampSuccessTitle,
  stampWord,
  undoSecondsLeft,
  undoneCopy,
  unlockedRewardsHeading,
} from '~/utils/counter'

const props = withDefaults(defineProps<{
  result: LoyaltyStampResult
  /** undo_loyalty_stamps result once undone. */
  undone?: LoyaltyStampResult | null
  now: number
  undoBusy?: boolean
  undoError?: string
}>(), {
  undone: null,
  undoBusy: false,
  undoError: '',
})

const emit = defineEmits<{ undo: []; next: [] }>()

const headingId = `kd-counter-done-${useId()}`
const secondsLeft = computed(() => undoSecondsLeft(props.result.undo_until, props.now))
const meter = computed(() => Math.min(1, Math.max(0, (secondsLeft.value * 1000) / COUNTER_UNDO_MS)))
/** Coarse for screen readers: only changes every 30 seconds. */
const undoLeftLabel = computed(() => {
  const s = secondsLeft.value
  if (s > 90) return 'Undo is open for about 2 minutes.'
  if (s > 30) return 'Undo is open for about 1 minute.'
  return 'Undo closes in less than 30 seconds.'
})
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-done {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.kd-counter-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--kd-primary);
}

.counter-done__rewards {
  padding: 12px 14px;
  border: 1px solid var(--kd-accent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 12%, #faf8f5);
}

.counter-done__rewards-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 6px;
  font-size: 0.95rem;
  font-weight: 700;
}

.counter-done__rewards ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.counter-done__rewards li {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.counter-done__reward-name {
  font-size: 0.9rem;
  font-weight: 700;
}

.counter-done__reward-details,
.counter-done__reward-at {
  font-size: 0.8125rem;
  line-height: 1.35;
}

.counter-done__undo {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.counter-done__clock {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
  font-weight: 400;
}

.counter-done__meter {
  display: block;
  height: 3px;
  overflow: hidden;
  border-radius: 2px;
  background: color-mix(in srgb, var(--kd-primary) 16%, transparent);
}

.counter-done__meter-fill {
  display: block;
  height: 100%;
  background: var(--kd-primary);
  transform-origin: left center;
  transition: transform 1s linear;
}

.counter-done__closed {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
}

@media (prefers-reduced-motion: reduce) {
  .counter-done__meter-fill {
    transition: none;
  }
}
</style>
