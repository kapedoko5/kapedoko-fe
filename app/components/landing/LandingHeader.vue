<template>
  <header ref="headerRef" class="landing-header" :class="{ 'is-over-video': overVideo }">
    <div class="landing-container landing-header__bar">
      <button type="button" class="landing-header__brand" @click="scrollTo('top')">
        <img
          :src="overVideo ? '/assets/kapedoko-horizontal-text_light.png' : '/assets/kapedoko-horizontal-text_dark.png'"
          alt="kapé DOKO"
          width="120"
          height="26"
          class="landing-header__wordmark"
        />
      </button>
      <nav class="landing-header__nav" aria-label="Landing">
        <button type="button" class="landing-header__link" @click="openPov('owner')">
          For owners
        </button>
        <button type="button" class="landing-header__link" @click="openPov('lover')">
          For cafe lovers
        </button>
        <LandingOpen />
      </nav>
    </div>
  </header>
</template>

<script lang="ts" setup>
import LandingOpen from '~/components/landing/LandingOpen.vue'

// Over the hero video the header is see-through; any real scroll brings the paper back.
const heroVideo = useState('landing-hero-video', () => false)
const headerRef = ref<HTMLElement | null>(null)
const scrolled = ref(false)
const overVideo = computed(() => heroVideo.value && !scrolled.value)
const SCROLL_AT = 16

let scroller: HTMLElement | null = null
const onScroll = () => {
  scrolled.value = (scroller?.scrollTop ?? 0) > SCROLL_AT
}

onMounted(() => {
  scroller = headerRef.value?.closest<HTMLElement>('.ion-page') ?? null
  scroller?.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})

onBeforeUnmount(() => scroller?.removeEventListener('scroll', onScroll))

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Opens a view in LandingPov, then scrolls to the questions.
const pov = useState<'owner' | 'lover' | null>('landing-pov', () => null)
const openPov = (id: 'owner' | 'lover') => {
  pov.value = id
  scrollTo('pov')
}

const scrollTo = (id: string) => {
  const node = document.getElementById(id)
  node?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
}
</script>

<style scoped>
.landing-header {
  position: sticky;
  top: 0;
  z-index: var(--z-sticky-nav);
  /* The hero slides under the header (it pads itself down by the same amount). */
  margin-bottom: calc(-1 * var(--landing-header-height));
  background: var(--color-paper);
  border-bottom: var(--rule-hair) solid var(--color-rule-2);
  transition: background-color 200ms ease, border-color 200ms ease;
}

.landing-header.is-over-video {
  background: transparent;
  border-bottom-color: transparent;
}

.landing-header.is-over-video .landing-header__link,
.landing-header.is-over-video .landing-header__brand:hover {
  color: var(--color-paper);
}

.landing-header.is-over-video .landing-header__link:hover { color: var(--color-accent); }

.landing-header.is-over-video .landing-header__link:focus-visible,
.landing-header.is-over-video .landing-header__brand:focus-visible {
  outline-color: var(--color-paper);
}

.landing-header__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  min-height: var(--landing-header-height);
  padding-block: max(var(--space-sm), env(safe-area-inset-top)) var(--space-sm);
}

.landing-header__brand {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.landing-header__wordmark {
  display: block;
  width: 120px;
  height: 26px;
  object-fit: contain;
  object-position: left center;
}

.landing-header__nav {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  flex: 0 0 auto;
}

.landing-header__link {
  display: none;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-focus);
  font-family: inherit;
  font-size: var(--text-title);
  font-weight: 700;
  line-height: 1.3;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  white-space: nowrap;
  cursor: pointer;
}

.landing-header__link:hover,
.landing-header__brand:hover {
  color: var(--color-ink);
}

.landing-header__link:active {
  transform: translateY(1px);
}

.landing-header__link:focus-visible,
.landing-header__brand:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 3px;
}

.landing-header__link:disabled,
.landing-header__brand:disabled,
.landing-header__link[aria-disabled='true'],
.landing-header__brand[aria-disabled='true'] {
  opacity: 0.55;
  cursor: not-allowed;
  transform: none;
}

@media (min-width: 600px) {
  .landing-header__link {
    display: inline-flex;
    align-items: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .landing-header { transition: none; }
  .landing-header__link:active {
    transform: none;
  }
}
</style>
