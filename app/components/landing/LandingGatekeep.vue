<template>
  <section
    id="add-cafe"
    ref="root"
    class="landing-gatekeep landing-reveal"
    :class="{ 'is-revealed': revealed }"
    aria-labelledby="landing-gatekeep-title"
  >
    <div class="landing-container landing-gatekeep__grid">
      <div class="landing-gatekeep__copy">
        <LandingSticker tone="accent" tilt="-6deg" :stuck="revealed">
          <Gem :size="16" :stroke-width="2.5" aria-hidden="true" /> Psst!
        </LandingSticker>
        <h2 id="landing-gatekeep-title" class="landing-gatekeep__title">Know a hidden gem?</h2>
        <p class="lead">Add it to our listing.</p>
        <p v-if="shopCount" class="landing-gatekeep__count">
          Join <strong>{{ shopCount.toLocaleString('en-PH') }}</strong> cafés on the map
        </p>
        <div class="landing-gatekeep__actions">
          <NuxtLink class="landing-gatekeep__cta" to="/app/submit-cafe">
            <Plus :size="20" :stroke-width="2.75" aria-hidden="true" /> Add a café
          </NuxtLink>
          <p class="landing-gatekeep__note">
            <MapPin :size="14" :stroke-width="2.5" aria-hidden="true" /> Philippines only.
          </p>
        </div>
      </div>

      <!-- How adding works, as three tabs. Mirrors /app/submit-cafe: name, pin + hours, admin review. -->
      <div class="landing-gatekeep__steps">
        <div class="landing-gatekeep__doodle" aria-hidden="true">
          <DoodleCup />
        </div>
        <div class="landing-gatekeep__tabs" role="tablist" aria-label="How adding a café works">
          <button
            v-for="(step, index) in steps"
            :id="`gatekeep-tab-${index}`"
            :key="step.title"
            :ref="(el) => setTab(index, el)"
            type="button"
            role="tab"
            class="landing-gatekeep__tab"
            :class="{ 'is-on': active === index }"
            :aria-selected="active === index"
            aria-controls="gatekeep-panel"
            :tabindex="active === index ? 0 : -1"
            @click="active = index"
            @keydown="onKey($event, index)"
          >
            <span class="landing-gatekeep__num" aria-hidden="true">{{ index + 1 }}</span>
            {{ step.title }}
          </button>
        </div>
        <Transition name="gk" mode="out-in">
          <div
            id="gatekeep-panel"
            :key="active"
            class="landing-gatekeep__panel"
            role="tabpanel"
            :aria-labelledby="`gatekeep-tab-${active}`"
          >
            <span class="landing-gatekeep__icon" aria-hidden="true">
              <component :is="steps[active]!.icon" :size="26" :stroke-width="2.25" />
            </span>
            <p>{{ steps[active]!.body }}</p>
          </div>
        </Transition>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { BadgeCheck, Gem, MapPin, MapPinned, PenLine, Plus } from 'lucide-vue-next'
import type { ComponentPublicInstance } from 'vue'
import LandingSticker from '~/components/landing/LandingSticker.vue'
import DoodleCup from '~/components/landing/doodles/DoodleCup.vue'
import { countApprovedShops } from '~/utils/approved-shops'

const root = ref<HTMLElement | null>(null)
const { revealed } = useRevealOnScroll(root)
const supabase = useSupabaseClient()

// Same live count as the stats row. No number prints if it fails.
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

// The real submit flow: 1 Name (+ logo), 2 Pin, 3 Hours, then an admin approves it.
const steps = [
  { title: 'Name it', body: 'Café name and logo. Sign in first.', icon: PenLine },
  { title: 'Pin it', body: 'Drop the pin, then add hours.', icon: MapPinned },
  { title: 'Goes live', body: 'An admin checks it, then it’s on the map.', icon: BadgeCheck },
]

const active = ref(0)
const tabs: HTMLButtonElement[] = []
const setTab = (index: number, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLButtonElement) tabs[index] = el
}

// Tab pattern: arrows move between steps, Home/End jump to the ends.
const onKey = (event: KeyboardEvent, index: number) => {
  const last = steps.length - 1
  let next: number | null = null
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index === last ? 0 : index + 1
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index === 0 ? last : index - 1
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = last
  if (next === null) return
  event.preventDefault()
  active.value = next
  tabs[next]?.focus()
}
</script>

<style scoped>
.landing-gatekeep {
  padding-block: var(--space-2xl);
  border-top: 1px solid var(--color-rule-2);
  scroll-margin-top: var(--landing-header-height);
}

.landing-gatekeep__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-xl);
  align-items: center;
}

