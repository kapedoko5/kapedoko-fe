<template>
  <div id="owners" ref="root" class="landing-owner">
    <div class="landing-container">
      <p class="lead landing-owner__lead">
        Your café might already be here. Not listed? Add it, no worries.
      </p>

      <div class="landing-owner__steps">
        <article class="landing-owner__card landing-owner__card--claim" style="--tilt: -0.8deg">
          <LandingSticker class="landing-owner__card-tag" tone="accent" tilt="-5deg" :stuck="revealed">
            <BadgeCheck :size="16" :stroke-width="2.5" aria-hidden="true" /> Claim it
          </LandingSticker>
          <h3 class="landing-owner__card-title">Keep your café up to date. Claim it.</h3>
          <ul class="landing-owner__chips">
            <li
              v-for="(item, index) in claimFeatures"
              :key="item.label"
              class="landing-owner__chip"
              :class="{ 'is-lead': index === 0 }"
            >
              <span class="landing-owner__chip-icon" aria-hidden="true">
                <component :is="item.icon" :size="20" :stroke-width="2.25" />
              </span>
              {{ item.label }}
            </li>
          </ul>
          <p class="landing-owner__badges">
            <span class="landing-owner__badge landing-owner__badge--teal">Starter is free</span>
            <span class="landing-owner__fine">An admin checks claims first.</span>
          </p>
        </article>

        <article class="landing-owner__card landing-owner__card--stamps" style="--tilt: 0.8deg">
          <LandingSticker class="landing-owner__card-tag" tone="teal" tilt="4deg" :stuck="revealed" :delay="150">
            <Stamp :size="16" :stroke-width="2.5" aria-hidden="true" /> Stamp cards
          </LandingSticker>
          <div class="landing-owner__stamps">
            <div class="landing-owner__stamps-copy">
              <h3 class="landing-owner__card-title">Reward your regulars.</h3>
              <p class="landing-owner__card-lead">Turn visitors into regulars.</p>
              <ol class="landing-owner__numbered">
                <li v-for="(item, index) in stampFeatures" :key="item">
                  <span class="landing-owner__step-num" aria-hidden="true">{{ index + 1 }}</span>
                  {{ item }}
                </li>
              </ol>
              <p class="landing-owner__badges">
                <span class="landing-owner__badge">
                  <Stamp :size="16" :stroke-width="2.25" aria-hidden="true" /> Starter comes with 1 stamp card.
                </span>
              </p>
            </div>
            <figure class="landing-owner__sample">
              <div class="landing-owner__flip">
                <LoyaltyCardPreview v-model:flipped="sampleFlipped" :card="SAMPLE_STAMP_CARD" :show-toggle="false" />
                <!-- One real button over the whole card: tap, click, Enter, or Space flips it. -->
                <button
                  type="button"
                  class="landing-owner__flip-btn"
                  aria-label="Flip card"
                  :aria-pressed="sampleFlipped"
                  @click="sampleFlipped = !sampleFlipped"
                />
              </div>
              <figcaption class="landing-owner__sample-note">
                Sample card. Tap to see the {{ sampleFlipped ? 'front' : 'stamps' }}.
              </figcaption>
            </figure>
          </div>
        </article>
      </div>

      <div class="landing-owner__plans-head">
        <h3>Want more? Try Pro or Chain.</h3>
      </div>
      <div class="landing-owner__plans">
        <article
          v-for="(plan, index) in plans"
          :key="plan.code"
          class="landing-owner__plan"
          :class="`landing-owner__plan--${plan.code}`"
          :style="{ '--tilt': index % 2 ? '1deg' : '-1deg' }"
        >
          <header class="landing-owner__plan-head">
            <h4>{{ plan.label }}</h4>
            <span class="landing-owner__price">{{ plan.price }}</span>
          </header>
          <p v-if="plan.intro" class="landing-owner__plan-intro">{{ plan.intro }}</p>
          <ul class="landing-owner__list">
            <li v-for="line in plan.lines" :key="line">
              <Check :size="18" :stroke-width="2.75" aria-hidden="true" /> {{ line }}
            </li>
          </ul>
        </article>
      </div>

      <!-- Free-Pro offer card: sticker, headline, real Pro perks, live spots, and the claim button. -->
      <section ref="calloutEl" class="landing-owner__offer" aria-labelledby="landing-owner-offer-title">
        <LandingSticker class="landing-owner__offer-tag" tone="teal" tilt="-5deg" :stuck="calloutSeen">
          <PartyPopper :size="18" :stroke-width="2.5" aria-hidden="true" /> Good news!
        </LandingSticker>

        <div class="landing-owner__offer-grid">
          <div class="landing-owner__offer-copy">
            <h3 id="landing-owner-offer-title" class="landing-owner__offer-title">
              We offer a free <mark>Pro plan</mark> for our first {{ slotsTotal }} claimed cafés.
            </h3>
            <ul v-if="proPerks.length" class="landing-owner__perks" aria-label="Pro includes">
              <li v-for="perk in proPerks" :key="perk">
                <Sparkles :size="16" :stroke-width="2.5" aria-hidden="true" /> {{ perk }}
              </li>
            </ul>
          </div>

          <div class="landing-owner__offer-side">
            <!-- Live Pioneer count (get_plan_catalog settings.pioneer.slots_used, db/20261220).
                 Hidden when the field is missing or the fetch fails. -->
            <div v-if="pioneer" class="landing-owner__pioneer">
              <template v-if="pioneer.used > 0">
                <p class="landing-owner__pioneer-count">
                  <strong class="landing-owner__pioneer-num">{{ shownUsed }}</strong>
                  <span class="landing-owner__pioneer-of">/ {{ pioneer.total }}</span>
                </p>
                <div
                  class="landing-owner__pioneer-bar"
                  role="progressbar"
                  aria-label="Pioneer Pro spots claimed"
                  :aria-valuenow="pioneer.used"
                  aria-valuemin="0"
                  :aria-valuemax="pioneer.total"
                >
                  <span class="landing-owner__pioneer-fill" :style="{ width: `${(shownUsed / pioneer.total) * 100}%` }" />
                </div>
                <p class="landing-owner__pioneer-label">Pioneer Pro spots claimed</p>
              </template>
              <p v-else class="landing-owner__pioneer-zero">Be one of the first {{ pioneer.total }}.</p>
            </div>

            <NuxtLink class="landing-owner__offer-cta" to="/app/search">
              Claim your café now! <ArrowRight :size="20" :stroke-width="2.5" aria-hidden="true" />
            </NuxtLink>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ArrowRight, BadgeCheck, ChartColumn, Check, Clock, ImagePlus, MapPin, PartyPopper, Sparkles, Stamp } from 'lucide-vue-next'
