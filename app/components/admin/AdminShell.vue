<template>
  <IonContent :scroll-y="false" class="admin-shell-content">
    <div ref="shellEl" class="admin-shell" :class="{ 'is-nav-open': navOpen, 'admin-shell--cafe': layout === 'cafe' }">
      <div
        v-if="navOpen"
        class="admin-shell__scrim"
        aria-hidden="true"
        @click="navOpen = false"
      />

      <aside :id="navId" class="admin-shell__nav" :aria-hidden="!desktop && !navOpen">
        <div class="admin-shell__brand">
          <img src="/assets/kapedoko-horizontal-text_dark.png" alt="kapé DOKO" width="132" height="28" />
          <p>{{ navRole === 'auditor' ? 'Auditor' : 'Admin' }}</p>
          <button
            v-if="!desktop"
            type="button"
            class="admin-shell__close"
            aria-label="Close admin navigation"
            @click="navOpen = false"
          >
            Close
          </button>
        </div>
        <nav aria-label="Admin">
          <div
            v-for="group in groups"
            :key="group.id"
            class="admin-shell__group"
            role="group"
            :aria-labelledby="group.label ? `${navId}-${group.id}` : undefined"
          >
            <p v-if="group.label" :id="`${navId}-${group.id}`" class="admin-shell__group-label">{{ group.label }}</p>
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
                class="admin-shell__link"
                :class="{ 'is-active': active === item.id }"
                :aria-current="active === item.id ? 'page' : undefined"
                @click.prevent="go(item.href)"
              >
                <span class="admin-shell__link-mark" aria-hidden="true" />
                {{ item.label }}
                <span
                  v-if="navCount(item.id) > 0"
                  class="admin-shell__badge"
                  :aria-label="`${navCount(item.id)} waiting`"
                >{{ navCount(item.id) }}</span>
              </a>
            </NuxtLink>
          </div>
        </nav>
        <button type="button" class="admin-shell__signout" :disabled="signingOut" @click="onSignOut">
          {{ signingOut ? 'Signing out…' : 'Sign out' }}
        </button>
        <NuxtLink to="/app" class="admin-shell__back" @click.prevent="backToApp">Back to app</NuxtLink>
      </aside>

      <div class="admin-shell__main" :inert="navOpen && !desktop ? true : undefined">
        <!-- Sticky bar keeps Menu + bell in reach while the page scrolls; lede and actions scroll away. -->
        <header class="admin-shell__top">
          <button
            type="button"
            class="admin-shell__menu"
            :aria-expanded="navOpen"
            :aria-controls="navId"
            @click="navOpen = !navOpen"
          >
            <MenuIcon :size="18" :stroke-width="2.25" aria-hidden="true" />
            <span>Menu</span>
          </button>
          <div class="admin-shell__heading" :class="{ 'has-back': Boolean(backNav) }">
            <AdminBackButton
              v-if="backNav"
              :to="backNav.to"
              :label="backNav.label"
              @navigate="go"
            />
            <h1>{{ title }}</h1>
          </div>
          <NotificationBell class="admin-shell__bell" :on-open="openNotifications" />
        </header>
        <div v-if="lede || $slots.actions" class="admin-shell__intro">
          <p v-if="lede" class="admin-shell__lede">{{ lede }}</p>
          <div v-if="$slots.actions" class="admin-shell__actions">
            <slot name="actions" />
          </div>
        </div>
        <div
          class="admin-shell__body"
          :aria-busy="!status || status === 'idle' || status === 'loading' ? 'true' : undefined"
        >
          <p v-if="!status || status === 'idle' || status === 'loading'" class="admin-shell__state" role="status">
            <AdminBusyLabel busy>Loading…</AdminBusyLabel>
          </p>
          <p v-else-if="status === 'forbidden'" class="admin-shell__state">This portal is for KapeDoko staff.</p>
          <p v-else-if="status === 'error'" class="admin-shell__state admin-shell__state--error">{{ error }}</p>
          <template v-else>
            <p v-if="error" class="admin-shell__state admin-shell__state--error" role="alert">{{ error }}</p>
            <slot />
          </template>
        </div>
      </div>
    </div>
    <AdminToastStack v-if="isFeedbackHost" />
    <AdminBusyOverlay v-if="isFeedbackHost" />
    <AdminConfirmHost v-if="isFeedbackHost" />
  </IonContent>
</template>

