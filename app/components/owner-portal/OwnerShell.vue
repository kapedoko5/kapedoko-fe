<template>
  <IonContent class="owner-shell-content">
    <div ref="shellEl" class="owner-shell" :class="{ 'is-nav-open': navOpen }">
      <div
        v-if="navOpen"
        class="owner-shell__scrim"
        aria-hidden="true"
        @click="navOpen = false"
      />

      <aside :id="navId" class="owner-shell__nav" :aria-hidden="!desktop && !navOpen">
        <div class="owner-shell__brand">
          <img src="/assets/kapedoko-horizontal-text_dark.png" alt="kapé DOKO" width="132" height="28" />
          <p>Owner desk</p>
          <button
            v-if="!desktop"
            type="button"
            class="owner-shell__close"
            aria-label="Close owner navigation"
            @click="navOpen = false"
          >
            Close
          </button>
        </div>
        <nav aria-label="Owner desk">
          <div
            v-for="group in groups"
            :key="group.id"
            class="owner-shell__group"
            role="group"
            :aria-labelledby="group.label ? `${navId}-${group.id}` : undefined"
          >
            <p v-if="group.label" :id="`${navId}-${group.id}`" class="owner-shell__group-label">{{ group.label }}</p>
            <!-- custom: RouterLink must not push on its own; `go` owns the navigation. -->
            <NuxtLink
              v-for="item in group.items"
              :key="item.id"
              v-slot="{ href }"
              :to="item.href"
              custom
            >
              <a
                :href="href"
                class="owner-shell__link"
                :class="{ 'is-active': active === item.id }"
                :aria-current="active === item.id ? 'page' : undefined"
                @click.prevent="go(item.href)"
              >
                <span class="owner-shell__link-mark" aria-hidden="true" />
                {{ item.label }}
                <span
                  v-if="item.id === 'claims' && waitingCount > 0"
                  class="owner-shell__badge"
                  :aria-label="`${waitingCount} waiting`"
                >{{ waitingCount }}</span>
              </a>
            </NuxtLink>
          </div>
        </nav>
        <button type="button" class="owner-shell__signout" :disabled="signingOut" @click="onSignOut">
          {{ signingOut ? 'Signing out…' : 'Sign out' }}
        </button>
        <NuxtLink to="/app" class="owner-shell__back" @click.prevent="backToApp">Back to app</NuxtLink>
      </aside>

      <div class="owner-shell__main" :inert="navOpen && !desktop ? true : undefined">
        <!-- Sticky bar keeps Menu + bell in reach while the page scrolls; lede and actions scroll away. -->
        <header class="owner-shell__top">
          <button
            type="button"
            class="owner-shell__menu"
            :aria-expanded="navOpen"
            :aria-controls="navId"
            @click="navOpen = !navOpen"
          >
            <MenuIcon :size="18" :stroke-width="2.25" aria-hidden="true" />
            <span>Menu</span>
          </button>
          <div class="owner-shell__heading" :class="{ 'has-back': Boolean(backNav) }">
            <OwnerBackButton
              v-if="backNav"
              :to="backNav.to"
              :label="backNav.label"
              @navigate="go"
            />
            <h1>{{ title }}</h1>
          </div>
          <NotificationBell class="owner-shell__bell" :on-open="openNotifications" />
        </header>
        <div v-if="lede || $slots.actions" class="owner-shell__intro">
          <p v-if="lede" class="owner-shell__lede">{{ lede }}</p>
          <div v-if="$slots.actions" class="owner-shell__actions">
            <slot name="actions" />
          </div>
        </div>
        <div
          class="owner-shell__body"
          :aria-busy="!status || status === 'idle' || status === 'loading' ? 'true' : undefined"
        >
          <p v-if="!status || status === 'idle' || status === 'loading'" class="owner-shell__state" role="status">
            <OwnerBusyLabel busy>Loading…</OwnerBusyLabel>
          </p>
          <p v-else-if="status === 'forbidden'" class="owner-shell__state">{{ ownerForbiddenCopy() }}</p>
          <p v-else-if="status === 'error'" class="owner-shell__state owner-shell__state--error">{{ error }}</p>
          <template v-else>
            <p v-if="error" class="owner-shell__state owner-shell__state--error" role="alert">{{ error }}</p>
            <slot />
          </template>
        </div>
      </div>
    </div>
    <OwnerToastStack v-if="isFeedbackHost" />
    <OwnerBusyOverlay v-if="isFeedbackHost" />
    <OwnerConfirmHost v-if="isFeedbackHost" />
  </IonContent>