import LandingSticker from '~/components/landing/LandingSticker.vue'
import LoyaltyCardPreview from '~/components/loyalty/LoyaltyCardPreview.vue'
import { LANDING_FALLBACK_PLAN_TIERS, LANDING_PLAN_CODES } from '~/data/landing-plans'
import { tierFeatureLines, tierPriceText } from '~/utils/plan-ui'
import type { LoyaltyCardView } from '~/utils/loyalty-face'
import { parsePlanCatalog, PRO_PIN_LABEL, type PlanTier } from '~/utils/plans'

// Static sample for the stamp card block, drawn with the app's own card front/back
// (LoyaltyCardPreview). No fetch, no real data.
// PLACEHOLDER IMAGE: the front's cover photo is a stock landing asset standing in for a
// real café cover. Swap SAMPLE_CARD_COVER_PLACEHOLDER for a real cover when there is one.
const SAMPLE_CARD_COVER_PLACEHOLDER = '/assets/landing/corner-seat.jpg'
const SAMPLE_STAMP_CARD: LoyaltyCardView = {
  name: 'Coffee card',
  cafeName: 'Sample Café',
  backgroundSrc: SAMPLE_CARD_COVER_PLACEHOLDER,
  textHex: '#FFFFFF',
  accentHex: '#D9793B',
  scrim: true,
  stamps: 6,
  totalStamps: 10,
  rewards: [{ at_stamp: 10, title: 'Free drink' }],
  startsAt: '',
  endsAt: '',
  cafeNames: ['Sample Café'],
}
const sampleFlipped = ref(false)

