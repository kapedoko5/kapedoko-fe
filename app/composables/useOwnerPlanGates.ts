import type { Ref } from 'vue'
import type { ShopRow } from '~/types/shop'
import { cafeLimitViews, hasRoomSomewhere, unlockingTier, unlockingTierForLimit } from '~/utils/plan-ui'
import type { LimitKey } from '~/utils/plans'

/**
 * Plan gates for a list of owned cafes. When plan data is unavailable (SQL not
 * live yet) every gate is open and the server stays the source of truth.
 */
export function useOwnerPlanGates(cafes: Readonly<Ref<ShopRow[]>>) {
  const { ownerPlan, planCatalog, hasFeature, planFor } = useShopOwnership()

  const gated = computed(() => Boolean(ownerPlan.value))
  const nearPct = computed(() => planCatalog.value?.settings.nearPct)

  const idsWith = (feature: string) => computed(() => (
    gated.value ? cafes.value.filter((shop) => hasFeature(shop.id, feature)).map((shop) => shop.id) : null
  ))
  const tierFor = (feature: string) => computed(() => unlockingTier(feature, planCatalog.value?.tiers).label)

  const limitViews = (key: LimitKey) => computed(() => (
    gated.value ? cafeLimitViews(cafes.value, planFor, key, nearPct.value) : []
  ))

  const brandingIds = idsWith('card_branding')
  const shareableIds = idsWith('multi_branch_card')
  const brandingTier = tierFor('card_branding')
  const multiTier = tierFor('multi_branch_card')
  const cardViews = limitViews('stamp_cards')
  const seatViews = limitViews('cashier_seats')
  const canAddCard = computed(() => hasRoomSomewhere(cardViews.value))

  return {
    gated,
    brandingIds,
    shareableIds,
    brandingTier,
    multiTier,
    cardViews,
    seatViews,
    canAddCard,
    seatTier: computed(() => unlockingTierForLimit('cashier_seats', planCatalog.value?.tiers).label),
  }
}