.landing-gatekeep__copy { min-width: 0; }
.landing-gatekeep__title { margin-top: var(--space-md); }
.landing-gatekeep__copy .lead { margin-top: var(--space-sm); }

.landing-gatekeep__count {
  margin-top: var(--space-md);
  font-size: var(--text-md);
  font-weight: 700;
}

.landing-gatekeep__count strong {
  padding: 0 8px;
  border: 1.5px solid var(--color-ink);
  border-radius: 8px;
  background: var(--color-paper-2);
  font-variant-numeric: tabular-nums;
}

.landing-gatekeep__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm) var(--space-md);
  margin-top: var(--space-lg);
}

.landing .landing-gatekeep__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 52px;
  padding: 0 var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-title);
  font-weight: 700;
  text-decoration: none;
  transition:
    background-color var(--dur-short) var(--ease-out),
    color var(--dur-short) var(--ease-out),
    rotate var(--dur-short) var(--ease-out),
    transform var(--dur-micro) var(--ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .landing .landing-gatekeep__cta:hover {
    background: var(--color-ink);
    color: var(--color-paper-2);
    rotate: -1.5deg;
  }
}

.landing .landing-gatekeep__cta:active { transform: scale(0.98); }

.landing .landing-gatekeep__cta:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 3px;
}

.landing-gatekeep__note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--color-ink-2);
  font-size: var(--text-sm);
  font-weight: 700;
}

.landing-gatekeep__note :deep(svg) { color: var(--color-accent); }

/* Steps card */
.landing-gatekeep__steps {
  position: relative;
  min-width: 0;
  padding: var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  rotate: 0.8deg;
}

.landing-gatekeep__doodle {
  position: absolute;
  top: -30px;
  right: 12px;
  width: 56px;
  rotate: 12deg;
}

.landing-gatekeep__tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-xs);
}

.landing-gatekeep__tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 72px;
  padding: var(--space-xs) 4px;
  border: 1.5px solid color-mix(in srgb, var(--color-ink) 30%, transparent);
  border-radius: 12px;
  background: var(--color-paper);
  color: var(--color-ink);
  font-family: inherit;
  font-size: var(--text-sm);
  font-weight: 700;
  line-height: 1.15;
  text-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition:
    background-color var(--dur-short) var(--ease-out),
    border-color var(--dur-short) var(--ease-out),
    rotate var(--dur-short) cubic-bezier(0.34, 1.56, 0.64, 1);
}

.landing-gatekeep__num {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50% 46% 52% 44%;
  background: var(--color-paper-2);
  font-size: var(--text-sm);
}

@media (hover: hover) and (pointer: fine) {
  .landing-gatekeep__tab:hover { border-color: var(--color-ink); }
}

.landing-gatekeep__tab.is-on {
  border-color: var(--color-ink);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  rotate: -2deg;
}

.landing-gatekeep__tab.is-on .landing-gatekeep__num { background: var(--color-ink); color: var(--color-paper-2); }

.landing-gatekeep__tab:focus-visible {
  outline: 3px solid var(--color-focus);
  outline-offset: 2px;
}

.landing-gatekeep__panel {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  min-height: 64px;
  margin-top: var(--space-md);
  padding: var(--space-sm) var(--space-md);
  border: 1.5px dashed color-mix(in srgb, var(--color-ink) 45%, transparent);
  border-radius: 12px;
  font-size: var(--text-md);
  font-weight: 700;
  line-height: 1.35;
}

.landing-gatekeep__icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50%;
  background: var(--color-focus);
  color: #fff;
}

.gk-enter-active { transition: opacity 200ms var(--ease-out), translate 200ms var(--ease-out); }
.gk-leave-active { transition: opacity 120ms ease-in; }
.gk-enter-from { opacity: 0; translate: 6px 0; }
.gk-leave-to { opacity: 0; }

@media (min-width: 840px) {
  .landing-gatekeep { padding-block: var(--space-3xl); }
  .landing-gatekeep__grid {
    grid-template-columns: minmax(0, 6fr) minmax(0, 5fr);
    column-gap: var(--space-2xl);
  }
  .landing-gatekeep__steps { padding: var(--space-xl) var(--space-lg) var(--space-lg); }
  .landing-gatekeep__doodle { width: 80px; top: -44px; }
  .landing-gatekeep__tab { font-size: var(--text-md); }
}

@media (prefers-reduced-motion: reduce) {
  .landing-gatekeep__steps,
  .landing-gatekeep__doodle,
  .landing-gatekeep__tab.is-on,
  .landing .landing-gatekeep__cta:hover { rotate: 0deg; }
  .landing .landing-gatekeep__cta:active { transform: none; }
  .gk-enter-from { translate: 0 0; }
}
</style>
