<template>
  <IonPage>
    <OwnerShell
      title="Desk"
      lede="Cafes you manage, what is live, and what still waits on admin."
      :status="pageStatus"
      :error="error"
      :claim-count="waitingClaims.length"
    >
      <div class="owner-desk">
        <OwnerClaimsRail
          :claims="waitingClaims"
          :unmarked-ids="unmarkedWaiting.map((claim) => claim.id)"
          :shop-name="shopNameForClaim"
        />

        <DowngradeBanner v-if="ownedShops.length" />

        <OwnerPlanCard v-if="ownedShops.length" />

        <!-- [cafe-counter] Phase 4: scan stamp cards and vouchers at the counter. -->
        <NuxtLink v-if="ownedShops.length" class="owner-desk__counter" to="/app/counter">
          <span class="owner-desk__counter-copy">
            <strong>Cafe counter</strong>
            <span>Scan customers’ stamp cards and redeem rewards.</span>
          </span>
          <span class="owner-desk__counter-go" aria-hidden="true">Open</span>
        </NuxtLink>
        <!-- [/cafe-counter] -->

        <section class="owner-desk__shelf" aria-labelledby="owner-shelf-title">
          <h2 id="owner-shelf-title">Cafes you manage</h2>
          <p v-if="ownedShops.length === 0" class="owner-empty">
            {{ ownerDeskCafesEmptyCopy(waitingClaims.length) }}
          </p>
          <div v-else class="owner-desk__labels">
            <OwnerCafeLabel
              v-for="(shop, index) in ownedShops"
              :key="shop.id"
              :shop="shop"
              :index="index"
              :active="liftedId === shop.id"
              :dim="Boolean(liftedId) && liftedId !== shop.id"
              @mouseenter="liftedId = shop.id"
              @mouseleave="liftedId = null"
              @focusin="liftedId = shop.id"
              @focusout="liftedId = null"
            />
          </div>
        </section>
      </div>
    </OwnerShell>
  </IonPage>
</template>

<script lang="ts" setup>
import OwnerCafeLabel from '~/components/owner-portal/OwnerCafeLabel.vue'
import OwnerClaimsRail from '~/components/owner-portal/OwnerClaimsRail.vue'
import OwnerShell from '~/components/owner-portal/OwnerShell.vue'
import DowngradeBanner from '~/components/plan/DowngradeBanner.vue'
import OwnerPlanCard from '~/components/plan/OwnerPlanCard.vue'
import { ownerDeskCafesEmptyCopy } from '~/utils/owner-portal'

definePageMeta({
  middleware: ['owner'],
})

const desk = useOwnerPortal()
const {
  ownedShops,
  waitingClaims,
  unmarkedWaiting,
  status,
  error,
  shopNameForClaim,
  loadDesk,
} = desk

const liftedId = ref<string | null>(null)
const pageStatus = computed(() => {
  if (desk.access.value === 'forbidden') return 'forbidden' as const
  return status.value
})

onMounted(() => {
  void loadDesk()
})
</script>

<style scoped>
.owner-desk {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.owner-desk__shelf h2 {
  margin: 0 0 12px;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

/* [cafe-counter] */
.owner-desk__counter {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 12px 16px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  text-decoration: none;
}

.owner-desk__counter:hover,
.owner-desk__counter:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 18%, transparent);
}

.owner-desk__counter:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.owner-desk__counter-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  font-size: 0.7875rem;
  line-height: 1.3;
}

.owner-desk__counter-copy strong {
  font-size: 0.95rem;
}

.owner-desk__counter-go {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 16px;
  background: var(--kd-accent);
  color: var(--kd-ink);
  font-size: 0.85rem;
  font-weight: 700;
}
/* [/cafe-counter] */

.owner-desk__labels {
  display: grid;
  gap: 12px;
}
</style>
