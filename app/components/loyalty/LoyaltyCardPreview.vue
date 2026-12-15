<template>
  <div class="kd-loyalty-preview" :class="{ 'is-flipped': isFlipped }">
    <div class="kd-loyalty-preview__stage">
      <div class="kd-loyalty-preview__card">
        <div
          class="kd-loyalty-preview__side kd-loyalty-preview__side--front"
          :aria-hidden="isFlipped ? 'true' : undefined"
          :inert="isFlipped || undefined"
        >
          <LoyaltyCardFace :card="card">
            <template v-if="$slots.badge" #badge>
              <slot name="badge" />
            </template>
          </LoyaltyCardFace>
        </div>
        <div
          class="kd-loyalty-preview__side kd-loyalty-preview__side--back"
          :aria-hidden="isFlipped ? undefined : 'true'"
          :inert="!isFlipped || undefined"
        >
          <LoyaltyCardBack :card="card">
            <template v-if="$slots.qr" #qr>
              <slot name="qr" />
            </template>
          </LoyaltyCardBack>
        </div>
      </div>
    </div>
    <button
      v-if="showToggle"
      type="button"
      class="kd-loyalty-preview__flip"
      :aria-pressed="isFlipped"
      @click="toggle"
    >
      <RotateCcw :size="16" :stroke-width="2.25" aria-hidden="true" />
      {{ isFlipped ? 'Show front' : 'Show back' }}
    </button>
  </div>
</template>

<script lang="ts" setup>
import { RotateCcw } from 'lucide-vue-next'
import LoyaltyCardBack from '~/components/loyalty/LoyaltyCardBack.vue'
import LoyaltyCardFace from '~/components/loyalty/LoyaltyCardFace.vue'
import type { LoyaltyCardView } from '~/utils/loyalty-face'

/**
 * Front + back of a stamp card with a flip control. 3D flip normally; a ~150ms
 * crossfade under prefers-reduced-motion. `v-model:flipped` is optional.
 * Slots `badge` (front) and `qr` (back) pass through.
 */
const props = withDefaults(defineProps<{
  card: LoyaltyCardView
  flipped?: boolean
  showToggle?: boolean
}>(), {
  flipped: undefined,
  showToggle: true,
})

const emit = defineEmits<{
  'update:flipped': [value: boolean]
}>()

const localFlipped = ref(false)
const isFlipped = computed(() => (props.flipped === undefined ? localFlipped.value : props.flipped))

const toggle = () => {
  const next = !isFlipped.value
  localFlipped.value = next
  emit('update:flipped', next)
}
</script>

<style scoped>
.kd-loyalty-preview {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.kd-loyalty-preview__stage {
  width: 100%;
  perspective: 1400px;
}

.kd-loyalty-preview__card {
  position: relative;
  width: 100%;
  transform-style: preserve-3d;
  transition: transform 560ms cubic-bezier(0.16, 1, 0.3, 1);
}

.kd-loyalty-preview.is-flipped .kd-loyalty-preview__card {
  transform: rotateY(180deg);
}

.kd-loyalty-preview__side {
  width: 100%;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.kd-loyalty-preview__side--back {
  position: absolute;
  inset: 0;
  transform: rotateY(180deg);
}

.kd-loyalty-preview__flip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--kd-primary);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-primary);
  font: inherit;
  font-size: 0.7875rem;
  font-weight: 700;
  cursor: pointer;
}

.kd-loyalty-preview__flip:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .kd-loyalty-preview__flip:hover {
    background: color-mix(in srgb, var(--kd-primary) 10%, #faf8f5);
  }
}

:root.is-android .kd-loyalty-preview__flip {
  min-height: 48px;
}

@media (prefers-reduced-motion: reduce) {
  .kd-loyalty-preview__card,
  .kd-loyalty-preview.is-flipped .kd-loyalty-preview__card {
    transform: none;
    transition: none;
  }

  .kd-loyalty-preview__side {
    backface-visibility: visible;
    -webkit-backface-visibility: visible;
    transition: opacity 150ms linear, visibility 0s linear 150ms;
  }

  .kd-loyalty-preview__side--back {
    transform: none;
    opacity: 0;
    visibility: hidden;
  }

  .kd-loyalty-preview.is-flipped .kd-loyalty-preview__side--back {
    opacity: 1;
    visibility: visible;
    transition: opacity 150ms linear, visibility 0s;
  }

  .kd-loyalty-preview.is-flipped .kd-loyalty-preview__side--front {
    opacity: 0;
    visibility: hidden;
  }

  .kd-loyalty-preview:not(.is-flipped) .kd-loyalty-preview__side--front {
    transition: opacity 150ms linear, visibility 0s;
  }
}
</style>
