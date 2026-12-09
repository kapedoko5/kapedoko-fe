<template>
  <IonPage>
    <IonContent :scroll-y="true" class="cafe-page-content" :style="pageThemeStyle">
      <IonRefresher slot="fixed" @ionRefresh="onPullRefresh">
        <IonRefresherContent />
      </IonRefresher>
      <div class="cafe-page" :style="pageThemeStyle">
        <header class="cafe-page__bar">
          <button type="button" class="cafe-page__back" aria-label="Go back" @click="goBack">
            <ChevronLeft :size="22" :stroke-width="2.25" />
          </button>
          <h1 class="sr-only">{{ heading }}</h1>
        </header>

        <div v-if="status === 'loading'" class="cafe-page__state">
          <p>Loading this cafe…</p>
          <div class="cafe-page__pulse" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>

        <div v-else-if="status === 'missing' || status === 'error'" class="cafe-page__state">
          <h2>
            {{ status === 'error' ? 'Could not load this cafe' : 'This cafe is not on the map yet' }}
          </h2>
          <p>
            {{
              status === 'error'
                ? 'Check your connection and try again.'
                : 'It may still be pending review, or the link is out of date.'
            }}
          </p>
          <button type="button" class="cafe-page__home" @click="goHome">Back to Home</button>
        </div>

        <CafeDetailContent
          v-else-if="cafe"
          :cafe="cafe"
          variant="page"
          @review="onReview"
          @checkin="onCheckIn"
        />
        <p v-if="cafe && cafe.source === 'openstreetmap'" class="cafe-page__attr">
          Place data © OpenStreetMap contributors
        </p>
      </div>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { Capacitor } from '@capacitor/core'
import { onIonViewWillEnter, useIonRouter } from '@ionic/vue'
import { ChevronLeft } from 'lucide-vue-next'
import CafeDetailContent from '~/components/cafe/CafeDetailContent.vue'
import type { Cafe } from '~/types/cafe'
import {
  fetchApprovedCafeById,
  hydrateCafeDetail,
  isShopId,
  shopIdFromRoute,
} from '~/utils/approved-shops'
import { takeTrafficSurface } from '~/utils/shop-traffic'
import { cafeThemeStyle } from '~/utils/cafe-theme'
useAppTabBar('hide')

const route = useRoute()
const ionRouter = useIonRouter()
const supabase = useSupabaseClient()
const config = useRuntimeConfig()
const { record } = useShopTrafficCapture()

const { upsertCafe } = useApprovedShops()
const cafe = ref<Cafe | null>(null)
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')

const shopId = computed(() => resolveShopId())
const heading = computed(() => cafe.value?.name || 'Cafe details')

useHead(() => {
  const name = cafe.value?.name
  const where = cafe.value?.address
  const title = name ? `${name} — WiFi, outlets & hours | KapeDoko` : 'Cafe details | KapeDoko'
  const description = name
    ? `${name}${where ? ` at ${where}` : ''}: check WiFi, power outlets, opening hours and reviews on KapeDoko.`
    : 'Cafe details on KapeDoko.'
  return {
    title,
    meta: [
      { name: 'description', content: description },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:type', content: 'website' },
      ...(status.value === 'missing' || status.value === 'error'
        ? [{ name: 'robots', content: 'noindex' }]
        : []),
    ],
    link: cafe.value
      ? [{ rel: 'canonical', href: `${config.public.siteUrl}/app/cafes/${cafe.value.id}` }]
      : [],
    script: cafe.value
      ? [{
          type: 'application/ld+json',
          innerHTML: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'CafeOrCoffeeShop',
            name: cafe.value.name,
            address: cafe.value.address,
            image: cafe.value.image || undefined,
            telephone: cafe.value.phone || undefined,
            geo: {
              '@type': 'GeoCoordinates',
              latitude: cafe.value.lat,
              longitude: cafe.value.lng,
            },
            url: `${config.public.siteUrl}/app/cafes/${cafe.value.id}`,
          }),
        }]
      : [],
  }
})

const pageThemeStyle = computed(() => cafeThemeStyle(
  cafe.value?.themeButtonHex,
  cafe.value?.themeTextHex,
  cafe.value?.themeBackgroundHex,
))

function resolveShopId(): string {
  const param = route.params.id
  const href = import.meta.client
    ? `${window.location.pathname}${window.location.hash}${window.location.search}`
    : ''
  return (
    shopIdFromRoute(route.fullPath, param)
    || shopIdFromRoute(route.path, param)
    || shopIdFromRoute(String(ionRouter.routeInfo?.pathname || ''), param)
    || shopIdFromRoute(href, param)
  )
}

const publicBase = () => String(config.public.r2PublicBaseUrl || '')

const loadCafe = async (id: string): Promise<Cafe | null> => {
  const next = await fetchApprovedCafeById(supabase, publicBase(), id)
  if (!next) return null
  let hydrated = next
  try {
    hydrated = await hydrateCafeDetail(supabase, next)
  } catch {
    hydrated = next
  }
  upsertCafe(hydrated)
  return hydrated
}

const goHome = async () => {
  await navigateTo('/app')
}

const goBack = async () => {
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await goHome()
}

const onReview = async () => {
  const id = shopId.value || cafe.value?.id
  if (!id) return
  await navigateTo(`/app/cafes/${id}/review`)
}

