<template>
  <IonPage>
    <IonContent class="kd-legal-content">
      <article class="kd-legal">
        <header class="kd-legal__hero">
          <button type="button" class="kd-legal__back" aria-label="Go back" @click="goBack">
            <ChevronLeft :size="22" :stroke-width="2.25" />
          </button>
          <div class="kd-legal__title">
            <h1>{{ title }}</h1>
            <p class="kd-legal__date">{{ date }}</p>
          </div>
        </header>

        <p v-if="draft" class="kd-legal__draft" role="note">
          <strong>Draft: pending legal review.</strong>
          This text has not been reviewed by a lawyer yet and may change before launch. Words in
          [square brackets] are placeholders that will be filled in.
        </p>

        <slot />
      </article>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
// Shared shell for legal pages (/terms, /pioneer-agreement). Mirrors the /privacy layout.
import { ChevronLeft } from 'lucide-vue-next'
import { useIonRouter } from '@ionic/vue'

const props = withDefaults(defineProps<{
  title: string
  date: string
  draft?: boolean
  fallback?: string
}>(), {
  draft: false,
  fallback: '/app/profile',
})

const ionRouter = useIonRouter()

const goBack = async () => {
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await navigateTo(props.fallback)
}
</script>

<style>
/* Not scoped: the page body arrives through the slot. Every rule sits under .kd-legal. */
.kd-legal-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.kd-legal {
  max-width: 40rem;
  margin-inline: auto;
  padding: max(2.75rem, calc(env(safe-area-inset-top) + 16px)) 20px calc(2.5rem + env(safe-area-inset-bottom));
  color: var(--kd-ink, #1c1917);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-legal__hero {
  display: flex;
  align-items: center;
  gap: 4px;
}

.kd-legal__back {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  margin-left: -10px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink, #1c1917);
  cursor: pointer;
}

.kd-legal__back:focus-visible {
  outline: 2px solid var(--kd-primary, #1f6f6b);
  outline-offset: 2px;
  border-radius: 8px;
}

.kd-legal__title {
  min-width: 0;
}

.kd-legal h1 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.kd-legal__date {
  margin: 2px 0 0;
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.3;
  color: var(--kd-ink, #1c1917);
}

.kd-legal__draft {
  margin: 18px 0 0;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-accent, #d9793b) 55%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--kd-accent, #d9793b) 12%, #ffffff);
}

.kd-legal__draft strong {
  display: block;
  margin-bottom: 2px;
}

.kd-legal__lead {
  margin: 20px 0 0;
}

.kd-legal section {
  margin-top: 28px;
  padding-top: 22px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink, #1c1917) 14%, transparent);
}

.kd-legal h2 {
  margin: 0 0 10px;
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.kd-legal h3 {
  margin: 18px 0 8px;
  font-size: 0.9375rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.kd-legal p,
.kd-legal li {
  font-size: 1rem;
  line-height: 1.5;
}

.kd-legal p {
  margin: 0;
}

.kd-legal p + p,
.kd-legal ul + p,
.kd-legal p + ul {
  margin-top: 12px;
}

.kd-legal .kd-legal__lead {
  margin-top: 20px;
}

.kd-legal ul {
  margin: 10px 0 0;
  padding-left: 1.15rem;
}

.kd-legal li + li {
  margin-top: 8px;
}

.kd-legal a {
  color: var(--kd-primary, #1f6f6b);
  text-underline-offset: 0.18em;
}

.kd-legal a:hover {
  color: var(--kd-ink, #1c1917);
}

.kd-legal a:focus-visible {
  outline: 2px solid var(--kd-primary, #1f6f6b);
  outline-offset: 2px;
  border-radius: 2px;
}
</style>
