<template>
  <IonPage class="nf-page">
    <IonContent class="nf-content">
      <div class="nf">
        <header class="nf__bar">
          <NuxtLink to="/" class="nf__brand" aria-label="kapé DOKO home">
            <img
              src="/assets/kapedoko-horizontal-text_dark.png"
              alt="kapé DOKO"
              width="120"
              height="26"
            />
          </NuxtLink>
        </header>

        <main class="nf__main">
          <section class="nf__offer" aria-labelledby="nf-title">
            <LandingSticker tone="ink" tilt="-3deg" class="nf__code">Error 404</LandingSticker>
            <h1 id="nf-title">This seat isn’t on the shelf.</h1>
            <p class="nf__lead">
              The page you asked for moved, closed, or never opened. The cafes are still
              right where you left them.
            </p>
            <div class="nf__actions">
              <NuxtLink class="nf__open" to="/app">Open the app</NuxtLink>
              <button type="button" class="nf__back" @click="goBack">Go back</button>
            </div>
          </section>

          <section class="nf__stage" aria-hidden="true">
            <div class="nf__cup"><DoodleCup /></div>
            <article class="nf__bag">
              <h2>Page not found</h2>
              <p class="nf__origin">Origin · unknown</p>
              <p class="nf__closed">Closed</p>
              <ul class="nf__facts">
                <li><Clock :size="15" :stroke-width="2.25" /><span>Hours</span><b>Nobody’s in</b></li>
                <li><Wifi :size="15" :stroke-width="2.25" /><span>WiFi</span><b>Not found</b></li>
                <li><Plug :size="15" :stroke-width="2.25" /><span>Outlets</span><b>Not found</b></li>
              </ul>
            </article>
            <LandingSticker tone="accent" tilt="6deg" class="nf__sticker">Try the map</LandingSticker>
          </section>
        </main>

        <footer class="nf__foot">
          <NuxtLink to="/app/search">Search cafes</NuxtLink>
          <NuxtLink to="/app/map">Open the map</NuxtLink>
          <NuxtLink to="/privacy">Privacy</NuxtLink>
          <NuxtLink to="/terms">Terms</NuxtLink>
        </footer>
      </div>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { IonContent, IonPage } from '@ionic/vue'
import { Clock, Plug, Wifi } from 'lucide-vue-next'
import DoodleCup from '~/components/landing/doodles/DoodleCup.vue'
import LandingSticker from '~/components/landing/LandingSticker.vue'

definePageMeta({ skipSplash: true })

useHead({
  title: 'Page not found — KapeDoko',
  meta: [{ name: 'robots', content: 'noindex' }],
})

useAppTabBar('hide')

if (import.meta.server) {
  setResponseStatus(useRequestEvent()!, 404)
}

const router = useRouter()

const goBack = () => {
  if (typeof window !== 'undefined' && window.history.length > 1) router.back()
  else void navigateTo('/app')
}
</script>

<style scoped>
.nf-content {
  --background: var(--color-paper);
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.nf {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  background: var(--color-paper);
  color: var(--color-ink);
  font-family: var(--font-body);
  font-synthesis: none;
  -webkit-font-smoothing: antialiased;
  caret-color: var(--color-focus);
}

.nf ::selection { background: var(--color-accent); color: var(--color-accent-ink); }

.nf__bar {
  display: flex;
  align-items: center;
  min-height: var(--landing-header-height);
  padding: max(var(--space-xs), env(safe-area-inset-top)) var(--gutter) var(--space-xs);
  border-bottom: var(--rule-hair) solid var(--color-rule-2);
}

.nf__brand {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}

.nf__brand img { display: block; width: 120px; height: auto; }

.nf__brand:focus-visible,
.nf__back:focus-visible,
.nf__open:focus-visible,
.nf__foot a:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 3px;
}

.nf__main {
  display: flex;
  flex: 1 0 auto;
  flex-direction: column;
  gap: var(--space-xl);
  width: 100%;
  max-width: var(--container);
  margin-inline: auto;
  padding: var(--space-xl) var(--gutter);
  box-sizing: border-box;
}