const root = ref<HTMLElement | null>(null)
const { revealed } = useRevealOnScroll(root)
const supabase = useSupabaseClient()

// What a verified owner can change (OwnerCafeForm) plus the Starter plan's basic analytics.
const claimFeatures = [
  { label: 'Edit hours and contact', icon: Clock },
  { label: 'Update logo and photos', icon: ImagePlus },
  { label: 'Fix your map pin', icon: MapPin },
  { label: 'See basic stats', icon: ChartColumn },
]

// Stamp cards: db/20261212_loyalty_cards.sql, the counter scanner, and the Wallet.
const stampFeatures = [
  'Set stamps per card',
  'Regulars add it to Wallet',
  'Scan at the counter',
]

// Live public catalog (anon can read it); the seeded tiers stand in if it fails.
const tiers = ref<PlanTier[]>(LANDING_FALLBACK_PLAN_TIERS)
const chainMinCafes = ref(3)
let loaded = false
watch(revealed, async (on) => {
  if (!on || loaded) return
  loaded = true
  try {
    const { data, error } = await supabase.rpc('get_plan_catalog')
    const catalog = error ? null : parsePlanCatalog(data)
    if (!catalog) return
    const live = catalog.tiers.filter((tier) => (LANDING_PLAN_CODES as readonly string[]).includes(tier.code))
    if (live.length === LANDING_PLAN_CODES.length) tiers.value = live
    chainMinCafes.value = catalog.settings.chainMinCafes
    const used = catalog.settings.pioneerSlotsUsed
    const total = catalog.settings.pioneerSlots
    if (total > 0) slotsTotal.value = total
    if (typeof used === 'number' && total > 0) pioneer.value = { used: Math.min(used, total), total }
  } catch {
    // Keep the fallback tiers.
  }
}, { immediate: true })

// Pioneer spots: counts up 0 → used over ~1s once the callout is on screen (runs once).
// Reduced motion shows the final number straight away.
const pioneer = ref<{ used: number; total: number } | null>(null)
const slotsTotal = ref(50)

// Three concrete Pro perks, read from the Pro tier's feature flags (live catalog or seed).
const proPerks = computed(() => {
  const pro = tiers.value.find((tier) => tier.code === 'pro')
  if (!pro) return []
  const perks: string[] = []
  if (pro.features.pro_pin) perks.push(`${PRO_PIN_LABEL} on the map`)
  if (pro.features.priority_search) perks.push('Priority in search')
  if (pro.features.analytics_full) perks.push('Full analytics')
  return perks
})
const calloutEl = ref<HTMLElement | null>(null)
const { revealed: calloutSeen } = useRevealOnScroll(calloutEl)
const shownUsed = ref(0)
let counted = false
const COUNT_MS = 1000
watch([calloutSeen, pioneer], ([seen, data]) => {
  if (!seen || !data || counted || !import.meta.client) return
  counted = true
  if (data.used <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    shownUsed.value = data.used
    return
  }
  const start = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / COUNT_MS)
    const eased = 1 - (1 - t) ** 3
    shownUsed.value = Math.round(eased * data.used)
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}, { immediate: true })

