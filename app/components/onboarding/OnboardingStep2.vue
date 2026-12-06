<template>
  <section class="onboarding-step" aria-labelledby="onboarding-step-2-title">
    <header class="onboarding-step__brand">
      <img src="/assets/kapedoko-horizontal-text_dark.png" alt="KapeDoko" width="120" height="26" class="onboarding-step__wordmark" />
    </header>

    <div class="onboarding-step__stage">
      <h1 id="onboarding-step-2-title" class="onboarding-step__title">What’s your vibe?</h1>

      <div class="teach-vibe__stickers" role="group" aria-label="Try a sample vibe">
        <VibeSticker
          v-for="(vibe, index) in vibes"
          :key="vibe.id"
          :label="vibe.label"
          :lucide-icon="vibe.lucideIcon"
          :color="vibe.color"
          :index="index"
          :pressed="picked === vibe.id"
          @click="pick(vibe.id)"
        />
      </div>

      <div class="teach-vibe__bag" aria-live="polite">
        <p class="teach-vibe__name">Sample cafe</p>
        <Transition name="teach-vibe" mode="out-in">
          <span v-if="!pickedVibe" key="none" class="teach-vibe__empty">No vibe stamped yet</span>
          <span v-else :key="pickedVibe.id" class="teach-vibe__stamp" :style="vibeTagColorStyle(pickedVibe.color)">
            <component :is="vibeTagLucideComponent(pickedVibe.lucideIcon)" :size="14" :stroke-width="2.25" aria-hidden="true" />
            {{ pickedVibe.label }}
          </span>
        </Transition>
      </div>

      <p class="onboarding-step__copy">
        Tap one. Owners stamp up to five vibes on their cafe, and Today’s vibe on Home finds them.
      </p>
    </div>

    <div class="onboarding-step__footer">
      <OnboardingTicks :active-step="activeStep" :earned="earned" @go-to="emit('goTo', $event)" />
      <button type="button" class="onboarding-step__cta" @click="emit('next')">Next</button>
    </div>
  </section>
</template>

<script lang="ts" setup>
import OnboardingTicks from '~/components/onboarding/OnboardingTicks.vue'
import VibeSticker from '~/components/vibe/VibeSticker.vue'
import { LANDING_FALLBACK_VIBES } from '~/data/landing-samples'
import { vibeTagColorStyle, vibeTagLucideComponent } from '~/utils/admin-vibe-tags'
import './onboarding-step.css'

defineProps<{ activeStep: number; earned: boolean[] }>()
const emit = defineEmits<{ next: []; goTo: [step: number]; earn: [] }>()

const vibes = LANDING_FALLBACK_VIBES.slice(0, 4)
const picked = ref<string | null>(null)
const pick = (id: string) => {
  picked.value = id
  emit('earn')
}
const pickedVibe = computed(() => vibes.find((vibe) => vibe.id === picked.value) ?? null)
</script>

<style scoped>
.teach-vibe__stickers {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 16px;
  padding: 8px 6px 4px;
}

.teach-vibe__bag {
  display: grid;
  gap: 8px;
  margin-top: 14px;
  padding: 14px 16px 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: var(--kd-stock);
}

.teach-vibe__name { margin: 0; font-size: 1.1rem; font-weight: 700; letter-spacing: -0.03em; }

.teach-vibe__empty { font-size: 0.75rem; font-weight: 600; color: var(--kd-ink-50); }

.teach-vibe__stamp {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  border: 1px solid var(--vibe-color, var(--kd-accent));
  border-radius: 8px;
  background: color-mix(in srgb, var(--vibe-color, #d9793b) 22%, var(--kd-stock));
  font-size: 0.75rem;
  font-weight: 700;
  rotate: -1.4deg;
}
.teach-vibe__stamp :deep(svg) { color: var(--vibe-color, var(--kd-accent)); }

.teach-vibe-enter-active, .teach-vibe-leave-active { transition: opacity 160ms ease-out, scale 260ms cubic-bezier(0.34, 1.56, 0.64, 1); }
.teach-vibe-enter-from { opacity: 0; scale: 1.3; }
.teach-vibe-leave-to { opacity: 0; scale: 0.9; }

@media (prefers-reduced-motion: reduce) {
  .teach-vibe__stamp { rotate: 0deg; }
  .teach-vibe-enter-active, .teach-vibe-leave-active { transition: none; }
}
</style>
