<template>
  <section
    id="pov"
    ref="root"
    class="landing-pov landing-reveal"
    :class="{ 'is-revealed': revealed, 'is-open': open }"
    aria-label="Pick your view"
  >
    <div class="landing-container">
      <div class="landing-pov__questions">
        <button
          v-for="(item, index) in questions"
          :id="`landing-pov-q-${item.id}`"
          :key="item.id"
          :ref="(el) => setButton(item.id, el)"
          type="button"
          class="landing-pov__question"
          :class="[`landing-pov__question--${item.id}`, { 'is-active': open === item.id, 'is-dim': open && open !== item.id }]"
          :style="{ '--tilt': index ? '1deg' : '-1deg' }"
          :aria-expanded="open === item.id"
          :aria-controls="`landing-pov-panel-${item.id}`"
          @click="toggle(item.id)"
        >
          <span class="landing-pov__icon" aria-hidden="true">
            <component :is="item.icon" :size="22" :stroke-width="2.25" />
          </span>
          <span class="landing-pov__text">{{ item.question }}</span>
          <ChevronDown class="landing-pov__chev" :size="22" :stroke-width="2.5" aria-hidden="true" />
        </button>
      </div>
    </div>

    <Transition name="pov" mode="out-in">
      <div
        v-if="open"
        :id="`landing-pov-panel-${open}`"
        :key="open"
        class="landing-pov__panel"
        role="region"
        :aria-labelledby="`landing-pov-q-${open}`"
        @keydown.esc="close"
      >
        <LandingOwnerPov v-if="open === 'owner'" />
        <template v-else>
          <LandingFilterSpotlight />
          <LandingVibeSpotlight />
          <LandingGatekeep />
        </template>
        <div class="landing-container landing-pov__back-row">
          <button type="button" class="landing-pov__back" @click="close">
            <ArrowUp :size="18" :stroke-width="2.5" aria-hidden="true" /> Back to the questions
          </button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<script lang="ts" setup>
import { ArrowUp, ChevronDown, Coffee, Store } from 'lucide-vue-next'
import type { ComponentPublicInstance } from 'vue'
import LandingFilterSpotlight from '~/components/landing/LandingFilterSpotlight.vue'
import LandingGatekeep from '~/components/landing/LandingGatekeep.vue'
import LandingOwnerPov from '~/components/landing/LandingOwnerPov.vue'
import LandingVibeSpotlight from '~/components/landing/LandingVibeSpotlight.vue'

type PovId = 'owner' | 'lover'

const questions: { id: PovId; question: string; icon: typeof Store }[] = [
  { id: 'owner', question: 'Are you a café owner?', icon: Store },
  { id: 'lover', question: 'Are you a café lover?', icon: Coffee },
]

const root = ref<HTMLElement | null>(null)
const { revealed } = useRevealOnScroll(root)

// Shared with LandingHeader so its links can open a view.
const open = useState<PovId | null>('landing-pov', () => null)

const buttons: Partial<Record<PovId, HTMLButtonElement>> = {}
const setButton = (id: PovId, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLButtonElement) buttons[id] = el
}

const toggle = (id: PovId) => {
  open.value = open.value === id ? null : id
}

const close = () => {
  const was = open.value
  open.value = null
  if (!was) return
  const button = buttons[was]
  button?.focus()
  button?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
</script>

<style scoped>
.landing-pov {
  padding-block: var(--space-2xl) var(--space-xl);
  border-top: 1px solid var(--color-rule-2);
  scroll-margin-top: var(--landing-header-height);
}

.landing-pov__questions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-md);
}

.landing-pov__question {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  min-height: 96px;
  padding: var(--space-lg);
  border: 2px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  color: var(--color-ink);
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: var(--display-weight);
  line-height: 1.1;
  text-align: left;
  cursor: pointer;
  rotate: var(--tilt);
  -webkit-tap-highlight-color: transparent;
  transition:
    background-color var(--dur-short) var(--ease-out),
    opacity var(--dur-short) var(--ease-out),
    rotate var(--dur-short) var(--ease-out);
}

.landing-pov__icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1.5px solid var(--color-ink);
  border-radius: 50% 46% 52% 44%;
  background: var(--color-accent);
  color: var(--color-accent-ink);
}

.landing-pov__question--owner .landing-pov__icon { background: var(--color-focus); color: #fff; }

.landing-pov__text { flex: 1 1 auto; min-width: 0; }

.landing-pov__chev {
  flex: 0 0 auto;
  transition: transform var(--dur-short) var(--ease-out);
}

.landing-pov__question.is-active {
  background: var(--color-accent);
  color: var(--color-accent-ink);
  rotate: 0deg;
}

.landing-pov__question.is-active .landing-pov__icon { background: var(--color-paper-2); color: var(--color-ink); }
.landing-pov__question.is-active .landing-pov__chev { transform: rotate(180deg); }
.landing-pov__question.is-dim { opacity: 0.6; }

@media (hover: hover) and (pointer: fine) {
  .landing-pov__question:hover { rotate: 0deg; opacity: 1; }
}

.landing-pov__question:active { transform: scale(0.99); }

.landing-pov__question:focus-visible,
.landing-pov__back:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 3px;
}

.landing-pov__back-row { padding-bottom: var(--space-md); }

.landing-pov__back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-focus);
  font-family: inherit;
  font-size: var(--text-title);
  font-weight: 700;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  cursor: pointer;
}

.landing-pov__back:hover { color: var(--color-ink); }

.pov-enter-active { transition: opacity 320ms var(--ease-out), translate 320ms var(--ease-out); }
.pov-leave-active { transition: opacity 160ms ease-in; }
.pov-enter-from { opacity: 0; translate: 0 12px; }
.pov-leave-to { opacity: 0; }

@media (min-width: 840px) {
  .landing-pov { padding-block: var(--space-3xl) var(--space-xl); }
  .landing-pov__questions { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-lg); }
  .landing-pov__question { min-height: 140px; padding: var(--space-xl); font-size: var(--text-2xl); }
}

@media (prefers-reduced-motion: reduce) {
  .landing-pov__question,
  .landing-pov__question:hover { rotate: 0deg; }
  .landing-pov__question:active { transform: none; }
  .pov-enter-from { translate: 0 0; }
}
</style>