const onCheckIn = async () => {
  const id = shopId.value || cafe.value?.id
  if (!id) return
  await navigateTo(`/app/cafes/${id}/check-in`)
}

const trackCafeDetail = (next: Cafe) => {
  record(next.id, 'detail_view', takeTrafficSurface(route.query.from))
}

const onHardwareBack = (event: Event) => {
  const register = (event as CustomEvent<{ register: (priority: number, handler: () => void) => void }>).detail?.register
  if (!register) return
  register(20, () => {
    void goBack()
  })
}

let loadSeq = 0
let emptyIdTimer: ReturnType<typeof window.setTimeout> | null = null

const bootstrap = async (id: string, force = false, track = true) => {
  if (emptyIdTimer) {
    window.clearTimeout(emptyIdTimer)
    emptyIdTimer = null
  }

  if (!isShopId(id)) {
    if (id) {
      status.value = 'missing'
      return
    }
    status.value = cafe.value ? 'ready' : 'loading'
    emptyIdTimer = window.setTimeout(() => {
      const retry = resolveShopId()
      if (isShopId(retry)) {
        void bootstrap(retry, force, track)
        return
      }
      if (!cafe.value && status.value === 'loading') status.value = 'missing'
    }, 600)
    return
  }
  if (cafe.value?.id === id && status.value === 'ready' && !force) return

  const seq = ++loadSeq
  if (!cafe.value) status.value = 'loading'
  try {
    const nextCafe = await loadCafe(id)
    if (seq !== loadSeq) return
    if (!nextCafe) {
      cafe.value = null
      status.value = 'missing'
      return
    }
    cafe.value = nextCafe
    status.value = 'ready'
    if (track) trackCafeDetail(nextCafe)
  } catch {
    if (seq !== loadSeq) return
    status.value = cafe.value?.id === id ? 'ready' : 'error'
  }
}

watch(
  () => [route.fullPath, route.path, route.params.id],
  () => {
    void bootstrap(resolveShopId())
  },
  { immediate: true },
)

const onPullRefresh = async (event: CustomEvent) => {
  try {
    await bootstrap(resolveShopId(), true, false)
  } finally {
    void (event.target as HTMLIonRefresherElement).complete()
  }
}

onIonViewWillEnter(() => {
  void bootstrap(resolveShopId(), true)
})

onMounted(() => {
  if (Capacitor.getPlatform() === 'android') {
    document.documentElement.classList.add('is-android')
  }
  document.addEventListener('ionBackButton', onHardwareBack)
})

onBeforeUnmount(() => {
  if (emptyIdTimer) window.clearTimeout(emptyIdTimer)
  document.removeEventListener('ionBackButton', onHardwareBack)
})
</script>

<style scoped>
.cafe-page-content {
  --background: var(--cafe-background, #f2f2f2);
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.cafe-page {
  width: min(100%, var(--kd-readable-max));
  margin-inline: auto;
  min-height: 100%;
  overflow-x: clip;
  padding-bottom: var(--kd-tabbar-inset);
  background: var(--cafe-background, #f2f2f2);
}

.cafe-page__bar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: max(0.75rem, env(safe-area-inset-top)) 12px 0 8px;
  background: var(--cafe-background, #faf8f5);
}

.cafe-page__back {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform 140ms cubic-bezier(0.16, 1, 0.3, 1);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.cafe-page__state {
  padding: 20px;
}

.cafe-page__state p,
.cafe-page__state h2 {
  margin: 0;
  color: var(--kd-ink);
}

.cafe-page__state h2 {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.2;
}

.cafe-page__state p {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.35;
}

.cafe-page__pulse {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}

.cafe-page__pulse span {
  display: block;
  height: 10px;
  border-radius: 999px;
  background: var(--kd-secondary);
  transform-origin: left center;
  animation: cafe-page-pulse 900ms cubic-bezier(0.16, 1, 0.3, 1) infinite;
}

.cafe-page__pulse span:nth-child(1) { width: 72%; }
.cafe-page__pulse span:nth-child(2) { width: 54%; animation-delay: 90ms; }
.cafe-page__pulse span:nth-child(3) { width: 38%; animation-delay: 160ms; }

.cafe-page__home {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 45px;
  margin-top: 20px;
  padding: 0 20px;
  border: 0;
  border-radius: 16px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  font-size: 16px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  text-decoration: none;
}

.cafe-page__attr {
  margin: 0;
  padding: 8px 20px 10px;
  color: color-mix(in srgb, var(--kd-ink) 62%, transparent);
  font-size: 11px;
  line-height: 1.35;
}

.cafe-page__back:focus-visible,
.cafe-page__home:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 3px;
  border-radius: 16px;
}

.cafe-page__back:active,
.cafe-page__home:active {
  transform: scale(0.96);
}

@keyframes cafe-page-pulse {
  0%,
  100% {
    opacity: 0.55;
  }
  50% {
    opacity: 1;
  }
}

:root.is-android .cafe-page__home {
  min-height: 48px;
}

@media (prefers-reduced-motion: reduce) {
  .cafe-page__pulse span,
  .cafe-page__back,
  .cafe-page__home {
    animation: none;
    transition-duration: 1ms;
  }

  .cafe-page__back:active,
  .cafe-page__home:active {
    transform: none;
  }
}
</style>
