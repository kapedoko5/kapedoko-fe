<template>
  <section v-if="items.length" class="owner-downgrade-banner" aria-labelledby="owner-downgrade-banner-title">
    <div class="owner-downgrade-banner__head">
      <TriangleAlert :size="18" :stroke-width="2.25" aria-hidden="true" />
      <h2 id="owner-downgrade-banner-title">
        {{ anyGrace ? 'Choose the stamp cards to keep' : 'Some stamp cards are paused' }}
      </h2>
    </div>
    <ul class="owner-downgrade-banner__cafes">
      <li v-for="item in items" :key="item.cafe.shopId" class="owner-downgrade-banner__cafe">
        <p v-if="items.length > 1" class="owner-downgrade-banner__name">{{ item.cafe.name }}</p>
        <p class="owner-downgrade-banner__text">{{ item.text }}</p>
        <p v-if="item.when" class="owner-downgrade-banner__when">{{ item.when }}</p>
      </li>
    </ul>
    <NuxtLink
      class="owner-btn owner-downgrade-banner__cta"
      :to="OWNER_PLAN_CARDS_PATH"
      @click="goPicker"
    >
      {{ cta }}
    </NuxtLink>
  </section>
</template>

<script lang="ts" setup>
import { TriangleAlert } from 'lucide-vue-next'
import { settleOwnerIonPages } from '~/utils/owner-nav'
import {
  downgradeBannerCafes,
  downgradeBannerCta,
  downgradeBannerText,
  graceEndText,
  OWNER_PLAN_CARDS_PATH,
} from '~/utils/plan-downgrade'

const { downgrade, downgradeStatus, loadDowngrade } = useDowngradeStatus()

const items = computed(() => {
  const now = new Date()
  return downgradeBannerCafes(downgrade.value, now).map((cafe) => ({
    cafe,
    text: downgradeBannerText(cafe, now),
    when: cafe.inGrace ? graceEndText(cafe, now) : null,
  }))
})
const anyGrace = computed(() => items.value.some((item) => item.cafe.inGrace))
const cta = computed(() => (items.value[0] ? downgradeBannerCta(items.value[0].cafe) : 'Choose cards'))

const goPicker = (event: MouseEvent) => {
  if (event.defaultPrevented) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  void navigateTo(OWNER_PLAN_CARDS_PATH).then(() => {
    if (import.meta.client) requestAnimationFrame(settleOwnerIonPages)
  })
}

onMounted(() => {
  void loadDowngrade({ quiet: downgradeStatus.value === 'ready' })
})
</script>

<style scoped>
.owner-downgrade-banner {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 20px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 60%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--kd-accent) 14%, #faf8f5);
  color: var(--kd-ink);
}

.owner-downgrade-banner p,
.owner-downgrade-banner h2 {
  margin: 0;
}

.owner-downgrade-banner__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.owner-downgrade-banner__head svg {
  flex: 0 0 auto;
}

.owner-downgrade-banner__head h2 {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.owner-downgrade-banner__cafes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.owner-downgrade-banner__name {
  font-size: 0.85rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.owner-downgrade-banner__text {
  font-size: 0.7875rem;
  line-height: 1.35;
}

.owner-downgrade-banner__when {
  font-size: 0.7875rem;
  font-weight: 700;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.owner-downgrade-banner__cta {
  align-self: flex-start;
}
</style>