</template>

<script lang="ts" setup>
import { IonContent, useIonRouter } from '@ionic/vue'
import { Menu as MenuIcon } from 'lucide-vue-next'
import OwnerBackButton from '~/components/owner-portal/OwnerBackButton.vue'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import OwnerBusyOverlay from '~/components/owner-portal/OwnerBusyOverlay.vue'
import OwnerConfirmHost from '~/components/owner-portal/OwnerConfirmHost.vue'
import OwnerToastStack from '~/components/owner-portal/OwnerToastStack.vue'
import NotificationBell from '~/components/notifications/NotificationBell.vue'
import { isSameAppPath, resolveAppPath } from '~/utils/app-tabs'
import { ownerBackNav, ownerNavGroups, ownerNavIdFromPath, settleOwnerIonPages } from '~/utils/owner-nav'
import { PORTAL_PAGE_PATH_ATTR, portalNavGate } from '~/utils/portal-nav'
import { ownerForbiddenCopy, waitingOwnerClaims } from '~/utils/owner-portal'
import type { ShopClaimRow } from '~/types/shop'
import { EXPANDED_MIN_PX } from '~/utils/viewport-layout'

const props = withDefaults(
  defineProps<{
    title: string
    lede?: string
    status?: 'idle' | 'loading' | 'ready' | 'forbidden' | 'error'
    error?: string
    claimCount?: number
    backTo?: string
    backLabel?: string
  }>(),
  {
    claimCount: 0,
  },
)

const route = useRoute()
const ionRouter = useIonRouter()
const navOpen = ref(false)
const desktop = ref(true)
const shellEl = ref<HTMLElement | null>(null)
const signingOut = ref(false)
const feedbackOwnerId = useId()
const navId = `owner-nav-${feedbackOwnerId}`
const feedbackHostId = useState<string | null>('kd-owner-feedback-host', () => null)
let feedbackReleased = false
const claimFeedbackHost = () => {
  if (feedbackReleased || feedbackHostId.value) return
  feedbackHostId.value = feedbackOwnerId
}
const isFeedbackHost = computed(() => feedbackHostId.value === feedbackOwnerId)
const router = useRouter()
const browserPath = () => (
  import.meta.client ? `${window.location.pathname}${window.location.hash}` : ''
)
/** Nuxt's route lags behind Ionic navigations; the URL is already this page's path at setup. */
const livePath = (path = route.path) => resolveAppPath(path, browserPath()) || path
const ownedPath = livePath()
const pendingPath = useState<string | null>('kd-owner-nav-path', () => null)
const groups = ownerNavGroups()
/* Claims badge: a page's own count wins; otherwise read the claims useShopOwnership already cached. */
const cachedClaims = useState<ShopClaimRow[]>('kd-shop-claims', () => [])
const waitingCount = computed(() => props.claimCount || waitingOwnerClaims(cachedClaims.value).length)
const active = computed(() => ownerNavIdFromPath(pendingPath.value || route.path))
const revealAppTabBar = useRevealAppTabBar()
useHideAppTabs(shellEl, 'owner')
useAppTabBar('hide')

const { signOut } = useOwnerPortal()

const hideOwnedPage = () => {
  const page = shellEl.value?.closest('.ion-page')
  if (!page) return
  page.classList.add('ion-page-hidden')
  page.setAttribute('aria-hidden', 'true')
}

const backNav = computed(() => {
  const label = props.backLabel?.trim()
  if (props.backTo) return { to: props.backTo, label: label || 'Back' }
  const auto = ownerBackNav(resolveAppPath(route.path, browserPath()))
  if (!auto) return null
  return label ? { ...auto, label } : auto
})

const settleOwnerPages = () => settleOwnerIonPages()

const onResize = () => {
  desktop.value = window.innerWidth >= EXPANDED_MIN_PX
  if (desktop.value) navOpen.value = false
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && navOpen.value) navOpen.value = false
}

const go = async (href: string) => {
  pendingPath.value = href
  navOpen.value = false
  if (isSameAppPath(livePath(), href)) return
  // A double-click lands here twice while the owner middleware is still awaiting the network.
  const ticket = portalNavGate.begin(href)
  if (ticket === null) return
  let failure: unknown
  try {
    // router.push, not navigateTo: navigateTo returns without navigating while another
    // navigation's middleware is running, which would drop a click on a different item.
    failure = await router.push(href)
  } finally {
    portalNavGate.end(ticket)
  }
  // A cancelled push was replaced by a newer one, which settles for itself.
  if (!failure && import.meta.client) requestAnimationFrame(settleOwnerPages)
}

