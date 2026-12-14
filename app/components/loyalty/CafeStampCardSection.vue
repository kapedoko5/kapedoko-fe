<template>
  <section
    v-if="shown.length"
    class="kd-cafe-stamp"
    :class="`kd-cafe-stamp--${variant}`"
    :aria-labelledby="`${uid}-title`"
  >
    <h3 :id="`${uid}-title`" class="kd-cafe-stamp__title">
      {{ shown.length > 1 ? 'Stamp cards' : 'Stamp card' }}
    </h3>

    <ul ref="listEl" class="kd-cafe-stamp__list">
      <li
        v-for="entry in shown"
        :key="entry.card.id"
        class="kd-cafe-stamp__item"
        :class="{ 'is-compact': compact, 'is-open': compact && isOpen(entry) }"
      >
        <!-- Narrow: a small card; tap to enlarge, tap again to shrink. -->
        <button
          v-if="compact"
          type="button"
          class="kd-cafe-stamp__facebtn"
          :aria-expanded="isOpen(entry)"
          :aria-label="`${isOpen(entry) ? 'Shrink' : 'Enlarge'} ${entry.card.name} card`"
          :tabindex="preview ? -1 : undefined"
          @click="toggle(entry)"
        >
          <span class="kd-cafe-stamp__scaler" :style="{ '--kd-s': isOpen(entry) ? openScale : COMPACT_SCALE }" aria-hidden="true">
            <span class="kd-cafe-stamp__scaled"><LoyaltyCardFace :card="faceFor(entry)" /></span>
          </span>
          <span class="kd-cafe-stamp__zoom" aria-hidden="true">
            <component :is="isOpen(entry) ? Minimize2 : Maximize2" :size="14" :stroke-width="2.5" />
          </span>
        </button>
        <div v-else class="kd-cafe-stamp__face" aria-hidden="true">
          <LoyaltyCardFace :card="faceFor(entry)" />
        </div>

        <div class="kd-cafe-stamp__copy">
          <p class="kd-cafe-stamp__name">{{ entry.card.name }}</p>
          <p v-if="entry.card.event_label" class="kd-cafe-stamp__event">{{ entry.card.event_label }}</p>
          <p class="kd-cafe-stamp__meta">
            {{ entry.card.total_stamps }} stamps<template v-if="until(entry)"> · until {{ until(entry) }}</template>
          </p>
          <p v-if="entry.rewards.length" class="kd-cafe-stamp__rewards">
            <span class="kd-cafe-stamp__sr">Rewards: </span>{{ cafeRewardsSummary(entry.rewards) }}
          </p>

          <NuxtLink
            v-if="mine(entry)"
            class="kd-cafe-stamp__btn kd-cafe-stamp__btn--quiet"
            to="/app/wallet"
            :tabindex="preview ? -1 : undefined"
          >
            <WalletCards :size="16" :stroke-width="2.25" aria-hidden="true" />
            In your wallet · {{ stampProgressLabel(mine(entry)!.enrollment.stamps, entry.card.total_stamps) }}
          </NuxtLink>
          <button
            v-else
            type="button"
            class="kd-cafe-stamp__btn"
            :disabled="joiningId === entry.card.id"
            :tabindex="preview ? -1 : undefined"
            :aria-describedby="!signedIn ? `${uid}-gate` : undefined"
            @click="add(entry)"
          >
            <Plus :size="16" :stroke-width="2.25" aria-hidden="true" />
            {{ joiningId === entry.card.id ? 'Adding…' : 'Add to wallet' }}
          </button>
          <p v-if="errors[entry.card.id]" class="kd-cafe-stamp__error" role="alert">{{ errors[entry.card.id] }}</p>
        </div>
      </li>
    </ul>

    <p v-if="!signedIn" :id="`${uid}-gate`" class="kd-cafe-stamp__hint">
      Sign in to keep your stamps. We’ll bring you back here.
    </p>
    <button
      v-if="hiddenCount > 0 || showAll"
      type="button"
      class="kd-cafe-stamp__more"
      :aria-expanded="showAll"
      :tabindex="preview ? -1 : undefined"
      @click="showAll = !showAll"
    >
      {{ showAll ? 'Show fewer cards' : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'card' : 'cards'}` }}
    </button>
    <p class="kd-cafe-stamp__sr" aria-live="polite">{{ announcement }}</p>
  </section>
</template>

<script lang="ts" setup>
import { Maximize2, Minimize2, Plus, WalletCards } from 'lucide-vue-next'
import LoyaltyCardFace from '~/components/loyalty/LoyaltyCardFace.vue'
import { isShopId } from '~/utils/approved-shops'
import { authUserId } from '~/utils/auth'
import {
  cafeLoyaltyReturnPath,
  cafeRewardsSummary,
  formatWalletDate,
  type CafeLoyaltyCard,
} from '~/utils/loyalty-customer'
import type { LoyaltyFaceView } from '~/utils/loyalty-face'
import { stampProgressLabel } from '~/utils/loyalty-wallet'

/**
 * "Stamp card" block on a cafe page / pane. Hidden when the cafe has no live card.
 * Guests get the sign-in gate (goToLogin back to this cafe); signed-in customers
 * add the card or jump to it in the wallet.
 */
const MAX_SHOWN = 2
/** Below this list width the cards show small and enlarge on tap. */
const COMPACT_BELOW = 470
/** The face is drawn at this width, then scaled. */
const FACE_PX = 320
const COMPACT_SCALE = 0.36

const props = withDefaults(defineProps<{
  cafeId: string
  cafeName: string
  variant?: 'sheet' | 'page'
  preview?: boolean
}>(), {
  variant: 'sheet',
  preview: false,
})

const uid = `kd-cafe-stamp-${useId()}`
const route = useRoute()
const user = useSupabaseUser()
const { goToLogin } = useAuth()
const { cardsFor, load: loadCards } = useLoyaltyCards()
const { itemForCard, ensureLoaded, join, joiningId } = useLoyaltyWallet()

const errors = ref<Record<string, string>>({})
const announcement = ref('')

const signedIn = computed(() => Boolean(authUserId(user.value)))
const validId = computed(() => isShopId(props.cafeId))
const cards = computed(() => (validId.value ? cardsFor(props.cafeId.trim()) : []))
const showAll = ref(false)
const shown = computed(() => (showAll.value ? cards.value : cards.value.slice(0, MAX_SHOWN)))
const hiddenCount = computed(() => Math.max(0, cards.value.length - MAX_SHOWN))

const listEl = ref<HTMLElement | null>(null)
const listWidth = ref(0)
const compact = computed(() => listWidth.value > 0 && listWidth.value < COMPACT_BELOW)
// Enlarged card fills the row (list width minus item padding and border).
const openScale = computed(() =>
  Math.min(1.15, Math.max(COMPACT_SCALE, (listWidth.value - 34) / FACE_PX)),
)
const openIds = ref<Set<string>>(new Set())
const isOpen = (entry: CafeLoyaltyCard) => openIds.value.has(entry.card.id)
const toggle = (entry: CafeLoyaltyCard) => {
  const next = new Set(openIds.value)
  if (!next.delete(entry.card.id)) next.add(entry.card.id)
  openIds.value = next
}

let resizeObserver: ResizeObserver | null = null
watch(listEl, (el) => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (!el || !import.meta.client) return
  listWidth.value = el.clientWidth
  resizeObserver = new ResizeObserver(([e]) => {
    if (e) listWidth.value = Math.round(e.contentRect.width)
  })
  resizeObserver.observe(el)
}, { flush: 'post' })
onBeforeUnmount(() => resizeObserver?.disconnect())

const mine = (entry: CafeLoyaltyCard) => (signedIn.value ? itemForCard(entry.card.id) : null)
const until = (entry: CafeLoyaltyCard) => formatWalletDate(entry.card.ends_at)

const faceFor = (entry: CafeLoyaltyCard): LoyaltyFaceView => ({
  name: entry.card.name,
  eventLabel: entry.card.event_label,
  backgroundKey: entry.card.background_key,
  textHex: entry.card.text_hex,
  accentHex: entry.card.accent_hex,
  scrim: entry.card.scrim,
  stamps: mine(entry)?.enrollment.stamps ?? 0,
  totalStamps: entry.card.total_stamps,
  cafeName: props.cafeName,
})

const add = async (entry: CafeLoyaltyCard) => {
  if (props.preview) return
  errors.value = { ...errors.value, [entry.card.id]: '' }
  if (!signedIn.value) {
    await goToLogin(cafeLoyaltyReturnPath(route.fullPath, props.cafeId.trim()))
    return
  }
  try {
    await join(entry.card.id)
    announcement.value = `${entry.card.name} added to your wallet.`
  } catch (err) {
    errors.value = {
      ...errors.value,
      [entry.card.id]: err instanceof Error ? err.message : 'Could not add this card. Try again.',
    }
  }
}

watch(
  () => props.cafeId,
  (id) => {
    if (import.meta.client && isShopId(id)) void loadCards(id.trim())
  },
  { immediate: true },
)

// Know which cards are already in the wallet (once per account).
watch(
  [signedIn, () => cards.value.length],
  ([isIn, count]) => {
    if (import.meta.client && isIn && count && !props.preview) void ensureLoaded()
  },
  { immediate: true },
)
</script>

<style scoped>
.kd-cafe-stamp {
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--cafe-text, var(--kd-ink));
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-cafe-stamp--sheet {
  margin-top: 28px;
  margin-bottom: 28px;
}

.kd-cafe-stamp--page {
  padding: 24px 20px 28px;
  background: var(--cafe-background, #f2f2f2);
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
}

.kd-cafe-stamp__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.2;
}

.kd-cafe-stamp__list {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-cafe-stamp__item {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
}

/* The card always sits above its copy. Only a genuinely wide container (the
   item itself, not the viewport) puts them side by side. */
.kd-cafe-stamp__face {
  width: 100%;
  max-width: 360px;
  min-width: 0;
}

/* Narrow: small card beside its copy; tap the card to enlarge it. */
.kd-cafe-stamp__item.is-compact {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 14px;
  padding: 12px;
}

.kd-cafe-stamp__item.is-compact.is-open {
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}

.kd-cafe-stamp__item.is-compact:not(.is-open) .kd-cafe-stamp__btn {
  align-self: stretch;
  padding: 0 10px;
  font-size: 0.75rem;
  text-wrap: balance;
}

.kd-cafe-stamp__facebtn {
  position: relative;
  display: block;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: none;
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kd-cafe-stamp__facebtn:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 3px;
}

.kd-cafe-stamp__scaler {
  display: block;
  width: calc(320px * var(--kd-s, 0.36));
  height: calc(320px / 1.586 * var(--kd-s, 0.36));
  overflow: hidden;
  border-radius: 12px;
  transition: --kd-s 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.kd-cafe-stamp__scaled {
  display: block;
  width: 320px;
  transform: scale(var(--kd-s, 0.36));
  transform-origin: 0 0;
}

.kd-cafe-stamp__zoom {
  position: absolute;
  right: 4px;
  bottom: 4px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 30%, transparent);
  border-radius: 8px;
  background: #faf8f5;
  color: var(--kd-ink);
}

@media (prefers-reduced-motion: reduce) {
  .kd-cafe-stamp__scaler {
    transition: none;
  }
}

@container (min-width: 640px) {
  .kd-cafe-stamp__item {
    grid-template-columns: 300px minmax(0, 1fr);
    gap: 20px;
  }
}

.kd-cafe-stamp__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.kd-cafe-stamp__copy p {
  margin: 0;
}

.kd-cafe-stamp__name {
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.kd-cafe-stamp__event,
.kd-cafe-stamp__meta,
.kd-cafe-stamp__rewards {
  font-size: 0.8125rem;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.kd-cafe-stamp__event {
  font-weight: 700;
}

.kd-cafe-stamp__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  align-self: flex-start;
  min-height: 44px;
  margin-top: 10px;
  padding: 0 18px;
  border: 1px solid var(--cafe-button, var(--kd-accent));
  border-radius: 16px;
  background: var(--cafe-button, var(--kd-accent));
  color: var(--cafe-on-button, var(--kd-ink));
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kd-cafe-stamp__btn--quiet {
  border-color: color-mix(in srgb, var(--kd-ink) 34%, transparent);
  background: transparent;
  color: var(--kd-ink);
  font-variant-numeric: tabular-nums;
}

.kd-cafe-stamp__btn:disabled {
  cursor: progress;
  opacity: 0.7;
}

.kd-cafe-stamp__btn:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-cafe-stamp__more {
  align-self: flex-start;
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.kd-cafe-stamp__more:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.kd-cafe-stamp__hint {
  margin: 0;
  font-size: 0.75rem;
  line-height: 1.35;
}

.kd-cafe-stamp__error {
  margin-top: 4px !important;
  color: var(--kd-destructive);
  font-size: 0.75rem;
  font-weight: 700;
}

.kd-cafe-stamp__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>

<style>
/* Registered so the card size can animate smoothly (unscoped at-rule). */
@property --kd-s {
  syntax: '<number>';
  inherits: true;
  initial-value: 0.36;
}
</style>
