<template>
  <section class="onboarding-step" aria-labelledby="onboarding-step-3-title">
    <header class="onboarding-step__brand">
      <img
        src="/assets/kapedoko-horizontal-text_dark.png"
        alt="KapeDoko"
        width="120"
        height="26"
        class="onboarding-step__wordmark"
      />
    </header>

    <div class="onboarding-step__stage">
      <h1 id="onboarding-step-3-title" class="onboarding-step__title">Drop in on the map</h1>
      <ClientOnly>
        <OnboardingTeachMap :active="activeStep === 2" />
        <template #fallback>
          <div class="teach-map-slot" aria-hidden="true" />
        </template>
      </ClientOnly>

      <p class="onboarding-step__copy">
        Every cafe has an exact pin for directions. Events show up as teal pins.
      </p>
    </div>

    <div class="onboarding-step__footer">
      <OnboardingTicks :active-step="activeStep" :earned="earned" @go-to="emit('goTo', $event)" />
      <button type="button" class="onboarding-step__cta" @click="emit('complete')">
        {{ allEarned ? 'Card full · Let’s go!' : 'Let’s go!' }}
      </button>
    </div>
  </section>
</template>

<script lang="ts" setup>
import OnboardingTeachMap from '~/components/onboarding/OnboardingTeachMap.client.vue'
import OnboardingTicks from '~/components/onboarding/OnboardingTicks.vue'
import './onboarding-step.css'

const props = defineProps<{
  activeStep: number
  earned: boolean[]
}>()

const emit = defineEmits<{
  complete: []
  goTo: [step: number]
  earn: []
}>()

// Arriving at the map earns the last stamp.
watch(() => props.activeStep, (step) => { if (step === 2) emit('earn') }, { immediate: true })
const allEarned = computed(() => props.earned.every(Boolean))
</script>

<style scoped>
.teach-map-slot {
  height: min(42vh, 280px);
  min-height: 220px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}
</style>
