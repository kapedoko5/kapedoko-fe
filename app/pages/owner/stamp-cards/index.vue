<template>
  <IonPage>
    <OwnerShell
      title="Stamp cards"
      :lede="ownerStampCardsLede()"
      :status="pageStatus"
      :error="pageError"
      :claim-count="waitingClaims.length"
    >
      <template v-if="cafes.length" #actions>
        <NuxtLink
          v-if="gates.canAddCard.value"
          class="owner-btn"
          to="/owner/stamp-cards/new"
          @click="goOwner($event, '/owner/stamp-cards/new')"
        >
          <Plus :size="16" :stroke-width="2.25" aria-hidden="true" />
          New stamp card
        </NuxtLink>
        <button
          v-else
          type="button"
          class="owner-btn"
          disabled
          aria-describedby="kd-loyalty-card-limit"
        >
          <Plus :size="16" :stroke-width="2.25" aria-hidden="true" />
          New stamp card
        </button>
      </template>

      <div class="kd-loyalty-list">
        <div
          v-if="cafes.length > 0 && cardBanner.length"
          id="kd-loyalty-card-limit"
          class="kd-loyalty-list__limit"
          :class="{ 'is-full': !gates.canAddCard.value }"
          role="status"
        >
          <p v-for="line in cardBanner" :key="line" class="kd-loyalty-list__limit-line">{{ line }}</p>
          <PlanLocked
            v-if="!gates.canAddCard.value"
            compact
            feature="Another stamp card"
            tier="Pro"
          >
            {{ stampCardsFullCopy(gates.cardViews.value) }}
          </PlanLocked>
        </div>

        <p v-if="cafes.length === 0" class="owner-empty">{{ ownerStampCardsNoCafesCopy() }}</p>

        <div v-else-if="cards.length === 0" class="owner-empty owner-empty--actions">
          <span>{{ ownerStampCardsEmptyCopy() }}</span>
          <NuxtLink
            v-if="gates.canAddCard.value"
            class="owner-btn"
            to="/owner/stamp-cards/new"
            @click="goOwner($event, '/owner/stamp-cards/new')"
          >
            Make a stamp card
          </NuxtLink>
          <NuxtLink class="owner-btn owner-btn--ghost" to="/owner/staff" @click="goOwner($event, '/owner/staff')">
            Invite counter staff
          </NuxtLink>
        </div>

        <ul v-else class="kd-loyalty-list__items">
          <li v-for="(card, index) in cards" :key="card.id" :style="{ '--enter': String(index) }">
            <article class="kd-loyalty-list__card" :aria-labelledby="`kd-loyalty-card-${card.id}`">
              <div class="kd-loyalty-list__face">
                <LoyaltyCardFace :card="faceView(card)" />
              </div>

              <div class="kd-loyalty-list__info">
                <div class="kd-loyalty-list__head">
                  <h2 :id="`kd-loyalty-card-${card.id}`">{{ card.name }}</h2>
                  <p class="admin-status" :class="`admin-status--${card.state}`">{{ loyaltyStateLabel(card.state) }}</p>
                </div>
                <p class="kd-loyalty-list__meta">
                  <span v-if="card.event_label">{{ card.event_label }} · </span>{{ loyaltyCardWhen(card) }}
                </p>
                <p class="kd-loyalty-list__meta">
                  {{ card.total_stamps }} stamps ·
                  {{ card.reward_mode === 'milestones' ? `${card.rewards.length} rewards along the way` : 'Reward when full' }}
                  · {{ card.shops.map((shop) => shop.name).join(', ') }}
                </p>

                <dl class="kd-loyalty-list__stats">
                  <div>
                    <dt>Customers</dt>
                    <dd>{{ card.stats.holders }}</dd>
                  </div>
                  <div>
                    <dt>Stamps given</dt>
                    <dd>{{ card.stats.stamps_given }}</dd>
                  </div>
                  <div>
                    <dt>Rewards unlocked</dt>
                    <dd>{{ card.stats.vouchers_issued }}</dd>
                  </div>
                  <div>
                    <dt>Rewards redeemed</dt>
                    <dd>{{ card.stats.vouchers_redeemed }}</dd>
                  </div>
                </dl>

                <details v-if="card.shops.length > 1" class="kd-loyalty-list__shops">
                  <summary>By cafe</summary>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Cafe</th>
                        <th scope="col">Stamps</th>
                        <th scope="col">Redeemed</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="shop in card.shops" :key="shop.id">
                        <th scope="row">{{ shop.name }}</th>
                        <td>{{ shop.stamps }}</td>
                        <td>{{ shop.redeemed }}</td>
                      </tr>
                    </tbody>
                  </table>
                </details>

                <p v-if="card.locked && card.state !== 'ended'" class="kd-loyalty-list__note">
                  Customers joined, so stamps and rewards are locked.
                </p>
                <p v-if="!card.can_edit" class="kd-loyalty-list__note">
                  Another owner manages this card.
                </p>

                <div v-if="card.can_edit && card.state !== 'ended'" class="kd-loyalty-list__actions">
                  <NuxtLink
                    class="owner-btn owner-btn--ghost"
                    :to="ownerStampCardEditPath(card.id)"
                    :aria-label="`Edit ${card.name}`"
                    @click="goOwner($event, ownerStampCardEditPath(card.id))"
                  >
                    Edit
                  </NuxtLink>
                  <button
                    type="button"
                    class="owner-btn owner-btn--danger"
                    :disabled="endingId === card.id || saving"
                    :aria-busy="endingId === card.id || undefined"
                    :aria-label="`End ${card.name}`"
                    @click="onEnd(card)"
                  >
                    <OwnerBusyLabel :busy="endingId === card.id">
                      {{ endingId === card.id ? 'Ending…' : 'End card' }}
                    </OwnerBusyLabel>
                  </button>
                </div>
              </div>
            </article>
          </li>
        </ul>
      </div>
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter } from '@ionic/vue'
import { Plus } from 'lucide-vue-next'
import LoyaltyCardFace from '~/components/loyalty/LoyaltyCardFace.vue'
import OwnerBusyLabel from '~/components/owner-portal/OwnerBusyLabel.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import PlanLocked from '~/components/plan/PlanLocked.vue'
import type { OwnerLoyaltyCard } from '~/types/loyalty'
import { loyaltyCardWhen } from '~/utils/loyalty-cards'
import { loyaltyCafeLine, type LoyaltyFaceView } from '~/utils/loyalty-face'
import { approvedOwnedCafes } from '~/utils/owner-ads'
import {
  loyaltyStateLabel,
  ownerEndCardMessage,
  ownerEndCardTitle,
  ownerStampCardEditPath,
  ownerStampCardsEmptyCopy,
  ownerStampCardsLede,
  ownerStampCardsNoCafesCopy,
} from '~/utils/owner-loyalty'
import { settleOwnerIonPages } from '~/utils/owner-nav'
import { stampCardBannerLines, stampCardsFullCopy } from '~/utils/plan-ui'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const loyalty = useOwnerLoyalty()
const toast = useOwnerToast()
const confirm = useOwnerConfirm()
const { ownedShops, waitingClaims, status, error: deskError, loadDesk } = desk
const { cards, cardsStatus, saving, loadCards, endCard } = loyalty

