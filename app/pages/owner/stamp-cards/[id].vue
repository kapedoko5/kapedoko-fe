<template>
  <IonPage>
    <OwnerShell
      :title="card ? card.name : 'Stamp card'"
      :lede="card ? lede : undefined"
      :status="pageStatus"
      :error="pageError"
      :claim-count="waitingClaims.length"
    >
      <p v-if="!card" class="owner-empty">
        This stamp card was not found. It may belong to a cafe you no longer manage.
      </p>

      <div v-else-if="readOnly" class="kd-loyalty-readonly">
        <p class="owner-empty">{{ readOnlyCopy }}</p>
        <div class="kd-loyalty-readonly__preview">
          <LoyaltyCardPreview :card="readOnlyView" />
        </div>
      </div>

      <OwnerLoyaltyCardForm
        v-else
        :key="card.id"
        ref="form"
        :cafes="cafes"
        :card="card"
        :saving="saving"
        :branding-ids="gates.brandingIds.value"
        :branding-tier="gates.brandingTier.value"
        :shareable-ids="gates.shareableIds.value"
        :multi-tier="gates.multiTier.value"
        submit-label="Save changes"
        @submit="onSubmit"
        @invalid="onInvalid"
      />
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import { onIonViewWillEnter, useIonRouter } from '@ionic/vue'
import LoyaltyCardPreview from '~/components/loyalty/LoyaltyCardPreview.vue'
import OwnerLoyaltyCardForm from '~/components/owner-portal/OwnerLoyaltyCardForm.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import { shopIdFromRoute } from '~/utils/approved-shops'
import { loyaltyCardWhen } from '~/utils/loyalty-cards'
import { loyaltyCafeLine, type LoyaltyCardView } from '~/utils/loyalty-face'
import { approvedOwnedCafes } from '~/utils/owner-ads'
import { loyaltyStateLabel, type OwnerLoyaltyFormSubmit } from '~/utils/owner-loyalty'
import { settleOwnerIonPages } from '~/utils/owner-nav'

definePageMeta({
  middleware: ['owner'],
})

const route = useRoute()
const ionRouter = useIonRouter()
const desk = useOwnerPortal()
const loyalty = useOwnerLoyalty()
const toast = useOwnerToast()
const busy = useOwnerBusy()
const { ownedShops, waitingClaims, status, error: deskError, loadDesk } = desk
const { cardsStatus, saving, loadCards, saveCard, cardById } = loyalty

const form = ref<{ markSaved: (backgroundKey: string | null) => void } | null>(null)
const loadError = ref('')

/** Card ids are UUIDs, so the shop-id parser reads them too. */
function resolveCardId(): string {
  const param = route.params.id
  const href = import.meta.client ? `${window.location.pathname}${window.location.hash}` : ''
  return (
    shopIdFromRoute(route.path, param)
    || shopIdFromRoute(String(ionRouter.routeInfo?.pathname || ''), param)
    || shopIdFromRoute(href, param)
  )
}

const cardId = computed(() => resolveCardId())
const card = computed(() => (cardId.value ? cardById(cardId.value) : null))
const cafes = computed(() => approvedOwnedCafes(ownedShops.value))
const gates = useOwnerPlanGates(cafes)

const readOnly = computed(() => Boolean(card.value && (!card.value.can_edit || card.value.state === 'ended')))
const readOnlyCopy = computed(() => {
  if (!card.value) return ''
  if (card.value.state === 'ended') return 'This stamp card has ended, so it can no longer be edited. Make a new card instead.'
  return 'Another owner manages this card, so only they can edit it.'
})
const lede = computed(() => (
  card.value ? `${loyaltyStateLabel(card.value.state)} · ${loyaltyCardWhen(card.value)}` : ''
))

const readOnlyView = computed<LoyaltyCardView>(() => {
  const value = card.value!
  const names = value.shops.map((shop) => shop.name)
  return {
    name: value.name,
    eventLabel: value.event_label,
    backgroundKey: value.background_key,
    textHex: value.text_hex,
    accentHex: value.accent_hex,
    scrim: value.scrim,
    stamps: 0,
    totalStamps: value.total_stamps,
    cafeName: loyaltyCafeLine(names),
    rewards: value.rewards,
    startsAt: value.starts_at,
    endsAt: value.ends_at,
    terms: value.terms,
    cafeNames: names,
    repeatable: value.repeatable,
  }
})

const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  if (status.value !== 'ready') return status.value
  if (cardsStatus.value === 'idle' || cardsStatus.value === 'loading') return 'loading' as const
  return 'ready' as const
})
const pageError = computed(() => loadError.value || deskError.value)

const onInvalid = (message: string) => {
  toast.warning('Check the stamp card', message)
}

const onSubmit = async (payload: OwnerLoyaltyFormSubmit) => {
  try {
    const saved = await busy.track(
      payload.backgroundFile ? 'Uploading the card image…' : 'Saving changes…',
      () => saveCard(payload),
    )
    form.value?.markSaved(saved.background_key)
    toast.success('Changes saved', `${saved.name} is up to date.`)
  } catch (err) {
    toast.error('Could not save this stamp card', err)
  }
}

const boot = async () => {
  loadError.value = ''
  await loadDesk()
  if (desk.access.value !== 'allowed') return
  if (cardsStatus.value === 'ready' && card.value) return
  try {
    await loadCards()
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load this stamp card.'
  }
}

onMounted(() => {
  void boot()
})

onIonViewWillEnter(() => {
  if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
})
</script>

<style scoped>
.kd-loyalty-readonly {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.kd-loyalty-readonly__preview {
  width: 100%;
  max-width: 420px;
}
</style>
