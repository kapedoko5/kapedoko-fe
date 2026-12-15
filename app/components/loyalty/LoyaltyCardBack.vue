<template>
  <article
    class="kd-loyalty-back"
    :class="{ 'is-fixed': fixedRatio }"
    :style="backStyle"
    :aria-label="`${card.name}, back of the stamp card`"
  >
    <div
      class="kd-loyalty-back__scroll"
      :tabindex="fixedRatio ? 0 : undefined"
      :role="fixedRatio ? 'region' : undefined"
      :aria-label="fixedRatio ? `${card.name} details` : undefined"
    >
      <header class="kd-loyalty-back__head">
        <h3>{{ card.name }}</h3>
        <p class="kd-loyalty-back__count">
          <strong>{{ filled }}</strong> of {{ total }} stamps
        </p>
      </header>

      <ol class="kd-loyalty-back__grid" :aria-label="`Stamps, ${filled} of ${total} filled`">
        <template v-for="row in rows" :key="row[0]?.index">
          <li
            v-for="cell in row"
            :key="cell.index"
            class="kd-loyalty-back__slot"
            :class="{ 'is-filled': cell.filled, 'is-milestone': Boolean(cell.milestone) }"
          >
            <span class="kd-loyalty-back__dot" aria-hidden="true">
              <svg v-if="cell.filled" viewBox="0 0 24 24" width="16" height="16" focusable="false">
                <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span v-else>{{ cell.index }}</span>
            </span>
            <span v-if="cell.milestone" class="kd-loyalty-back__milestone" :title="cell.milestone" aria-hidden="true">
              {{ cell.milestone }}
            </span>
            <span class="kd-loyalty-sr">
              Stamp {{ cell.index }}, {{ cell.filled ? 'stamped' : 'empty' }}{{ cell.milestone ? `, reward: ${cell.milestone}` : '' }}
            </span>
          </li>
        </template>
      </ol>

      <div v-if="$slots.qr" class="kd-loyalty-back__qr">
        <slot name="qr" />
      </div>

      <section v-if="sortedRewards.length" class="kd-loyalty-back__section" aria-label="Rewards">
        <h4>Rewards</h4>
        <ul class="kd-loyalty-back__rewards">
          <li v-for="reward in sortedRewards" :key="reward.at_stamp">
            <span class="kd-loyalty-back__at">{{ reward.at_stamp }}</span>
            <span>
              <strong>{{ reward.title }}</strong>
              <span v-if="reward.details" class="kd-loyalty-back__details">{{ reward.details }}</span>
            </span>
          </li>
        </ul>
      </section>

      <section class="kd-loyalty-back__section kd-loyalty-back__fine" aria-label="Dates and terms">
        <p v-if="when"><strong>Runs</strong> {{ when }}</p>
        <p v-if="cafeList"><strong>Good at</strong> {{ cafeList }}</p>
        <p v-if="card.repeatable">A new card starts when this one is full.</p>
        <p v-if="card.terms" class="kd-loyalty-back__terms">{{ card.terms }}</p>
      </section>

      <slot name="footer" />
    </div>
  </article>
</template>

<script lang="ts" setup>
import { parseCafeThemeHex } from '~/utils/cafe-theme'
import { loyaltyCardWhen } from '~/utils/loyalty-cards'
import { loyaltyStampMarkHex, type LoyaltyBackView } from '~/utils/loyalty-face'
import { stampGridRows } from '~/utils/loyalty-wallet'

/**
 * Back of a stamp card: stamp grid (milestones labelled), rewards, dates and terms.
 * Slot `qr`: the card QR + short code (wallet); slot `footer`: extra actions.
 * `fixedRatio` (default true) keeps the 1.586:1 card shape and scrolls inside.
 */
const props = withDefaults(defineProps<{
  card: LoyaltyBackView
  fixedRatio?: boolean
}>(), {
  fixedRatio: true,
})

const accentHex = computed(() => parseCafeThemeHex(props.card.accentHex) ?? '#D9793B')
const total = computed(() => Math.max(0, Math.floor(props.card.totalStamps) || 0))
const filled = computed(() => Math.min(total.value, Math.max(0, Math.floor(props.card.stamps) || 0)))
const rows = computed(() => stampGridRows(total.value, filled.value, props.card.rewards))
const sortedRewards = computed(() => [...props.card.rewards].sort((a, b) => a.at_stamp - b.at_stamp))
const when = computed(() => loyaltyCardWhen({ starts_at: props.card.startsAt, ends_at: props.card.endsAt }))
const cafeList = computed(() => (props.card.cafeNames ?? []).filter(Boolean).join(', '))

const backStyle = computed(() => ({
  '--kd-loyalty-accent': accentHex.value,
  '--kd-loyalty-mark': loyaltyStampMarkHex(accentHex.value),
}))
</script>

<style scoped>
.kd-loyalty-back {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-loyalty-back.is-fixed {
  aspect-ratio: 1.586;
}

.kd-loyalty-back__scroll {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 16px;
}

.kd-loyalty-back.is-fixed .kd-loyalty-back__scroll {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 28%, transparent) transparent;
}

.kd-loyalty-back__scroll:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: -2px;
  border-radius: 16px;
}

.kd-loyalty-back__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
}

.kd-loyalty-back__head h3,
.kd-loyalty-back__count,
.kd-loyalty-back__section h4,
.kd-loyalty-back__fine p {
  margin: 0;
}

.kd-loyalty-back__head h3 {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.kd-loyalty-back__count {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-back__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-loyalty-back__slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.kd-loyalty-back__dot {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1.5px dashed color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 50%;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.6875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-back__slot.is-milestone .kd-loyalty-back__dot {
  border: 2px solid var(--kd-ink);
  color: var(--kd-ink);
}

.kd-loyalty-back__slot.is-filled .kd-loyalty-back__dot {
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, var(--kd-loyalty-accent));
  background: var(--kd-loyalty-accent);
  color: var(--kd-loyalty-mark);
}

.kd-loyalty-back__milestone {
  max-width: 100%;
  overflow: hidden;
  font-size: 0.625rem;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kd-loyalty-back__qr {
  display: flex;
  justify-content: center;
}

.kd-loyalty-back__section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.kd-loyalty-back__section h4 {
  font-size: 0.75rem;
  font-weight: 700;
}

.kd-loyalty-back__rewards {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.75rem;
  line-height: 1.3;
}

.kd-loyalty-back__rewards li {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.kd-loyalty-back__at {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--kd-ink);
  border-radius: 50%;
  font-size: 0.6875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-back__details {
  display: block;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  overflow-wrap: anywhere;
}

.kd-loyalty-back__fine {
  font-size: 0.6875rem;
  line-height: 1.35;
  color: color-mix(in srgb, var(--kd-ink) 78%, #faf8f5);
}

.kd-loyalty-back__terms {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.kd-loyalty-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