<script lang="ts" setup>
import { IonContent, useIonRouter } from '@ionic/vue'
import { Menu as MenuIcon } from 'lucide-vue-next'
import AdminBackButton from '~/components/admin/AdminBackButton.vue'
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'
import AdminBusyOverlay from '~/components/admin/AdminBusyOverlay.vue'
import AdminConfirmHost from '~/components/admin/AdminConfirmHost.vue'
import AdminToastStack from '~/components/admin/AdminToastStack.vue'
import NotificationBell from '~/components/notifications/NotificationBell.vue'
import { adminBackNav, adminNavIdFromPath, staffNavGroups } from '~/utils/admin-nav'
import { isForeignSurface, isSameAppPath, resolveAppPath } from '~/utils/app-tabs'
import { PORTAL_PAGE_PATH_ATTR, portalNavGate, settlePortalIonPages } from '~/utils/portal-nav'
import { EXPANDED_MIN_PX } from '~/utils/viewport-layout'

const props = withDefaults(
  defineProps<{
    title: string
    lede?: string
    status?: 'idle' | 'loading' | 'ready' | 'forbidden' | 'error'
    error?: string
    pendingCount?: number
    claimCount?: number
    proofCount?: number
    navRole?: 'admin' | 'auditor'
    layout?: 'cafe'
    /**
     * Override the resolved parent path. Nested cafe/audit routes already
     * resolve on their own; pass this only when a page needs a different parent.
     */
    backTo?: string
    /** Override the visible destination name next to the chevron. */
    backLabel?: string
  }>(),
  {
    pendingCount: 0,
    claimCount: 0,
    proofCount: 0,
    navRole: 'admin',
  },
)

const route = useRoute()
const ionRouter = useIonRouter()
const navOpen = ref(false)
const desktop = ref(true)
const shellEl = ref<HTMLElement | null>(null)
const signingOut = ref(false)
const { signOut } = useAuth()
const feedbackOwnerId = useId()
const navId = `admin-nav-${feedbackOwnerId}`
const feedbackHostId = useState<string | null>('kd-admin-feedback-host', () => null)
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
const pendingPath = useState<string | null>('kd-admin-nav-path', () => null)
const groups = computed(() => staffNavGroups(props.navRole))

/*
 * Queue badges read the admin data already cached by whichever page loaded it
 * (useAdminData / useAmenityVerifications share these keys). No fetch happens here;
 * a page that passes its own count wins.
 */
const cachedShops = useState<Array<{ status: string }>>('kd-admin-shops', () => [])
const cachedClaims = useState<Array<{ status: string }>>('kd-admin-claims', () => [])
const cachedReports = useState<Array<{ status: string }>>('kd-admin-reports', () => [])
const cachedProofs = useState<Array<{ status: string }>>('kd-amenity-verifications', () => [])
const countWhere = (rows: Array<{ status: string }>, status: string) =>
  rows.filter((row) => row.status === status).length
const navCount = (id: string): number => {
  if (props.navRole === 'auditor') {
    return id === 'verifications' ? props.proofCount || countWhere(cachedProofs.value, 'pending') : 0
  }
  if (id === 'requests') return props.pendingCount || countWhere(cachedShops.value, 'pending')
  if (id === 'claims') return props.claimCount || countWhere(cachedClaims.value, 'pending')
  if (id === 'verifications') return props.proofCount || countWhere(cachedProofs.value, 'pending')
  if (id === 'moderation') return countWhere(cachedReports.value, 'open')
  return 0
}
const active = computed(() => adminNavIdFromPath(pendingPath.value || route.path))
const revealAppTabBar = useRevealAppTabBar()
useAdminPageTabLock(shellEl)

const hideOwnedPage = () => {
  const page = shellEl.value?.closest('.ion-page')
  if (!page) return
  page.classList.add('ion-page-hidden')
  page.setAttribute('aria-hidden', 'true')
}

const backNav = computed(() => {
  const label = props.backLabel?.trim()
  if (props.backTo) return { to: props.backTo, label: label || 'Back' }
  const auto = adminBackNav(resolveAppPath(route.path, browserPath()), route.query)
  if (!auto) return null
  return label ? { ...auto, label } : auto
})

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
  // A double-click lands here twice while the admin middleware is still awaiting the network.
  const ticket = portalNavGate.begin(href)
  if (ticket === null) return
  let failure: unknown
  try {
    // router.push, not navigateTo: navigateTo returns without navigating while another
    // navigation's middleware is running, which would drop a click on a different item.
    failure = await router.push(href)
  }
  finally {
    portalNavGate.end(ticket)
  }
  // A cancelled push was replaced by a newer one, which settles for itself.
  if (!failure && import.meta.client) requestAnimationFrame(settlePortalIonPages)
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
  navOpen.value = false
  try {
    await signOut()
    hideOwnedPage()
    revealAppTabBar('/login')
    await navigateTo('/login')
  } finally {
    signingOut.value = false
  }
}

