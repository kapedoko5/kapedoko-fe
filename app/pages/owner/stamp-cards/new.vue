<template>
  <IonPage>
    <OwnerShell
      title="New stamp card"
      lede="Design the card, set the rules, then pick the cafes that stamp it."
      :status="pageStatus"
      :error="deskError"
      :claim-count="waitingClaims.length"
    >
      <p v-if="cafes.length === 0" class="owner-empty">{{ ownerStampCardsNoCafesCopy() }}</p>
      <PlanLocked
        v-if="cafes.length > 0 && !gates.canAddCard.value"
        compact
        feature="Another stamp card"
        tier="Pro"
      >
        {{ stampCardsFullCopy(gates.cardViews.value) }}
      </PlanLocked>
      <OwnerLoyaltyCardForm
        v-if="cafes.length > 0"
        :cafes="cafes"
        :branding-ids="gates.brandingIds.value"
        :branding-tier="gates.brandingTier.value"
        :shareable-ids="gates.shareableIds.value"
        :multi-tier="gates.multiTier.value"
        :saving="saving"
        submit-label="Publish stamp card"
        @submit="onSubmit"
        @invalid="onInvalid"
      />
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import OwnerLoyaltyCardForm from '~/components/owner-portal/OwnerLoyaltyCardForm.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import PlanLocked from '~/components/plan/PlanLocked.vue'
import { stampCardsFullCopy } from '~/utils/plan-ui'
import { approvedOwnedCafes } from '~/utils/owner-ads'
import { ownerStampCardsNoCafesCopy, type OwnerLoyaltyFormSubmit } from '~/utils/owner-loyalty'
import { settleOwnerIonPages } from '~/utils/owner-nav'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const loyalty = useOwnerLoyalty()
const toast = useOwnerToast()
const busy = useOwnerBusy()
const { ownedShops, waitingClaims, status, error: deskError, loadDesk } = desk
const { saving, saveCard } = loyalty

const cafes = computed(() => approvedOwnedCafes(ownedShops.value))
const gates = useOwnerPlanGates(cafes)
const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  return status.value
})

const onInvalid = (message: string) => {
  toast.warning('Check the stamp card', message)
}

const onSubmit = async (payload: OwnerLoyaltyFormSubmit) => {
  try {
    const saved = await busy.track(
      payload.backgroundFile ? 'Uploading the card image…' : 'Saving the stamp card…',
      () => saveCard(payload),
    )
    void desk.reloadPlan()
    toast.success('Stamp card saved', `${saved.name} is ready. Invite your counter staff so they can add stamps.`)
    await navigateTo('/owner/stamp-cards')
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  } catch (err) {
    toast.error('Could not save this stamp card', err)
  }
}

onMounted(() => {
  void loadDesk()
})
</script>