/** Notifications live in the app shell; leave the portal the same way Back to app does. */
const openNotifications = async (path: string) => {
  navOpen.value = false
  hideOwnedPage()
  revealAppTabBar(path)
  await navigateTo(path)
  ionRouter.navigate(path, 'root', 'replace')
}

const backToApp = async () => {
  navOpen.value = false
  hideOwnedPage()
  revealAppTabBar('/app')
  await navigateTo('/app')
  ionRouter.navigate('/app', 'root', 'replace')
}

const onSignOut = async () => {
  if (signingOut.value) return
  signingOut.value = true
  try {
    await signOut()
    await navigateTo('/owner/login')
  } finally {
    signingOut.value = false
  }
}

onMounted(() => {
  shellEl.value?.closest('.ion-page')?.setAttribute(PORTAL_PAGE_PATH_ATTR, ownedPath)
  claimFeedbackHost()
  onResize()
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKeydown)
})

watch(feedbackHostId, claimFeedbackHost)

onBeforeUnmount(() => {
  feedbackReleased = true
  if (feedbackHostId.value === feedbackOwnerId) feedbackHostId.value = null
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKeydown)
})

watch(() => route.path, (routePath) => {
  // Nuxt's route only catches up on some navigations (e.g. a repeat click on the
  // current item), so compare against the URL, never the stale route.
  const path = livePath(routePath)
  if (pendingPath.value && ownerNavIdFromPath(path) === ownerNavIdFromPath(pendingPath.value)) {
    pendingPath.value = null
  }
  if (!import.meta.client || !shellEl.value) return
  if (path.startsWith('/owner') && ownerNavIdFromPath(ownedPath) === ownerNavIdFromPath(path)) return
  const page = shellEl.value.closest('.ion-page')
  if (!page) return
  if (!path.startsWith('/owner')) {
    hideOwnedPage()
    revealAppTabBar(path)
  }
})
</script>

<style scoped>
.owner-shell-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.owner-shell {
  --owner-gutter: 20px;
  display: grid;
  min-height: 100%;
  background: #f2f2f2;
  color: var(--kd-ink);
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 28%, transparent) #f2f2f2;
}

.owner-shell__scrim {
  display: none;
}