watch(() => route.path, (routePath) => {
  // Nuxt's route only catches up on some navigations (e.g. a repeat click on the
  // current item), so compare against the URL, never the stale route.
  const path = livePath(routePath)
  if (pendingPath.value && adminNavIdFromPath(path) === adminNavIdFromPath(pendingPath.value)) {
    pendingPath.value = null
  }
  if (!import.meta.client || !shellEl.value) return
  if (isForeignSurface(path) && adminNavIdFromPath(ownedPath) === adminNavIdFromPath(path)) return
  const page = shellEl.value.closest('.ion-page')
  if (!page) return
  if (!isForeignSurface(path)) {
    hideOwnedPage()
    revealAppTabBar(path)
    return
  }
  const pages = document.querySelectorAll('ion-router-outlet .ion-page')
  if (pages.length < 2) return
  hideOwnedPage()
})
</script>

<style scoped>
.admin-shell-content {
  --background: #f2f2f2;
  --overflow: hidden;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.admin-shell-content :deep(.inner-scroll),
.admin-shell-content :deep(.scroll-y),
.admin-shell-content :deep(.overscroll) {
  position: absolute;
  inset: 0;
  height: 100%;
  overflow: hidden;
}

.admin-shell {
  display: grid;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: #f2f2f2;
  color: var(--kd-ink);
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 28%, transparent) #f2f2f2;
}

.admin-shell__scrim {
  display: none;
}

