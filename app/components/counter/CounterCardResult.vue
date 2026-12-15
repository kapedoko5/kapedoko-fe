<template>
  <section class="counter-card" :aria-labelledby="headingId">
    <p class="kd-counter-kicker">
      <Stamp :size="14" :stroke-width="2.25" aria-hidden="true" />
      Stamp card
    </p>
    <h2 :id="headingId" class="kd-counter-title" tabindex="-1" data-autofocus>
      {{ lookup.customer_name }}
    </h2>
    <p class="counter-card__summary">{{ summary }}</p>

    <div
      class="counter-card__track"
      :style="{ '--kd-card-accent': accent }"
      role="img"
      :aria-label="`${lookup.stamps} of ${lookup.card.total_stamps} stamps`"
    >
      <span
        v-for="slot in slots"
        :key="slot.index"
        class="counter-card__dot"
        :class="{ 'is-filled': slot.filled, 'is-adding': slot.adding, 'is-reward': slot.reward }"
      />
    </div>

    <CounterBanner
      v-if="!lookup.ok && lookup.reason"
      tone="brick"
      role="alert"
      :title="cardReasonTitle(lookup.reason)"
      :body="cardReasonCopy(lookup.reason, lookup.card.name)"
    />

    <template v-else>
      <CounterBanner
        v-if="recentCopy"
        tone="brick"
        title="Stamped recently"
        :body="recentCopy"
      />

      <div class="counter-card__stepper" role="group" :aria-labelledby="`${headingId}-count`">
        <p :id="`${headingId}-count`" class="counter-card__stepper-label">
          Stamps this visit
          <span class="counter-card__stepper-hint">up to {{ maxNow }}</span>
        </p>
        <div class="counter-card__stepper-row">
          <button
            type="button"
            class="counter-card__step"
            :disabled="busy || count <= 1"
            aria-label="One fewer stamp"
            @click="setCount(count - 1)"
          >
            <Minus :size="20" :stroke-width="2.5" aria-hidden="true" />
          </button>
          <output class="counter-card__count" aria-live="polite" :aria-label="`${count} ${stampWord(count)}`">
            {{ count }}
          </output>
          <button
            type="button"
            class="counter-card__step"
            :disabled="busy || count >= maxNow"
            aria-label="One more stamp"
            @click="setCount(count + 1)"
          >
            <Plus :size="20" :stroke-width="2.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <p v-if="crossed.length" class="counter-card__unlock">
        <Gift :size="16" :stroke-width="2.25" aria-hidden="true" />
        Unlocks {{ crossed.map((reward) => reward.title).join(', ') }}
      </p>

      <p v-if="error" class="kd-counter-error" role="alert">{{ error }}</p>

      <button
        type="button"
        class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide"
        :disabled="busy"
        @click="emit('add', count)"
      >
        {{ addStampsLabel(count) }}
      </button>
    </template>

    <button
      type="button"
      class="kd-counter-btn kd-counter-btn--quiet kd-counter-btn--wide"
      :disabled="busy"
      @click="emit('rescan')"
    >
      Scan another code
    </button>
  </section>
</template>

<script lang="ts" setup>
import { Gift, Minus, Plus, Stamp } from 'lucide-vue-next'
import CounterBanner from '~/components/counter/CounterBanner.vue'
import type { CounterCardLookup } from '~/types/loyalty'
import {
  addStampsLabel,
  cardReasonCopy,
  cardReasonTitle,
  clampStampCount,
  counterCardSummary,
  rewardsUnlockedByAdd,
  stampWord,
  stampedRecentlyCopy,
} from '~/utils/counter'

const props = withDefaults(defineProps<{
  lookup: CounterCardLookup
  /** Current count (v-model:count). */
  count: number
  now: number
  busy?: boolean
  error?: string
}>(), {
  busy: false,
  error: '',
})

const emit = defineEmits<{
  'update:count': [value: number]
  add: [count: number]
  rescan: []
}>()

const headingId = `kd-counter-card-${useId()}`
const maxNow = computed(() => Math.max(1, props.lookup.max_now))
const summary = computed(() => counterCardSummary(props.lookup))
const recentCopy = computed(() => stampedRecentlyCopy(props.lookup.last_stamped_at, props.now))
const accent = computed(() => props.lookup.card.accent_hex || '#D9793B')
const crossed = computed(() => props.lookup.next_reward
  ? rewardsUnlockedByAdd([props.lookup.next_reward], props.lookup.stamps, props.count)
  : [])

const slots = computed(() => {
  const total = Math.max(1, props.lookup.card.total_stamps)
  const filled = props.lookup.stamps
  const adding = props.lookup.ok ? props.count : 0
  const rewardAt = props.lookup.next_reward?.at_stamp ?? null
  return Array.from({ length: total }, (_, i) => ({
    index: i + 1,
    filled: i < filled,
    adding: i >= filled && i < filled + adding,
    reward: rewardAt === i + 1,
  }))
})

const setCount = (value: number) => {
  emit('update:count', clampStampCount(value, maxNow.value))
}
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.kd-counter-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.counter-card__summary {
  margin: -4px 0 0;
  font-size: 0.85rem;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.counter-card__track {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.counter-card__dot {
  width: 22px;
  height: 22px;
  border: 1.5px solid color-mix(in srgb, var(--kd-ink) 40%, transparent);
  border-radius: 8px;
  background: transparent;
}

.counter-card__dot.is-reward {
  border-style: dashed;
  border-color: var(--kd-ink);
}

.counter-card__dot.is-filled {
  border-color: var(--kd-ink);
  background: var(--kd-ink);
}

.counter-card__dot.is-adding {
  border-color: var(--kd-ink);
  background: var(--kd-accent);
}

.counter-card__stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px dashed color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-bottom: 1px dashed color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.counter-card__stepper-label {
  display: flex;
  flex-direction: column;
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.25;
}

.counter-card__stepper-hint {
  font-size: 0.75rem;
  font-weight: 400;
}

.counter-card__stepper-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.counter-card__step {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.counter-card__step:active:not(:disabled) {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.counter-card__step:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.counter-card__step:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.counter-card__count {
  min-width: 2.4ch;
  font-size: 2rem;
  font-weight: 700;
  line-height: 1;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.counter-card__unlock {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 0.85rem;
  font-weight: 700;
}

.counter-card__unlock svg {
  color: var(--kd-accent);
  flex: 0 0 auto;
}
</style>
