<template>
  <IonPage>
    <IonContent class="join-content">
      <div class="join">
        <header class="join__chrome">
          <div class="join__bar">
            <button type="button" class="join__back" aria-label="Back" @click="goBack">
              <ChevronLeft :size="22" :stroke-width="2.25" aria-hidden="true" />
            </button>
            <h1>Cafe counter invite</h1>
          </div>
        </header>

        <div class="join__body" aria-live="polite">
          <section v-if="state === 'working'" class="join__card" aria-busy="true">
            <span class="join__mark" aria-hidden="true">
              <LoaderCircle class="kd-counter-spin" :size="22" :stroke-width="2.25" />
            </span>
            <h2 ref="headingEl" class="kd-counter-title" tabindex="-1">Joining the counter…</h2>
            <p class="kd-counter-copy">This takes a moment.</p>
          </section>

          <section v-else-if="state === 'joined'" class="join__card">
            <span class="join__mark join__mark--ok" aria-hidden="true">
              <CircleCheck :size="22" :stroke-width="2.25" />
            </span>
            <h2 ref="headingEl" class="kd-counter-title" tabindex="-1">You’re on the counter</h2>
            <p class="kd-counter-copy">{{ counterJoinSuccessCopy(shopNames) }}</p>
            <ul v-if="shopNames.length > 1" class="join__cafes">
              <li v-for="name in shopNames" :key="name">{{ name }}</li>
            </ul>
            <p class="kd-counter-copy">
              Find the counter any time under Profile → Cafe counter.
            </p>
            <NuxtLink class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide" to="/app/counter">
              Open the counter
            </NuxtLink>
          </section>

          <section v-else class="join__card">
            <CounterBanner tone="brick" role="alert" :title="failCopy.title" :body="failCopy.body" />
            <h2 ref="headingEl" class="kd-counter-sr" tabindex="-1">{{ failCopy.title }}</h2>
            <button
              v-if="state === 'failed'"
              type="button"
              class="kd-counter-btn kd-counter-btn--outline kd-counter-btn--wide"
              @click="accept"
            >
              Try again
            </button>
            <NuxtLink
              class="kd-counter-btn kd-counter-btn--quiet kd-counter-btn--wide"
              :to="state === 'admin' ? '/admin' : '/app'"
            >
              {{ state === 'admin' ? 'Go to admin portal' : 'Back to cafes' }}
            </NuxtLink>
          </section>
        </div>
      </div>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { useIonRouter } from '@ionic/vue'
import { ChevronLeft, CircleCheck, LoaderCircle } from 'lucide-vue-next'
import CounterBanner from '~/components/counter/CounterBanner.vue'
import type { CounterJoinState } from '~/utils/counter'
import {
  counterInviteToken,
  counterJoinCopy,
  counterJoinErrorState,
  counterJoinSuccessCopy,
} from '~/utils/counter'

/** Guests go to /login and come back here (auth middleware keeps the full path). */
definePageMeta({
  middleware: 'auth',
})

useHead({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
useAppTabBar('hide')

type JoinState = 'working' | 'joined' | CounterJoinState

const route = useRoute()
const ionRouter = useIonRouter()
const { acceptInvite } = useCounter()

// On a cold load of an invite link, Ionic renders this page while the router
// still reports "/" (empty params). The browser address already has the token,
// so read it from there too instead of calling a good link "cut off".
const tokenFromPath = (path: string | undefined) => counterInviteToken(path?.split('/join/')[1]?.split(/[/?#]/)[0])
const token = computed(
  () =>
    counterInviteToken(route.params.token)
    ?? tokenFromPath(route.path)
    ?? (import.meta.client ? tokenFromPath(window.location.pathname) : null),
)
// The page can mount twice on a cold load. Share one request per token, since
// the link only works once and a second call would say "already used".
const pending = ((globalThis as { __kdJoinPending?: Map<string, Promise<{ shop_names: string[] }>> }).__kdJoinPending ??= new Map())
/** One accept per token per session: a remount must not spend the link again and show "expired". */
const accepted = useState<Record<string, string[]>>('kd-counter-join-done', () => ({}))

const state = ref<JoinState>('working')
const shopNames = ref<string[]>([])
const headingEl = ref<HTMLElement | null>(null)
const failCopy = computed(() => counterJoinCopy(state.value === 'working' || state.value === 'joined' ? 'failed' : state.value))

const focusHeading = async () => {
  await nextTick()
  headingEl.value?.focus({ preventScroll: true })
}

const accept = async () => {
  const value = token.value
  if (!value) {
    state.value = 'invalid'
    await focusHeading()
    return
  }
  const done = accepted.value[value]
  if (done) {
    shopNames.value = done
    state.value = 'joined'
    return
  }
  state.value = 'working'
  try {
    let request = pending.get(value)
    if (!request) {
      request = acceptInvite(value)
      pending.set(value, request)
    }
    const result = await request
    accepted.value = { ...accepted.value, [value]: result.shop_names }
    shopNames.value = result.shop_names
    state.value = 'joined'
  } catch (err) {
    state.value = counterJoinErrorState(err)
  }
  await focusHeading()
}

const goBack = async () => {
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await navigateTo('/app/profile')
}

// Wait for the token instead of giving up when the route is not ready yet.
watch(
  token,
  (value) => {
    if (value && (state.value === 'working' || state.value === 'invalid')) void accept()
  },
  { immediate: true },
)

onMounted(() => {
  // Still nothing after the route settled: the link really is cut off.
  setTimeout(() => {
    if (!token.value && state.value === 'working') void accept()
  }, 800)
})
</script>

<style src="~/components/counter/counter.css"></style>

<style scoped>
.join-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.join {
  min-height: 100%;
  width: min(100%, var(--kd-readable-max));
  margin-inline: auto;
  padding: 0 20px max(32px, calc(env(safe-area-inset-bottom) + 24px));
  background: #f2f2f2;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.join__chrome {
  margin: 0 -20px;
  padding: max(2.75rem, calc(env(safe-area-inset-top) + 16px)) 20px 14px;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.join__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
}

.join__bar h1 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.join__back {
  display: grid;
  flex: 0 0 44px;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-left: -12px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
}

.join__back:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.join__body {
  padding-top: 24px;
}

.join__card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px 16px 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.join__mark {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
}

.join__mark--ok {
  border-color: var(--kd-primary);
  color: var(--kd-primary);
}

.join__cafes {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0 0 0 18px;
  font-size: 0.85rem;
  font-weight: 700;
}
</style>