.admin-shell__nav {
  display: none;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  padding: 24px 18px;
  background: #faf8f5;
  border-right: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.admin-shell__brand {
  display: grid;
  flex-shrink: 0;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  align-items: center;
}

.admin-shell__brand img {
  display: block;
  width: 132px;
  height: auto;
  grid-column: 1;
}

.admin-shell__brand p {
  margin: 0;
  grid-column: 1;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
}

.admin-shell__close,
.admin-shell__signout {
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

.admin-shell__close {
  grid-column: 2;
  grid-row: 1 / span 2;
}

.admin-shell__nav nav {
  display: grid;
  flex: 1 1 auto;
  align-content: start;
  gap: 4px;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 28%, transparent) #faf8f5;
}

.admin-shell__group {
  display: grid;
  gap: 4px;
}

.admin-shell__group + .admin-shell__group {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.admin-shell__group-label {
  margin: 0;
  padding: 2px 16px 2px;
  color: color-mix(in srgb, var(--kd-ink) 64%, #faf8f5);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  line-height: 1.4;
}

.admin-shell__link,
.admin-shell__back,
.admin-shell__menu,
.admin-shell__signout,
.admin-btn,
.admin-chip {
  font-family: inherit;
}

.admin-shell__link {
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

.admin-shell__link-mark {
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

.admin-shell__link.is-active {
  background: color-mix(in srgb, var(--kd-primary) 14%, #faf8f5);
  color: var(--kd-primary);
  font-weight: 700;
}

.admin-shell__link.is-active .admin-shell__link-mark {
  opacity: 1;
  transform: translateY(-50%) scaleY(1);
}

.admin-shell__signout {
  flex-shrink: 0;
  margin-top: auto;
  text-align: left;
}

.admin-shell__back {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  min-height: 44px;
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
  text-decoration: none;
}

.admin-shell__badge {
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

.admin-shell__main {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}

.admin-shell {
  --admin-gutter: 16px;
}

.admin-shell__top {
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
    max(var(--admin-gutter), env(safe-area-inset-right))
    10px
    max(var(--admin-gutter), env(safe-area-inset-left));
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  background: #faf8f5;
}

.admin-shell__heading {
  grid-area: heading;
  min-width: 0;
}

.admin-shell__heading h1 {
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.admin-shell__intro {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  padding:
    16px
    max(var(--admin-gutter), env(safe-area-inset-right))
    0
    max(var(--admin-gutter), env(safe-area-inset-left));
}

.admin-shell__lede {
  flex: 1 1 20rem;
  min-width: 0;
  max-width: 62ch;
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.4;
  text-wrap: pretty;
}

.admin-shell__heading.has-back {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.admin-shell__heading.has-back :deep(.admin-back) {
  margin: -8px 0 -4px -10px;
}

.admin-shell__heading.has-back h1 {
  overflow-wrap: anywhere;
}

.admin-shell__heading h1 {
  margin: 0;
  font-size: clamp(1.125rem, 0.95rem + 0.9vw, 1.325rem);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.admin-shell__state {
  margin: 8px 0 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.admin-shell__state--error {
  color: var(--kd-destructive);
  font-weight: 700;
}

.admin-shell__menu {
  grid-area: menu;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px 0 10px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font-size: 0.7875rem;
  font-weight: 700;
  cursor: pointer;
}

.admin-shell__menu svg {
  flex: none;
}

.admin-shell__bell {
  grid-area: bell;
  flex: 0 0 44px;
}

.admin-shell__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.admin-shell__body {
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding:
    16px
    max(var(--admin-gutter), env(safe-area-inset-right))
    calc(32px + env(safe-area-inset-bottom))
    max(var(--admin-gutter), env(safe-area-inset-left));
}

.admin-shell__body > .admin-shell__state {
  margin: 0;
}

.admin-shell :deep(.admin-grid) {
  display: grid;
  gap: 12px;
}

.admin-shell :deep(.admin-stats) {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.admin-shell :deep(.admin-card),
.admin-shell :deep(.admin-panel) {
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.admin-shell :deep(.admin-card h2),
.admin-shell :deep(.admin-panel h2) {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.admin-shell :deep(.admin-card p),
.admin-shell :deep(.admin-meta) {
  margin: 6px 0 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.admin-shell :deep(.report-quote) {
  margin: 10px 0 0;
  padding: 0;
  border: 0;
  color: var(--kd-ink);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.admin-shell :deep(.admin-toolbar) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 0;
}

.admin-shell :deep(.admin-search) {
  flex: 1;
  min-width: 180px;
  min-height: 46px;
  width: 100%;
  padding: 0 4px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.95rem;
}

.admin-shell :deep(.admin-field input),
.admin-shell :deep(.admin-field select),
.admin-shell :deep(.admin-field textarea) {
  min-height: 44px;
  width: 100%;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #faf8f5;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.95rem;
}

.admin-shell :deep(.admin-field input[type='checkbox']) {
  width: 20px;
  min-height: 20px;
  padding: 0;
  accent-color: var(--kd-primary);
}

.admin-shell :deep(.admin-field:has(> input[type='checkbox'])) {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  font-size: 0.7875rem;
}

.admin-shell :deep(.admin-search::placeholder),
.admin-shell :deep(.admin-field input::placeholder) {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
}

.admin-shell__signout:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.admin-shell :deep(.admin-range) {
  font-variant-numeric: tabular-nums;
}

.admin-shell :deep(.admin-table .admin-range) {
  white-space: nowrap;
}

.admin-shell :deep(.admin-card .admin-range) {
  display: block;
  white-space: normal;
}

.admin-shell :deep(.admin-facts) {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0 0 16px;
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.admin-shell :deep(.admin-facts span) {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
}

.admin-shell :deep(.admin-rail) {
  margin: 0;
}

.admin-shell :deep(.admin-rail__head) {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 12px;
  margin-bottom: 8px;
}

.admin-shell :deep(.admin-rail__head h2) {
  margin: 0;
  font-size: 0.95rem;
}

.admin-shell :deep(.admin-rail__all) {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin: -12px 0 -12px auto;
  color: var(--kd-primary);
  font-size: 0.7875rem;
  font-weight: 700;
  text-decoration: none;
}

.admin-shell :deep(.admin-rail__all:focus-visible) {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
  border-radius: 8px;
}

.admin-shell :deep(.admin-rail__head p),
.admin-shell :deep(.admin-rail__empty) {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
}

.admin-shell :deep(.admin-rail__scroller) {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 4px;
  scrollbar-color: color-mix(in srgb, var(--kd-ink) 28%, transparent) #f2f2f2;
}

.admin-shell :deep(.admin-ticket) {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
  max-width: 220px;
  min-height: 64px;
  padding: 12px;
  border-radius: 16px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  text-decoration: none;
  animation: admin-stamp 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.admin-shell :deep(.admin-ticket__name) {
  overflow: hidden;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-shell :deep(.admin-ticket__addr) {
  overflow: hidden;
  font-size: 0.75rem;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-shell :deep(.admin-ledger) {
  padding: 8px 16px 4px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.admin-shell :deep(.admin-form) {
  display: grid;
  gap: 16px;
}

.admin-shell :deep(.admin-form > .admin-panel) {
  display: grid;
  gap: 16px;
}

.admin-shell :deep(.admin-field) {
  display: grid;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
}

.admin-shell :deep(.admin-error) {
  margin: 0;
  color: var(--kd-destructive);
  font-size: 13px;
  font-weight: 700;
}

.admin-shell :deep(.admin-row-actions) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.admin-shell :deep(.admin-label) {
  display: block;
  font-size: 0.7875rem;
  font-weight: 700;
}

.admin-shell :deep(.admin-pay) {
  display: grid;
  gap: 10px;
  margin: 12px 0 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.admin-shell :deep(.admin-pay legend) {
  padding: 0;
  margin: 0 0 6px;
}

.admin-shell :deep(.admin-pay__row) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.admin-shell :deep(.admin-pay__name) {
  min-width: 44px;
  font-size: 0.7875rem;
  font-weight: 700;
}

@keyframes admin-stamp {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .admin-shell__link:hover:not(.is-active) {
    background: color-mix(in srgb, var(--kd-ink) 6%, #faf8f5);
  }

  .admin-shell__back:hover,
  .admin-shell__signout:hover:not(:disabled) {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .admin-shell :deep(.admin-ticket:hover) {
    filter: brightness(0.97);
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-shell :deep(.admin-ticket) {
    animation: none;
  }

  .admin-shell__link,
  .admin-shell__link-mark {
    transition: none;
  }

  .admin-shell__link-mark {
    transform: translateY(-50%);
  }
}

@media (max-width: 767px) {
  .admin-shell :deep(.admin-ledger) {
    padding: 0;
    border: 0;
    background: transparent;
  }
}

@media (min-width: 768px) {
  .admin-shell :deep(.admin-stats) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .admin-shell :deep(.admin-form) {
    grid-template-columns: 1fr 1fr;
    align-items: start;
  }

  .admin-shell :deep(.admin-form > .admin-span),
  .admin-shell :deep(.admin-form > .admin-panel) {
    grid-column: 1 / -1;
  }
}

@media (min-width: 840px) {
  .admin-shell {
    grid-template-columns: 224px minmax(0, 1fr);
  }

  .admin-shell__nav {
    display: flex;
    height: 100%;
    max-height: 100%;
    overflow: hidden;
  }

  .admin-shell__menu {
    display: none;
  }

  .admin-shell {
    --admin-gutter: 28px;
  }

  .admin-shell__top {
    grid-template-areas: "heading bell";
    grid-template-columns: minmax(0, 1fr) auto;
    padding-top: max(16px, env(safe-area-inset-top));
    padding-bottom: 14px;
  }

  .admin-shell__intro {
    max-width: 1280px;
    padding-top: 24px;
  }

  .admin-shell__body {
    padding-top: 24px;
    padding-bottom: 40px;
    max-width: 1280px;
  }
}

@media (min-width: 1024px) {
  .admin-shell :deep(.admin-stats) {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
}

@media (max-width: 839px) {
  .admin-shell.is-nav-open .admin-shell__scrim {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--kd-ink) 40%, transparent);
  }

  .admin-shell.is-nav-open .admin-shell__nav {
    display: flex;
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 21;
    width: min(280px, 86vw);
    height: auto;
    max-height: 100dvh;
    overflow: hidden;
    padding-top: max(24px, env(safe-area-inset-top));
    padding-bottom: max(24px, env(safe-area-inset-bottom));
    padding-left: max(18px, env(safe-area-inset-left));
  }
}

.admin-shell :deep(.admin-search:focus-visible),
.admin-shell :deep(.admin-field input:focus-visible),
.admin-shell :deep(.admin-field select:focus-visible),
.admin-shell :deep(.admin-field textarea:focus-visible),
.admin-shell :deep(.admin-picker__trigger:focus-visible),
.admin-shell :deep(.admin-ticket:focus-visible),
.admin-shell__link:focus-visible,
.admin-shell__menu:focus-visible,
.admin-shell__close:focus-visible,
.admin-shell__signout:focus-visible,
.admin-shell__back:focus-visible,
.admin-shell :deep(.admin-back:focus-visible) {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.admin-shell.admin-shell--cafe {
  --admin-gutter: 20px;
}

.admin-shell--cafe .admin-shell__body {
  padding-top: 20px;
}

@media (min-width: 840px) {
  .admin-shell.admin-shell--cafe {
    --admin-gutter: 32px;
  }

  .admin-shell--cafe .admin-shell__top {
    padding-top: max(20px, env(safe-area-inset-top));
    padding-bottom: 16px;
  }

  .admin-shell--cafe .admin-shell__body {
    padding-top: 28px;
    padding-bottom: 48px;
  }
}

@media (max-width: 359px) {
  .admin-shell {
    --admin-gutter: 12px;
  }

  .admin-shell__menu span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  .admin-shell__menu {
    padding: 0 12px;
  }
}

:root.is-android .admin-shell__close,
:root.is-android .admin-shell__menu,
:root.is-android .admin-shell__signout {
  min-height: 48px;
}
</style>