const plans = computed(() => {
  const sorted = [...tiers.value].sort((a, b) => a.sortOrder - b.sortOrder)
  let previous: { label: string; lines: string[] } | null = null
  return sorted.map((tier) => {
    const all = tierFeatureLines(tier)
    const lines = previous ? all.filter((line) => !previous!.lines.includes(line)) : all
    const intro = previous
      ? `${tier.code === 'chain' ? `For ${chainMinCafes.value}+ cafés. ` : ''}Everything in ${previous.label}, plus:`
      : null
    previous = { label: tier.label, lines: all }
    return { code: tier.code, label: tier.label, price: tierPriceText(tier, false), intro, lines }
  })
})
</script>

<style scoped>
.landing-owner {
  padding-block: var(--space-xl) var(--space-2xl);
  scroll-margin-top: var(--landing-header-height);
}

.landing-owner h3 {
  max-width: 26ch;
  font-size: var(--text-xl);
  line-height: 1.12;
}

.landing-owner__steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
  margin-top: var(--space-xl);
}

.landing-owner__card,
.landing-owner__plan {
  min-width: 0;
  padding: var(--space-lg);
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  rotate: var(--tilt);
}

/* Claim + stamp cards: one set. Ink border, a sticker on the top edge, roomier padding. */
.landing-owner__card {
  position: relative;
  padding: var(--space-xl) var(--space-lg) var(--space-lg);
  border: 2px solid var(--color-ink);
}

.landing-owner__card-tag {
  position: absolute;
  top: -16px;
  left: var(--space-md);
  padding: 7px 13px 6px;
}

.landing .landing-owner__card-title { font-size: var(--text-2xl); }

.landing-owner__card-lead {
  margin-top: var(--space-xs);
  color: var(--color-ink);
  font-size: var(--text-lead);
}

/* Claim chips: small cards with icons; the first one is highlighted. */
.landing-owner__chips {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-sm);
  margin: var(--space-lg) 0 0;
  padding: 0;
  list-style: none;
}

.landing-owner__chip {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  min-width: 0;
  padding: var(--space-sm) var(--space-md);
  border: 1.5px solid var(--color-ink);
  border-radius: 12px;
  background: var(--color-paper);
  font-size: var(--text-md);
  font-weight: 700;
  line-height: 1.25;
}

.landing-owner__chip-icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50% 46% 52% 44%;
  background: var(--color-paper-2);
  color: var(--color-ink);
}

.landing-owner__chip.is-lead {
  background: var(--color-accent);
  color: var(--color-accent-ink);
  rotate: -1.2deg;
}

.landing-owner__chip.is-lead .landing-owner__chip-icon { background: var(--color-paper-2); }

/* Stamp steps 1-2-3. */
.landing-owner__numbered {
  display: grid;
  gap: var(--space-sm);
  margin: var(--space-md) 0 0;
  padding: 0;
  list-style: none;
}

.landing-owner__numbered li {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  font-size: var(--text-md);
  font-weight: 700;
  line-height: 1.3;
}

.landing-owner__step-num {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50% 46% 52% 44%;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-md);
  rotate: -6deg;
}

.landing-owner__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-xs) var(--space-sm);
  margin-top: var(--space-lg);
}

.landing-owner__badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border: 1.5px solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-paper);
  color: var(--color-ink);
  font-size: var(--text-sm);
  font-weight: 700;
}

.landing-owner__badge--teal {
  background: var(--color-focus);
  color: #fff;
}

.landing-owner__fine {
  color: var(--color-ink-2);
  font-size: var(--text-sm);
}

.landing-owner__list {
  display: grid;
  gap: var(--space-xs);
  margin: var(--space-md) 0 0;
  padding: 0;
  list-style: none;
}

.landing-owner__list li {
  display: flex;
  align-items: flex-start;
  gap: var(--space-xs);
  font-size: var(--text-md);
  line-height: 1.4;
}

.landing-owner__list :deep(svg) {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--color-accent);
}

.landing-owner__note {
  margin-top: var(--space-md);
  color: var(--color-ink-2);
  font-size: var(--text-sm);
}

.landing-owner__plans-head { margin-top: var(--space-2xl); }

