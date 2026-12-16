<template>
  <section ref="root" class="landing-stats" aria-labelledby="landing-stats-title">
    <div class="landing-container landing-stats__grid">
      <div class="landing-stats__copy">
        <h2 id="landing-stats-title" class="landing-stats__title">
          <template v-if="shopCount">
            Collect stamp cards in
            <span class="landing-stats__num">{{ shopCount.toLocaleString('en-PH') }}</span>
            cafés on the map
          </template>
          <template v-else>Collect stamp cards at cafés on the map</template>
        </h2>
        <ul class="landing-stats__cities" aria-label="Cities on the map">
          <li v-for="city in cities" :key="city" class="landing-stats__city">
            <MapPin :size="14" :stroke-width="2.25" aria-hidden="true" />
            {{ city }}
          </li>
        </ul>
      </div>

      <!-- Wallet-style stack: the app's own flip card (LoyaltyCardPreview = LoyaltyCardFace +
           LoyaltyCardBack) stacked with the Wallet's strip peek. Sample data only, no fetch.
           Tap a card to bring it to the front and show its stamps; tap the front card to flip it. -->
      <figure class="landing-stats__wallet">
        <ul class="landing-stats__stack" aria-label="Sample stamp cards in a wallet">
          <li
            v-for="(card, index) in SAMPLE_WALLET"
            :key="card.cafeName ?? card.name"
            class="landing-stats__card"
            :class="{ 'is-strip': index !== frontIndex, 'is-front': index === frontIndex }"
            :style="{ '--offset': `${slotOf(index) * WALLET_PEEK_MAX}px`, zIndex: slotOf(index) + 1 }"
          >
            <LoyaltyCardPreview
              :card="card"
              :flipped="index === frontIndex && flipped"
              :show-toggle="false"
            />
            <span v-if="index !== frontIndex" class="landing-stats__strip" aria-hidden="true">
              <strong>{{ card.name }}</strong>
              <span>{{ card.cafeName }}</span>
            </span>
            <button
              type="button"
              class="landing-stats__hit"
              :aria-label="`${card.name}, ${card.cafeName}`"
              :aria-pressed="index === frontIndex && flipped"
              @click="onCard(index)"
            />
          </li>
        </ul>
        <figcaption class="landing-stats__note" aria-live="polite">
          Sample cards. {{ flipped ? 'Tap the card to see the front.' : 'Tap a card to see its stamps.' }}
        </figcaption>
      </figure>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { MapPin } from 'lucide-vue-next'
import LoyaltyCardPreview from '~/components/loyalty/LoyaltyCardPreview.vue'
import { countApprovedShops } from '~/utils/approved-shops'
import type { LoyaltyCardView } from '~/utils/loyalty-face'
import { WALLET_PEEK_MAX } from '~/utils/loyalty-wallet'

const root = ref<HTMLElement | null>(null)
const { revealed } = useRevealOnScroll(root)
const supabase = useSupabaseClient()

// Live count from the same query Home uses ("12 of N shops"). No number prints if it fails.
const shopCount = ref<number | null>(null)
watch(revealed, async (on) => {
  if (!on || shopCount.value !== null) return
  try {
    const count = await countApprovedShops(supabase)
    shopCount.value = count > 0 ? count : null
  } catch {
    shopCount.value = null
  }
}, { immediate: true })

const cities = ['Metro Manila', 'Cebu', 'Davao']

// PLACEHOLDER IMAGES: stock landing photos stand in for real café card art. Swap freely.
const sample = (name: string, cafeName: string, backgroundSrc: string, stamps: number, totalStamps: number, reward: string): LoyaltyCardView => ({
  name,
  cafeName,
  backgroundSrc,
  textHex: '#FFFFFF',
  accentHex: '#D9793B',
  scrim: true,
  stamps,
  totalStamps,
  rewards: [{ at_stamp: totalStamps, title: reward }],
  startsAt: '',
  endsAt: '',
})
const SAMPLE_WALLET: LoyaltyCardView[] = [
  sample('Coffee card', 'Sample Café', '/assets/landing/corner-seat.jpg', 6, 10, 'Free drink'),
  sample('Roast club', 'Sample Roastery', '/assets/landing/iced-latte.jpg', 3, 8, 'Free beans'),
  sample('Brew pass', 'Sample Brew', '/assets/landing/hero-refill.jpg', 9, 12, 'Free pastry'),
]