.owner-shell__nav {
  display: none;
  flex-direction: column;
  gap: 18px;
  padding: 28px 20px;
  background: #faf8f5;
  border-right: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.owner-shell__brand {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  align-items: center;
}

.owner-shell__brand img {
  display: block;
  width: 132px;
  height: auto;
  grid-column: 1;
}

.owner-shell__brand p {
  margin: 0;
  grid-column: 1;
  color: var(--kd-primary);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.3;
}

.owner-shell__close,
.owner-shell__menu,
.owner-shell__signout {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.7875rem;
  font-weight: 700;
  cursor: pointer;
}

.owner-shell__close {
  grid-column: 2;
  grid-row: 1 / span 2;
}

.owner-shell__nav nav {
  display: grid;
  flex: 1 1 auto;
  align-content: start;
  gap: 4px;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.owner-shell__group {
  display: grid;
  gap: 4px;
}

.owner-shell__group + .owner-shell__group {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.owner-shell__group-label {
  margin: 0;
  padding: 2px 16px 2px;
  color: color-mix(in srgb, var(--kd-ink) 64%, #faf8f5);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.4;
}

.owner-shell__link {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px 0 16px;
  border-radius: 16px;
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 400;
  text-decoration: none;
  transition:
    background-color 160ms cubic-bezier(0.16, 1, 0.3, 1),
    color 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

.owner-shell__link-mark {
  position: absolute;
  top: 50%;
  left: 6px;
  display: block;
  width: 4px;
  height: 16px;
  border-radius: 16px;
  background: var(--kd-accent);
  opacity: 0;
  transform: translateY(-50%) scaleY(0.4);
  transition:
    opacity 160ms cubic-bezier(0.16, 1, 0.3, 1),
    transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
}

.owner-shell__link.is-active {
  background: color-mix(in srgb, var(--kd-primary) 14%, #faf8f5);
  color: var(--kd-primary);
  font-weight: 700;
}

.owner-shell__link.is-active .owner-shell__link-mark {
  opacity: 1;
  transform: translateY(-50%) scaleY(1);
}

.owner-shell__signout {
  margin-top: auto;
  text-align: left;
}

.owner-shell__back {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
  text-decoration: none;
}

.owner-shell__badge {
  margin-left: auto;
  min-width: 20px;
  padding: 0 6px;
  border-radius: 8px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  font-size: 0.75rem;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.owner-shell__main {
  min-width: 0;
}

.owner-shell__top {
  position: sticky;
  top: 0;
  z-index: 5;
  display: grid;
  grid-template-areas: "menu heading bell";
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding:
    max(10px, env(safe-area-inset-top))
    max(var(--owner-gutter), env(safe-area-inset-right))
    10px
    max(var(--owner-gutter), env(safe-area-inset-left));
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  background: #faf8f5;
}

.owner-shell__heading {
  grid-area: heading;
  min-width: 0;
}

.owner-shell__intro {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  padding:
    20px
    max(var(--owner-gutter), env(safe-area-inset-right))
    0
    max(var(--owner-gutter), env(safe-area-inset-left));
}

.owner-shell__lede {
  flex: 1 1 20rem;
  min-width: 0;
  max-width: 62ch;
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.4;
  text-wrap: pretty;
}

.owner-shell__heading.has-back {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.owner-shell__heading.has-back :deep(.owner-back) {
  margin: -8px 0 -4px -10px;
}

.owner-shell__heading h1 {
  margin: 0;
  overflow-wrap: anywhere;
  text-wrap: balance;
  font-size: clamp(1.125rem, 0.95rem + 0.9vw, 1.325rem);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.owner-shell__state {
  margin: 8px 0 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-shell__state--error {
  color: var(--kd-destructive);
  font-weight: 700;
}

.owner-shell__menu {
  grid-area: menu;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px 0 10px;
}

.owner-shell__menu svg {
  flex: none;
}

.owner-shell__bell {
  grid-area: bell;
  flex: 0 0 44px;
}

.owner-shell__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.owner-shell__body {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding:
    20px
    max(var(--owner-gutter), env(safe-area-inset-right))
    calc(36px + env(safe-area-inset-bottom))
    max(var(--owner-gutter), env(safe-area-inset-left));
}

.owner-shell__body > .owner-shell__state {
  margin: 0;
}

.owner-shell :deep(.owner-search) {
  width: 100%;
  height: 46px;
  padding: 0 12px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.95rem;
  caret-color: var(--kd-primary);
}

.owner-shell :deep(.owner-search:focus-visible),
.owner-shell__link:focus-visible,
.owner-shell__menu:focus-visible,
.owner-shell__close:focus-visible,
.owner-shell__back:focus-visible,
.owner-shell__signout:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .owner-shell__link:hover:not(.is-active) {
    background: color-mix(in srgb, var(--kd-ink) 6%, #faf8f5);
  }

  .owner-shell__back:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .owner-shell__link,
  .owner-shell__link-mark {
    transition: none;
  }

  .owner-shell__link-mark {
    transform: translateY(-50%);
  }
}

/* Same expanded breakpoint as AdminShell and the app rail (EXPANDED_MIN_PX). */
@media (min-width: 840px) {
  .owner-shell {
    --owner-gutter: 32px;
    grid-template-columns: 224px minmax(0, 1fr);
  }

  .owner-shell__nav {
    display: flex;
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
  }

  .owner-shell__menu {
    display: none;
  }

  .owner-shell__top {
    grid-template-areas: "heading bell";
    grid-template-columns: minmax(0, 1fr) auto;
    padding-top: max(20px, env(safe-area-inset-top));
    padding-bottom: 16px;
  }

  .owner-shell__intro {
    max-width: 820px;
    padding-top: 28px;
  }

  .owner-shell__body {
    padding-top: 28px;
    padding-bottom: 48px;
    max-width: 820px;
  }
}

@media (max-width: 359px) {
  .owner-shell {
    --owner-gutter: 12px;
  }

  .owner-shell__menu span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  .owner-shell__menu {
    padding: 0 12px;
  }
}

@media (max-width: 839px) {
  .owner-shell.is-nav-open .owner-shell__scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--kd-ink) 40%, transparent);
  }

  .owner-shell.is-nav-open .owner-shell__nav {
    display: flex;
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 21;
    width: min(280px, 86vw);
    height: auto;
    max-height: 100dvh;
    overflow: auto;
    padding-top: max(28px, env(safe-area-inset-top));
    padding-bottom: max(24px, env(safe-area-inset-bottom));
    padding-left: max(20px, env(safe-area-inset-left));
  }
}

:root.is-android .owner-shell__menu,
:root.is-android .owner-shell__close,
:root.is-android .owner-shell__signout {
  min-height: 48px;
}
</style>
