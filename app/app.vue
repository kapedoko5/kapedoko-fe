<template>
  <IonApp>
    <NuxtRouteAnnouncer />
    <IonRouterOutlet />
    <ClientOnly>
      <Teleport to="body">
        <AppTabBar v-if="showAppTabs" />
      </Teleport>
      <NotificationArrivalToast />
    </ClientOnly>
    <LoadingScreen v-if="isLoading && !skipSplash" />
    <AnalyticsConsentNotice />
  </IonApp>
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import { IonApp, IonRouterOutlet } from '@ionic/vue'
import AnalyticsConsentNotice from '~/components/analytics/AnalyticsConsentNotice.vue'
import LoadingScreen from '~/components/LoadingScreen.vue'
import AppTabBar from '~/components/navigation/AppTabBar.vue'
import NotificationArrivalToast from '~/components/notifications/NotificationArrivalToast.vue'
import { isForeignSurface, isLandingPath } from '~/utils/app-tabs'
import { hasFinishedOnboarding, shouldShowOnboarding } from '~/utils/onboarding'

const route = useRoute()
useViewportLayout()
const { locked: tabsLocked } = useAppTabsLock()
const { visible: tabBarVisible } = useAppTabBarVisibility()
const isLoading = useState('kd-splash-loading', () => true)

const skipSplash = computed(() => {
  if (Capacitor.isNativePlatform()) return false
  return isLandingPath(route.path) || isForeignSurface(route.path) || route.meta.skipSplash === true
})
const showAppTabs = computed(() => !isLoading.value && tabBarVisible.value && !tabsLocked.value)

useFavorites()
useNotifications()

const maybeOnboard = async () => {
  const finished = await hasFinishedOnboarding()
  if (shouldShowOnboarding(route.path, finished)) {
    await navigateTo('/app/onboarding')
  }
}

const SPLASH_LIMIT_MS = 3000
let hideSplash: ReturnType<typeof window.setTimeout> | undefined

onMounted(() => {
  if (skipSplash.value) {
    isLoading.value = false
    return
  }

  hideSplash = window.setTimeout(() => {
    isLoading.value = false
  }, SPLASH_LIMIT_MS)

  void (async () => {
    try {
      const { ensureLiveSession } = useAuth()
      await ensureLiveSession({ force: true })
    } catch {
      /* the splash still closes if the session check fails */
    }
    await maybeOnboard()
    isLoading.value = false
    if (hideSplash) window.clearTimeout(hideSplash)
    await maybeOnboard()
  })()
})

onBeforeUnmount(() => {
  if (hideSplash) window.clearTimeout(hideSplash)
})

watch(
  () => route.fullPath,
  () => {
    if (!isLoading.value) void maybeOnboard()
  },
)
</script>