const endingId = ref('')
const loadError = ref('')

const cafes = computed(() => approvedOwnedCafes(ownedShops.value))
const gates = useOwnerPlanGates(cafes)
const cardBanner = computed(() => stampCardBannerLines(gates.cardViews.value))

const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  if (status.value !== 'ready') return status.value
  if (cardsStatus.value === 'idle' || cardsStatus.value === 'loading') return 'loading' as const
  return 'ready' as const
})
const pageError = computed(() => loadError.value || deskError.value)

function faceView(card: OwnerLoyaltyCard): LoyaltyFaceView {
  const first = cafes.value.find((shop) => card.shops.some((row) => row.id === shop.id))
  return {
    name: card.name,
    eventLabel: card.event_label,
    backgroundKey: card.background_key,
    textHex: card.text_hex,
    accentHex: card.accent_hex,
    scrim: card.scrim,
    stamps: 0,
    totalStamps: card.total_stamps,
    cafeName: loyaltyCafeLine(card.shops.map((shop) => shop.name)),
    cafeLogoKey: first?.logo_object_key ?? null,
  }
}

const goOwner = (event: MouseEvent, to: string) => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(to).then(() => {
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  })
}

const onEnd = async (card: OwnerLoyaltyCard) => {
  const choice = await confirm.ask({
    title: ownerEndCardTitle(card.name),
    message: ownerEndCardMessage(card.stats.holders),
    confirmLabel: 'End card',
    variant: 'destructive',
  })
  if (!choice.confirmed) return
  endingId.value = card.id
  try {
    await endCard(card.id)
    void desk.reloadPlan()
    toast.success('Stamp card ended', `${card.name} no longer takes stamps.`)
  } catch (err) {
    toast.error('Could not end this stamp card', err)
  } finally {
    endingId.value = ''
  }
}

const boot = async () => {
  loadError.value = ''
  await loadDesk()
  if (desk.access.value !== 'allowed') return
  try {
    await loadCards()
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load stamp cards.'
  }
}

onMounted(() => {
  void boot()
})

onIonViewWillEnter(() => {
  if (cardsStatus.value === 'ready') void loadCards().catch(() => {})
})
</script>

<style scoped>
.kd-loyalty-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
}

.kd-loyalty-list__limit {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.kd-loyalty-list__limit-line {
  margin: 0;
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-list__items {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kd-loyalty-list__card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  animation: kd-loyalty-settle 460ms cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(var(--enter, 0) * 32ms);
}

@media (min-width: 720px) {
  .kd-loyalty-list__card {
    grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
    align-items: start;
  }
}

.kd-loyalty-list__face {
  width: 100%;
  max-width: 320px;
}

.kd-loyalty-list__info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.kd-loyalty-list__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.kd-loyalty-list__head h2 {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
}

.kd-loyalty-list__meta,
.kd-loyalty-list__note {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.7875rem;
  line-height: 1.3;
}

.kd-loyalty-list__note {
  font-weight: 700;
}

.kd-loyalty-list__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 8px;
  margin: 4px 0 0;
}

.kd-loyalty-list__stats div {
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
  border-radius: 16px;
}

.kd-loyalty-list__stats dt {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
}

.kd-loyalty-list__stats dd {
  margin: 2px 0 0;
  font-size: 1.1rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-list__shops summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  font-size: 0.7875rem;
  font-weight: 700;
  cursor: pointer;
}

.kd-loyalty-list__shops summary:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
  border-radius: 8px;
}

.kd-loyalty-list__shops table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.7875rem;
  font-variant-numeric: tabular-nums;
}

.kd-loyalty-list__shops th,
.kd-loyalty-list__shops td {
  padding: 8px 10px;
  border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 14%, transparent);
  text-align: left;
}

.kd-loyalty-list__shops thead th {
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
}

.kd-loyalty-list__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-top: 4px;
}

@keyframes kd-loyalty-settle {
  from {
    opacity: 0;
    transform: translateY(6px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .kd-loyalty-list__card {
    animation: none;
  }
}

:root.is-android .kd-loyalty-list__shops summary {
  min-height: 48px;
}
</style>
