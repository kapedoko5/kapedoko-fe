<template>
  <IonPage>
    <IonContent class="wallet-content">
      <div class="wallet">
        <header class="wallet__chrome">
          <div class="wallet__bar">
            <button type="button" class="wallet__back" aria-label="Back" @click="goBack">
              <ChevronLeft :size="22" :stroke-width="2.25" aria-hidden="true" />
            </button>
            <div class="wallet__heading">
              <h1>Stamp cards</h1>
              <p>{{ subline }}</p>
            </div>
          </div>
        </header>

        <div
          v-if="(status === 'loading' || status === 'idle') && !items.length"
          class="wallet__skeleton"
          aria-busy="true"
          aria-label="Loading your stamp cards"
        >
          <span v-for="n in 3" :key="n" class="wallet__ghost" :style="{ top: `${(n - 1) * 56}px` }" />
        </div>

        <section v-else-if="status === 'error' && !items.length" class="wallet__empty" aria-labelledby="wallet-error-title">
          <span class="wallet__empty-slot wallet__empty-slot--alert" aria-hidden="true">
            <WifiOff :size="20" :stroke-width="2.25" />
          </span>
          <h2 id="wallet-error-title" class="wallet__empty-title">Couldn’t load your cards</h2>
          <p class="wallet__empty-copy">{{ error }}</p>
          <button type="button" class="wallet__primary" @click="load">Try again</button>
        </section>

        <section v-else-if="!split.stack.length && !split.past.length" class="wallet__empty" aria-labelledby="wallet-empty-title">
          <span class="wallet__empty-slot" aria-hidden="true">
            <Stamp :size="20" :stroke-width="2.25" />
          </span>
          <h2 id="wallet-empty-title" class="wallet__empty-title">No stamp cards yet</h2>
          <p class="wallet__empty-copy">
            Cafes with a stamp card show it on their page. Tap <strong>Add to wallet</strong> there, then show the card’s QR at the counter to collect stamps.
          </p>
          <button type="button" class="wallet__primary" @click="goHome">Find a cafe</button>
        </section>

        <template v-else>
          <p v-if="error" class="wallet__error" role="alert">{{ error }}</p>

          <section v-if="split.stack.length" class="wallet__stack" aria-labelledby="wallet-stack-title">
            <h2 id="wallet-stack-title" class="wallet__sr">Your cards</h2>
            <LoyaltyWalletStack
              :items="split.stack"
              :all-items="items"
              :gains="gains"
              :gains-at="gainsAt"
              :archive="archiveCard"
            />
          </section>
          <p v-else class="wallet__note">
            No cards in progress. Finished cards are below.
          </p>

          <section v-if="split.past.length" class="wallet__past" aria-labelledby="wallet-past-title">
            <h2 id="wallet-past-title" class="wallet__past-heading">
              <button
                type="button"
                class="wallet__past-toggle"
                :aria-expanded="pastOpen"
                aria-controls="wallet-past-list"
                @click="pastOpen = !pastOpen"
              >
                <span>Past cards</span>
                <span class="wallet__count">{{ split.past.length }}</span>
                <ChevronDown class="wallet__chev" :size="18" :stroke-width="2.25" aria-hidden="true" />
              </button>
            </h2>
            <ul v-show="pastOpen" id="wallet-past-list" class="wallet__past-list">
              <li v-for="item in split.past" :key="item.enrollment.id" class="wallet__past-item">
                <div class="wallet__past-face" aria-hidden="true">
                  <LoyaltyCardFace :card="walletCardView(item)" />
                </div>
                <div class="wallet__past-copy">
                  <p class="wallet__past-name">{{ item.card.name }}</p>
                  <p class="wallet__past-meta">
                    {{ stampProgressLabel(item.enrollment.stamps, item.card.total_stamps) }} stamps · {{ walletPastLine(item) }}
                  </p>
                  <p v-if="redeemedCount(item)" class="wallet__past-meta">
                    {{ redeemedCount(item) }} {{ redeemedCount(item) === 1 ? 'reward' : 'rewards' }} used
                  </p>
                </div>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </IonContent>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter, useIonRouter } from '@ionic/vue'
import { ChevronDown, ChevronLeft, Stamp, WifiOff } from 'lucide-vue-next'
import LoyaltyCardFace from '~/components/loyalty/LoyaltyCardFace.vue'
import LoyaltyWalletStack from '~/components/loyalty/LoyaltyWalletStack.vue'
import type { LoyaltyWalletItem } from '~/types/loyalty'
import { authUserId } from '~/utils/auth'
import { walletCardView, walletPastLine, walletSplit } from '~/utils/loyalty-customer'
import { stampProgressLabel } from '~/utils/loyalty-wallet'

definePageMeta({
  middleware: 'auth',
})

useAppTabBar('hide')
useHead({ title: 'Stamp cards' })