.landing-owner__plans {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
  margin-top: var(--space-lg);
}

.landing-owner__plan { background: var(--color-paper); border: 1.5px solid var(--color-ink); }
.landing-owner__plan--pro { background: var(--color-paper-2); }

.landing-owner__plan-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-xs);
}

.landing-owner__plan-head h4 {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-2xl);
  font-weight: var(--display-weight);
  line-height: 1.05;
}

.landing-owner__price {
  padding: 2px 10px;
  border: 1.5px solid var(--color-ink);
  border-radius: 8px;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-sm);
  font-weight: 700;
  rotate: 2deg;
}

.landing-owner__plan-intro {
  margin-top: var(--space-sm);
  font-weight: 700;
}

/* Free-Pro offer card: ink border, paper card, teal sticker over the corner, orange accents.
   All text is ink on cream or ink on orange (accent-ink), never white on orange. */
.landing-owner__offer {
  position: relative;
  margin-top: var(--space-2xl);
  padding: var(--space-xl) var(--space-lg) var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  rotate: -0.6deg;
}

.landing-owner__offer::before {
  content: '';
  position: absolute;
  inset: 8px;
  border: 1.5px dashed color-mix(in srgb, var(--color-ink) 40%, transparent);
  border-radius: 10px;
  pointer-events: none;
}

.landing-owner__offer-tag {
  position: absolute;
  top: -18px;
  left: var(--space-md);
  padding: 8px 14px 7px;
  font-size: var(--text-md);
}

.landing-owner__offer-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
}

.landing-owner__offer-copy { min-width: 0; }

.landing .landing-owner__offer-title {
  max-width: 22ch;
  font-size: var(--text-section);
  line-height: 1.06;
}

.landing-owner__offer-title mark {
  padding: 0 0.15em;
  border-radius: 6px;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.landing-owner__perks {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin: var(--space-md) 0 0;
  padding: 0;
  list-style: none;
}

.landing-owner__perks li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border: 1.5px solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-paper);
  font-size: var(--text-sm);
  font-weight: 700;
}

.landing-owner__perks :deep(svg) { color: var(--color-accent); }

.landing-owner__offer-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  min-width: 0;
}

.landing-owner__pioneer { min-width: 0; }

.landing-owner__pioneer-count {
  display: flex;
  align-items: baseline;
  gap: 6px;
  line-height: 1;
}

.landing-owner__pioneer-num {
  font-family: var(--font-display);
  font-size: clamp(3rem, 12vw, 4.5rem);
  font-weight: var(--display-weight);
  font-variant-numeric: tabular-nums;
  letter-spacing: var(--tracking-display);
}

.landing-owner__pioneer-of {
  color: var(--color-ink-2);
  font-size: var(--text-xl);
  font-weight: 700;
}

.landing-owner__pioneer-bar {
  height: 16px;
  margin-top: var(--space-sm);
  overflow: hidden;
  border: 2px solid var(--color-ink);
  border-radius: 999px;
  background: var(--color-paper);
}

.landing-owner__pioneer-fill {
  display: block;
  height: 100%;
  border-right: 2px solid var(--color-ink);
  background: repeating-linear-gradient(
    -45deg,
    var(--color-accent) 0 8px,
    color-mix(in srgb, var(--color-accent) 82%, #fff) 8px 16px
  );
}

.landing-owner__pioneer-label {
  margin-top: var(--space-xs);
  font-size: var(--text-sm);
  font-weight: 700;
}

.landing-owner__pioneer-zero {
  display: inline-block;
  padding: 6px 14px;
  border: 2px solid var(--color-ink);
  border-radius: 12px;
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-lg);
  font-weight: 700;
  rotate: 2deg;
}

.landing .landing-owner__offer-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-xs);
  min-height: 56px;
  padding: 0 var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-ink);
  color: var(--color-paper-2);
  font-size: var(--text-title);
  font-weight: 700;
  text-decoration: none;
  transition:
    background-color var(--dur-short) var(--ease-out),
    color var(--dur-short) var(--ease-out),
    rotate var(--dur-short) var(--ease-out),
    transform var(--dur-micro) var(--ease-out);
}