// Stack order, top strip first; the last one is the front card (fully shown).
const order = ref(SAMPLE_WALLET.map((_, index) => index))
const frontIndex = computed(() => order.value[order.value.length - 1]!)
const flipped = ref(false)
const slotOf = (index: number) => order.value.indexOf(index)

// Front card: flip it. Any other card: move it to the front and show its stamps.
const onCard = (index: number) => {
  if (index === frontIndex.value) {
    flipped.value = !flipped.value
    return
  }
  order.value = [...order.value.filter((item) => item !== index), index]
  flipped.value = true
}
</script>

<style scoped>
.landing-stats {
  padding-block: var(--space-2xl);
  border-top: 1px solid var(--color-rule-2);
}

.landing-stats__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-xl);
  align-items: center;
}

.landing-stats__copy { min-width: 0; }

.landing .landing-stats__title {
  max-width: 18ch;
  font-size: var(--text-section);
}

.landing-stats__num {
  display: inline-block;
  padding: 0 10px;
  border: 2px solid var(--color-ink);
  border-radius: 10px;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-variant-numeric: tabular-nums;
  rotate: -3deg;
}

.landing-stats__cities {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin: var(--space-lg) 0 0;
  padding: 0;
  list-style: none;
}

.landing-stats__city {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 10px;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  font-size: var(--text-sm);
  font-weight: 700;
}

.landing-stats__city :deep(svg) { color: var(--color-accent); }

.landing-stats__wallet {
  width: 100%;
  max-width: 400px;
  min-width: 0;
  margin: 0;
  justify-self: center;
}

/* Cards share one grid cell; each sits lower by the Wallet's strip peek (56px). */
.landing-stats__stack {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.landing-stats__card {
  position: relative;
  grid-area: 1 / 1;
  margin-top: var(--offset);
  transition: margin-top 360ms var(--ease-out);
  container-type: inline-size;
  border-radius: 16px;
  /* Shelf-coloured cut line between cards, as in the Wallet. */
  outline: 2px solid var(--color-paper);
}

/* Stacked cards show only their top strip: name + café ride there (the Wallet's strip). */
.landing-stats__card.is-strip :deep(.kd-loyalty-face__cafe) { visibility: hidden; }

.landing-stats__strip {
  position: absolute;
  top: clamp(10px, 4.2cqw, 18px);
  left: clamp(12px, 5.5cqw, 22px);
  right: calc(clamp(12px, 5.5cqw, 22px) + 64px);
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  color: #fff;
  font-size: clamp(0.6875rem, 3.2cqw, 0.8rem);
  line-height: 1.2;
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.55);
  pointer-events: none;
}

.landing-stats__strip > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.landing-stats__strip strong { font-size: clamp(0.875rem, 4.4cqw, 1.05rem); }

/* One real button over each card; higher cards cover lower ones, so a tap lands on the strip you see. */
.landing-stats__hit {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.landing-stats__hit:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 3px;
}

.landing-stats__card :deep(.kd-loyalty-back h3),
.landing-stats__card :deep(.kd-loyalty-back h4) { color: var(--kd-ink); }

/* The landing's global `.landing h3` rule paints the card name dark; keep the card's own white
   text on the photo, with a soft scrim under the bottom title (same fix as the owner sample card). */
.landing-stats__card :deep(.kd-loyalty-face__name),
.landing-stats__card :deep(.kd-loyalty-face__cafe),
.landing-stats__card :deep(.kd-loyalty-face__progress) {
  color: var(--kd-loyalty-text, #fff);
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.55);
}

.landing-stats__card :deep(.kd-loyalty-face__title) {
  margin: 0 calc(-1 * clamp(12px, 5.5cqw, 22px)) calc(-1 * clamp(12px, 5.5cqw, 22px));
  padding: 28px clamp(12px, 5.5cqw, 22px) clamp(12px, 5.5cqw, 22px);
  background: linear-gradient(to top, rgb(0 0 0 / 0.62), transparent);
}

.landing-stats__note {
  margin-top: var(--space-xs);
  color: var(--color-ink-2);
  font-size: var(--text-sm);
  text-align: center;
}

@media (min-width: 840px) {
  .landing-stats { padding-block: var(--space-3xl); }
  .landing-stats__grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
    column-gap: var(--space-2xl);
  }
}

@media (prefers-reduced-motion: reduce) {
  .landing-stats__num { rotate: 0deg; }
  .landing-stats__card { transition: none; }
}
</style>
