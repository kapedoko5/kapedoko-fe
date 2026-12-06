<template>
  <section class="onboarding-step" aria-labelledby="onboarding-step-1-title">
    <header class="onboarding-step__brand">
      <img src="/assets/kapedoko-horizontal-text_dark.png" alt="KapeDoko" width="120" height="26" class="onboarding-step__wordmark" />
    </header>

    <div class="onboarding-step__stage">
      <h1 id="onboarding-step-1-title" class="onboarding-step__title">Press the stamps</h1>

      <div class="teach-bag">
        <div class="teach-bag__mast">
          <span class="teach-bag__logo" aria-hidden="true">
            <img src="/assets/kapedoko-logo_dark.png" alt="" width="40" height="40" class="teach-bag__mark" />
          </span>
          <p class="teach-bag__name">On each cafe</p>
        </div>

        <div class="teach-bag__lines">
          <span class="teach-bag__hours">
            <Clock :size="14" :stroke-width="2.25" aria-hidden="true" />
            Hours <strong>Open now · closes 10pm</strong>
          </span>
          <div class="teach-bag__marks">
            <button
              v-for="(stamp, i) in stamps"
              :key="stamp.noun"
              type="button"
              class="teach-bag__stamp"
              :class="{ 'is-pressed': pressed[i] }"
              :style="{ '--tilt': stamp.tilt }"
              :aria-pressed="pressed[i]"
              :aria-label="`${stamp.noun}: ${pressed[i] ? 'Yes' : 'tap to press'}`"
              @click="press(i)"
            >
              <span class="teach-bag__noun">
                <component :is="stamp.icon" :size="15" :stroke-width="2.25" aria-hidden="true" />
                {{ stamp.noun }}
              </span>
              <span class="teach-bag__word">{{ pressed[i] ? 'Yes' : 'Tap' }}</span>
            </button>
          </div>
        </div>
      </div>

      <p class="onboarding-step__copy" aria-live="polite">
        {{ done ? 'That’s how every cafe reads: WiFi, outlets, hours. No stamp yet means Unknown, never a guess.' : 'Every cafe wears WiFi and outlet stamps. Tap both to press them.' }}
      </p>
    </div>

    <div class="onboarding-step__footer">
      <OnboardingTicks :active-step="activeStep" :earned="earned" @go-to="emit('goTo', $event)" />
      <button type="button" class="onboarding-step__cta" @click="emit('next')">Next</button>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { Clock, Plug, Wifi } from 'lucide-vue-next'
import OnboardingTicks from '~/components/onboarding/OnboardingTicks.vue'
import './onboarding-step.css'

defineProps<{ activeStep: number; earned: boolean[] }>()
const emit = defineEmits<{ next: []; goTo: [step: number]; earn: [] }>()

const stamps = [
  { noun: 'WiFi', icon: Wifi, tilt: '-1.4deg' },
  { noun: 'Outlets', icon: Plug, tilt: '1.6deg' },
]
const pressed = ref([false, false])
const done = computed(() => pressed.value.every(Boolean))
const press = (i: number) => {
  pressed.value[i] = true
  if (done.value) emit('earn')
}
</script>

<style scoped>
.teach-bag {
  margin-top: 16px;
  padding: 16px 16px 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: var(--kd-stock);
}
.teach-bag__mast { display: flex; align-items: center; gap: 10px; }
.teach-bag__logo {
  display: flex; align-items: center; justify-content: center;
  width: 40px; height: 40px; overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 8px;
}
.teach-bag__mark { width: 100%; height: 100%; padding: 4px; object-fit: contain; }
.teach-bag__name { margin: 0; font-size: 1.325rem; font-weight: 700; line-height: 1.05; letter-spacing: -0.03em; }
.teach-bag__lines {
  display: flex; flex-direction: column; gap: 8px; margin-top: 10px; padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}
.teach-bag__hours { display: inline-flex; align-items: baseline; gap: 6px; font-size: 0.7875rem; }
.teach-bag__hours :deep(svg) { color: var(--kd-accent); transform: translateY(2px); }
.teach-bag__marks { display: flex; flex-wrap: wrap; gap: 8px 10px; padding: 4px 4px 6px 0; }

.teach-bag__stamp {
  display: grid; gap: 2px; min-width: 120px; min-height: 56px; padding: 10px 12px 9px;
  border: 1.5px dashed color-mix(in srgb, var(--kd-ink) 40%, transparent);
  border-radius: 8px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit; text-align: left; cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transform: rotate(var(--tilt));
  animation: teach-nudge 1.8s ease-in-out infinite;
}
.teach-bag__stamp.is-pressed {
  border-style: solid;
  border-color: color-mix(in srgb, var(--kd-ink) 34%, transparent);
  background: color-mix(in srgb, var(--kd-accent) 16%, var(--kd-stock));
  animation: teach-stamp-press 520ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.teach-bag__stamp:focus-visible { outline: 2px solid var(--kd-primary); outline-offset: 2px; }
.teach-bag__noun { display: inline-flex; align-items: center; gap: 5px; font-size: 0.75rem; font-weight: 700; }
.teach-bag__noun :deep(svg) { color: var(--kd-accent); }
.teach-bag__word { font-size: 0.95rem; font-weight: 700; letter-spacing: -0.03em; }

@keyframes teach-nudge {
  0%, 100% { transform: rotate(var(--tilt)) scale(1); }
  50% { transform: rotate(var(--tilt)) scale(1.04); }
}
@keyframes teach-stamp-press {
  0% { transform: rotate(calc(var(--tilt) - 14deg)) scale(1.3) translateY(-10px); opacity: 0.4; }
  60% { transform: rotate(calc(var(--tilt) + 1.8deg)) scale(0.97); opacity: 1; }
  100% { transform: rotate(var(--tilt)) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .teach-bag__stamp, .teach-bag__stamp.is-pressed { animation: none; }
}
</style>