.landing .landing-owner__offer-cta :deep(svg) { transition: translate var(--dur-short) var(--ease-out); }

@media (hover: hover) and (pointer: fine) {
  .landing .landing-owner__offer-cta:hover {
    background: var(--color-accent);
    color: var(--color-accent-ink);
    rotate: -1.5deg;
  }
  .landing .landing-owner__offer-cta:hover :deep(svg) { translate: 4px 0; }
}

.landing .landing-owner__offer-cta:active { transform: scale(0.98); }

.landing .landing-owner__offer-cta:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
}

/* Stamp block: bullets, then the sample card; side by side once the card has room. */
.landing-owner__card--stamps { container-type: inline-size; }

.landing-owner__stamps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-lg);
}

.landing-owner__stamps-copy { min-width: 0; }

.landing-owner__sample {
  width: 100%;
  max-width: 400px;
  min-width: 0;
  margin: 0;
  rotate: -1.5deg;
}

.landing-owner__flip { position: relative; }

/* The landing's global `.landing h3` rule paints the card name dark; restore the card's own
   light text on the front, and add a scrim behind the bottom text so it reads on any photo.
   Back-face text stays dark ink on its cream background. Scoped here only. */
.landing-owner__flip :deep(.kd-loyalty-face__name),
.landing-owner__flip :deep(.kd-loyalty-face__cafe),
.landing-owner__flip :deep(.kd-loyalty-face__progress) {
  color: var(--kd-loyalty-text, #fff);
  text-shadow: 0 1px 3px rgb(0 0 0 / 0.55);
}

.landing-owner__flip :deep(.kd-loyalty-face__title) {
  margin: 0 calc(-1 * clamp(12px, 5.5cqw, 22px)) calc(-1 * clamp(12px, 5.5cqw, 22px));
  padding: 28px clamp(12px, 5.5cqw, 22px) clamp(12px, 5.5cqw, 22px);
  background: linear-gradient(to top, rgb(0 0 0 / 0.62), transparent);
}

.landing-owner__flip :deep(.kd-loyalty-back h3),
.landing-owner__flip :deep(.kd-loyalty-back h4) {
  color: var(--kd-ink);
}

.landing-owner__flip-btn {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.landing-owner__flip-btn:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 3px;
}

.landing-owner__sample-note {
  margin-top: var(--space-xs);
  color: var(--color-ink-2);
  font-size: var(--text-sm);
  text-align: center;
}

@container (min-width: 600px) {
  .landing-owner__stamps {
    grid-template-columns: minmax(0, 1fr) minmax(0, 400px);
    align-items: center;
    column-gap: var(--space-xl);
  }
}

@media (min-width: 600px) {
  .landing-owner__chips { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (min-width: 840px) {
  .landing-owner__offer { padding: var(--space-2xl) var(--space-xl) var(--space-xl); }
  .landing-owner__offer-grid {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    column-gap: var(--space-2xl);
    align-items: end;
  }
  .landing-owner__plans { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .landing-owner__plan { padding: var(--space-xl) var(--space-lg); }
  .landing-owner__card { padding: var(--space-2xl) var(--space-xl) var(--space-xl); }
}

@media (prefers-reduced-motion: reduce) {
  .landing-owner__card,
  .landing-owner__plan,
  .landing-owner__sample,
  .landing-owner__price,
  .landing-owner__offer,
  .landing-owner__pioneer-zero,
  .landing-owner__chip.is-lead,
  .landing-owner__step-num,
  .landing .landing-owner__offer-cta:hover { rotate: 0deg; }
  .landing .landing-owner__offer-cta:active { transform: none; }
  .landing .landing-owner__offer-cta:hover :deep(svg) { translate: 0 0; }
}
</style>
