<template>
  <section class="counter-pick" :aria-labelledby="headingId">
    <h2 :id="headingId" class="counter-pick__title" tabindex="-1">Which cafe is this counter?</h2>
    <p class="counter-pick__lede">Stamps and rewards are recorded for the cafe you pick. We’ll remember it on this device.</p>
    <ul class="counter-pick__list">
      <li v-for="shop in shops" :key="shop.shop_id">
        <button
          type="button"
          class="counter-pick__cafe"
          :aria-pressed="shop.shop_id === selectedId"
          @click="emit('pick', shop.shop_id)"
        >
          <span class="counter-pick__logo" aria-hidden="true">
            <img v-if="logoFor(shop)" :src="logoFor(shop)!" alt="" width="40" height="40" decoding="async" />
            <span v-else>{{ initial(shop.shop_name) }}</span>
          </span>
          <span class="counter-pick__copy">
            <span class="counter-pick__name">{{ shop.shop_name }}</span>
            <span class="counter-pick__role">{{ counterRoleLabel(shop.role) }}</span>
          </span>
          <Check v-if="shop.shop_id === selectedId" class="counter-pick__check" :size="20" :stroke-width="2.5" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </section>
</template>

<script lang="ts" setup>
import { Check } from 'lucide-vue-next'
import type { CounterShop } from '~/types/loyalty'
import { counterRoleLabel } from '~/utils/counter'
import { shopLogoUrl } from '~/utils/shop-mapper'

defineProps<{
  shops: CounterShop[]
  selectedId: string | null
}>()

const emit = defineEmits<{ pick: [shopId: string] }>()

const headingId = `kd-counter-pick-${useId()}`
const config = useRuntimeConfig()
const publicBase = String(config.public.r2PublicBaseUrl || '')

const logoFor = (shop: CounterShop): string | null =>
  shop.logo_object_key ? shopLogoUrl({ logo_object_key: shop.logo_object_key, cover_photo_url: null }, publicBase) : null

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '·'
</script>

<style scoped>
.counter-pick {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
}

.counter-pick__title {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.counter-pick__title:focus {
  outline: none;
}

.counter-pick__lede {
  margin: 0 0 8px;
  max-width: 42ch;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.counter-pick__list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.counter-pick__cafe {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.counter-pick__cafe[aria-pressed='true'] {
  border-color: var(--kd-primary);
  box-shadow: inset 0 0 0 1px var(--kd-primary);
}

.counter-pick__cafe:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 18%, transparent);
}

.counter-pick__cafe:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.counter-pick__logo {
  display: grid;
  flex: 0 0 40px;
  place-items: center;
  width: 40px;
  height: 40px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #f2f2f2;
  font-size: 1rem;
  font-weight: 700;
}

.counter-pick__logo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.counter-pick__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.counter-pick__name {
  overflow: hidden;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.counter-pick__role {
  font-size: 0.75rem;
}

.counter-pick__check {
  flex: 0 0 auto;
  color: var(--kd-primary);
}
</style>