const ionRouter = useIonRouter()
const user = useSupabaseUser()
const { items, status, error, gains, gainsAt, load, archive } = useLoyaltyWallet()

const pastOpen = ref(false)
const now = ref(new Date())
const split = computed(() => walletSplit(items.value, now.value))

const subline = computed(() => {
  if (status.value !== 'ready' && !items.value.length) return 'Checking your wallet…'
  const count = split.value.stack.length
  if (!count) return 'Nothing in progress'
  return `${count} ${count === 1 ? 'card' : 'cards'} in your wallet`
})

const redeemedCount = (item: LoyaltyWalletItem) =>
  item.vouchers.filter((voucher) => voucher.status === 'redeemed').length

const archiveCard = async (enrollmentId: string) => {
  await archive(enrollmentId)
}

const goHome = async () => {
  await navigateTo('/app')
}

const goBack = async () => {
  if (ionRouter.canGoBack()) {
    ionRouter.back()
    return
  }
  await navigateTo('/app/profile')
}

onIonViewWillEnter(() => {
  now.value = new Date()
  void load()
})

// A cold open reaches this page before the session settles; load once the account is known.
watch(() => authUserId(user.value), (id) => {
  if (id && status.value === 'idle') void load()
}, { immediate: true })
</script>

<style scoped>
.wallet-content {
  --background: #f2f2f2;
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.wallet {
  min-height: 100%;
  box-sizing: border-box;
  width: min(100%, var(--kd-readable-max, 560px));
  margin-inline: auto;
  padding: 0 20px max(40px, calc(env(safe-area-inset-bottom) + 32px));
  background: #f2f2f2;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.wallet__chrome {
  position: sticky;
  top: 0;
  z-index: 40;
  margin: 0 -20px 16px;
  padding: max(2.75rem, calc(env(safe-area-inset-top) + 16px)) 20px 14px;
  background: #f2f2f2;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 12%, transparent);
}

.wallet__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
}

.wallet__back {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  margin-left: -12px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.wallet__heading {
  flex: 1;
  min-width: 0;
}

.wallet__heading h1 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.wallet__heading p {
  margin: 4px 0 0;
  font-size: 0.75rem;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.wallet__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* --- Loading --- */

.wallet__skeleton {
  position: relative;
  height: calc(112px + min(100vw - 40px, 520px) / 1.586);
}

.wallet__ghost {
  position: absolute;
  left: 0;
  right: 0;
  aspect-ratio: 1.586;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 16%, transparent);
  border-radius: 16px;
  background: #e8e7e4;
  animation: wallet-ghost 1.4s ease-in-out infinite;
}

.wallet__ghost:nth-child(2) { background: #e2e1de; }
.wallet__ghost:nth-child(3) { background: #ecebe8; }

@keyframes wallet-ghost {
  50% { opacity: 0.6; }
}

/* --- Empty / error --- */

.wallet__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  margin-top: 8px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.wallet__empty-slot {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--kd-ink);
  border-radius: 50%;
  background: var(--kd-accent, #d9793b);
  color: var(--kd-ink);
}

.wallet__empty-slot--alert {
  background: #faf8f5;
  color: var(--kd-destructive);
  border-color: var(--kd-destructive);
}

.wallet__empty-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.wallet__empty-copy {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.wallet__primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--kd-ink);
  border-radius: 16px;
  background: var(--kd-accent, #d9793b);
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
}

.wallet__error {
  margin: 0 0 12px;
  color: var(--kd-destructive);
  font-size: 0.8125rem;
  font-weight: 700;
}

.wallet__note {
  margin: 8px 0 0;
  font-size: 0.8125rem;
}

/* --- Past cards --- */

.wallet__past {
  margin-top: 28px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
}

.wallet__past-heading {
  margin: 0;
}

.wallet__past-toggle {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--kd-ink);
  font: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.wallet__count {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 999px;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.wallet__chev {
  margin-left: auto;
  transition: transform 200ms ease;
}

.wallet__past-toggle[aria-expanded='true'] .wallet__chev {
  transform: rotate(180deg);
}

.wallet__past-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.wallet__past-item {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 10px;
  border: 1px dashed color-mix(in srgb, var(--kd-ink) 30%, transparent);
  border-radius: 16px;
  background: #ecebe8;
}

.wallet__past-face {
  filter: grayscale(0.85);
}

.wallet__past-copy p {
  margin: 0;
}

.wallet__past-name {
  font-size: 0.875rem;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.wallet__past-meta {
  margin-top: 2px !important;
  font-size: 0.75rem;
  line-height: 1.3;
  color: color-mix(in srgb, var(--kd-ink) 82%, #ecebe8);
}

.wallet__back:focus-visible,
.wallet__primary:focus-visible,
.wallet__past-toggle:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .wallet__ghost {
    animation: none;
  }

  .wallet__chev {
    transition: none;
  }
}
</style>
