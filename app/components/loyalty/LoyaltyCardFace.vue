<template>
  <article
    class="kd-loyalty-face"
    :class="{ 'has-image': Boolean(backgroundSrc), 'has-scrim': Boolean(backgroundSrc) && card.scrim }"
    :style="faceStyle"
    :aria-label="ariaLabel"
  >
    <img
      v-if="backgroundSrc"
      class="kd-loyalty-face__art"
      :src="backgroundSrc"
      alt=""
      decoding="async"
      draggable="false"
    />
    <span v-if="backgroundSrc && card.scrim" class="kd-loyalty-face__scrim" aria-hidden="true" />

    <div class="kd-loyalty-face__body">
      <header class="kd-loyalty-face__top">
        <span v-if="logoSrc" class="kd-loyalty-face__logo">
          <img :src="logoSrc" alt="" width="32" height="32" decoding="async" />
        </span>
        <span v-if="card.cafeName" class="kd-loyalty-face__cafe">{{ card.cafeName }}</span>
        <span class="kd-loyalty-face__progress" aria-hidden="true">
          <strong>{{ progressStamps }}</strong>/{{ total }}
        </span>
      </header>

      <div class="kd-loyalty-face__badge-slot">
        <slot name="badge" />
      </div>

      <footer class="kd-loyalty-face__title">
        <p v-if="card.eventLabel" class="kd-loyalty-face__event">{{ card.eventLabel }}</p>
        <h3 class="kd-loyalty-face__name">{{ card.name }}</h3>
      </footer>
    </div>
  </article>
</template>

<script lang="ts" setup>
import { parseCafeThemeHex } from '~/utils/cafe-theme'
import { loyaltyFaceFillHex, LOYALTY_SCRIM_ALPHA, type LoyaltyFaceView } from '~/utils/loyalty-face'
import { stampProgressLabel } from '~/utils/loyalty-wallet'
import { publicObjectUrl } from '~/utils/shop-mapper'

/**
 * Front of a stamp card: owner art, name, event, cafe, and progress.
 * Shared by the owner builder, the wallet, and the counter.
 * Slot `badge`: optional mark under the top row (e.g. "Ended", "In your wallet").
 */
const props = defineProps<{
  card: LoyaltyFaceView
}>()

const config = useRuntimeConfig()
const publicBase = String(config.public.r2PublicBaseUrl || '')

const backgroundSrc = computed(() =>
  props.card.backgroundSrc || publicObjectUrl(props.card.backgroundKey, publicBase),
)
const logoSrc = computed(() =>
  props.card.cafeLogoSrc || publicObjectUrl(props.card.cafeLogoKey, publicBase),
)
const textHex = computed(() => parseCafeThemeHex(props.card.textHex) ?? '#FFFFFF')
const accentHex = computed(() => parseCafeThemeHex(props.card.accentHex) ?? '#D9793B')
const total = computed(() => Math.max(0, Math.floor(props.card.totalStamps) || 0))
const progressStamps = computed(() => Math.min(total.value, Math.max(0, Math.floor(props.card.stamps) || 0)))

const faceStyle = computed(() => ({
  '--kd-loyalty-text': textHex.value,
  '--kd-loyalty-accent': accentHex.value,
  '--kd-loyalty-fill': loyaltyFaceFillHex(textHex.value),
  '--kd-loyalty-scrim': String(LOYALTY_SCRIM_ALPHA),
}))

const ariaLabel = computed(() => {
  const parts = [`${props.card.name} stamp card`]
  if (props.card.eventLabel) parts.push(props.card.eventLabel)
  if (props.card.cafeName) parts.push(props.card.cafeName)
  parts.push(`${stampProgressLabel(progressStamps.value, total.value)} stamps`)
  return parts.join(', ')
})
</script>

<style scoped>
.kd-loyalty-face {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  aspect-ratio: 1.586;
  overflow: hidden;
  container-type: inline-size;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: var(--kd-loyalty-fill);
  color: var(--kd-loyalty-text);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-loyalty-face__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  user-select: none;
}

.kd-loyalty-face__scrim {
  position: absolute;
  inset: 0;
  background: #1c1917;
  opacity: var(--kd-loyalty-scrim);
}

.kd-loyalty-face__body {
  position: relative;
  box-sizing: border-box;
  display: grid;
  grid-template-rows: auto 1fr auto;
  height: 100%;
  padding: clamp(12px, 5.5cqw, 22px);
  gap: 8px;
}

.kd-loyalty-face__top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.kd-loyalty-face__logo {
  flex: 0 0 auto;
  width: clamp(24px, 9cqw, 36px);
  height: clamp(24px, 9cqw, 36px);
  overflow: hidden;
  border-radius: 8px;
  background: #faf8f5;
}

.kd-loyalty-face__logo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.kd-loyalty-face__cafe {
  min-width: 0;
  overflow: hidden;
  font-size: clamp(0.6875rem, 3.4cqw, 0.85rem);
  font-weight: 700;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kd-loyalty-face__progress {
  flex: 0 0 auto;
  margin-left: auto;
  font-size: clamp(0.75rem, 3.8cqw, 0.95rem);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.kd-loyalty-face__progress strong {
  font-size: clamp(1rem, 6cqw, 1.5rem);
  font-weight: 700;
}

.kd-loyalty-face__badge-slot:empty {
  display: none;
}

.kd-loyalty-face__badge-slot {
  align-self: start;
}

.kd-loyalty-face__title {
  grid-row: 3;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.kd-loyalty-face__event,
.kd-loyalty-face__name {
  margin: 0;
  overflow-wrap: anywhere;
}

.kd-loyalty-face__event {
  font-size: clamp(0.6875rem, 3.4cqw, 0.85rem);
  font-weight: 700;
  line-height: 1.2;
}

.kd-loyalty-face__event::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 2px;
  background: var(--kd-loyalty-accent);
  vertical-align: 0.05em;
}

.kd-loyalty-face__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: clamp(1.05rem, 8cqw, 1.9rem);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
}
</style>