.nf__offer { display: flex; flex-direction: column; align-items: flex-start; }

.nf__code { margin-bottom: var(--space-md); opacity: 1; scale: 1; }

.nf h1,
.nf h2 {
  margin: 0;
  font-family: var(--font-display);
  font-weight: var(--display-weight);
  letter-spacing: var(--tracking-display);
  text-wrap: balance;
  overflow-wrap: break-word;
}

.nf h1 { max-width: 12ch; font-size: var(--text-display); line-height: 1.02; }

.nf__lead {
  max-width: 30rem;
  margin: var(--space-md) 0 0;
  font-size: var(--text-lead);
  line-height: 1.4;
  text-wrap: pretty;
}

.nf__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-md) var(--space-lg);
  margin-top: var(--space-lg);
}

/* Filled action: ink on orange, 16px corners, 44px+ target. */
.nf__open {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  padding: 0 var(--space-md);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-accent);
  color: var(--color-accent-ink);
  font-size: var(--text-title);
  font-weight: 700;
  text-decoration: none;
  transition: transform var(--dur-micro) var(--ease-out);
}

.nf__open:active { transform: scale(0.98); box-shadow: inset 0 2px 0 color-mix(in srgb, var(--color-ink) 35%, transparent); }

@media (hover: hover) and (pointer: fine) {
  .nf__open:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-ink) 55%, transparent); }
}

/* Print link: teal, bold, 1px underline. */
.nf__back,
.nf__foot a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-focus);
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  cursor: pointer;
}

.nf__back { font-size: var(--text-title); }

/* The stage: a bag label that reads like a listing, printed with the miss. */
.nf__stage {
  position: relative;
  width: 100%;
  max-width: 26rem;
  padding: var(--space-md) 0 var(--space-lg);
}

.nf__cup { position: absolute; top: -8px; right: 8px; z-index: 1; width: 56px; rotate: 10deg; }

.nf__bag {
  position: relative;
  padding: 20px 20px 16px;
  border: 1px solid color-mix(in srgb, var(--color-ink) 34%, transparent);
  border-radius: var(--radius-card);
  background: var(--color-paper-2);
  animation: nf-settle 460ms var(--ease-out) backwards;
}

.nf__bag h2 { max-width: none; font-size: 1.325rem; line-height: 1.05; letter-spacing: -0.03em; }

.nf__origin { margin: var(--space-2xs) 0 0; font-size: 0.75rem; }

.nf__closed { margin: var(--space-2xs) 0 0; color: var(--color-error); font-size: 0.75rem; font-weight: 700; }

.nf__facts { display: grid; gap: var(--space-xs); margin: var(--space-md) 0 0; padding: 0; list-style: none; }

.nf__facts li {
  display: grid;
  grid-template-columns: 15px 4.5rem 1fr;
  align-items: center;
  gap: var(--space-xs);
  font-size: 0.8125rem;
  line-height: 1.3;
}

.nf__facts svg { color: var(--color-accent); }

.nf__facts b { font-weight: 700; }

.nf__sticker { position: absolute; right: 12px; bottom: -4px; opacity: 1; scale: 1; }

.nf__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-md);
  padding: var(--space-md) var(--gutter) calc(var(--space-lg) + env(safe-area-inset-bottom));
  border-top: var(--rule-hair) solid var(--color-rule-2);
}

.nf__foot a { font-size: var(--text-xs); }

@keyframes nf-settle {
  from { opacity: 0; translate: 0 12px; }
  to { opacity: 1; translate: 0 0; }
}

@media (min-width: 840px) {
  .nf { --gutter: 40px; }
  .nf__main {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2xl);
    padding-block: var(--space-2xl);
  }
  .nf__offer { flex: 1 1 0; }
  .nf__stage { flex: 0 0 26rem; }
  .nf__cup { top: -24px; right: 16px; width: 88px; }
}

@media (prefers-reduced-motion: reduce) {
  .nf__bag { animation: none; }
  .nf__cup { rotate: 0deg; }
  .nf__open:active { transform: none; }
  .nf__sticker { rotate: 0deg; }
}
</style>
