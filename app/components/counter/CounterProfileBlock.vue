<template>
  <section v-if="shops.length" class="counter-block" aria-labelledby="counter-block-title">
    <div class="counter-block__heading">
      <h2 id="counter-block-title">Cafe counter</h2>
      <span class="counter-block__stamp" aria-hidden="true">{{ stampLabel }}</span>
    </div>
    <p class="counter-block__lede">{{ lede }}</p>
    <NuxtLink class="counter-block__link" to="/app/counter">
      <ScanQrCode :size="16" :stroke-width="2.25" aria-hidden="true" />
      Open the counter
    </NuxtLink>
  </section>
</template>

<script lang="ts" setup>
import { ScanQrCode } from 'lucide-vue-next'
import { authUserId } from '~/utils/auth'

/**
 * Profile entry to /app/counter. Renders nothing unless the signed-in person
 * can work at least one cafe counter (owner or invited staff), so it is safe
 * to drop into Profile unconditionally.
 */
const user = useSupabaseUser()
const { shops, loadShops } = useCounter()

const stampLabel = computed(() => (shops.value.length === 1 ? '1 cafe' : `${shops.value.length} cafes`))
const lede = computed(() => {
  const first = shops.value[0]
  if (shops.value.length === 1 && first) return `Scan customers’ stamp cards and rewards at ${first.shop_name}.`
  return 'Scan customers’ stamp cards and rewards at the cafes you work.'
})

const refresh = async () => {
  if (!user.value) {
    shops.value = []
    return
  }
  try {
    await loadShops()
  } catch {
    /* Profile stays quiet; the counter page shows errors. */
  }
}

watch(() => authUserId(user.value), () => {
  void refresh()
})

onMounted(() => {
  void refresh()
})
</script>

<style scoped>
/* Mirrors .profile__block in app/pages/app/profile.vue. */
.counter-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-top: 8px;
  padding-top: 32px;
  border-top: 1px solid color-mix(in srgb, var(--kd-ink) 18%, transparent);
}

.counter-block__heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  width: 100%;
}

.counter-block__heading h2 {
  margin: 0;
  color: var(--kd-ink);
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
}

.counter-block__stamp {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #faf8f5;
  color: var(--kd-ink);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.counter-block__lede {
  max-width: 42ch;
  margin: 6px 0 0;
  color: var(--kd-ink);
  font-size: 0.7875rem;
  line-height: 1.4;
}

.counter-block__link {
  display: flex;
  align-self: stretch;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  margin-top: 14px;
  padding: 0 16px;
  border: 1px solid var(--kd-primary);
  border-radius: 16px;
  background: transparent;
  color: var(--kd-primary);
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  -webkit-tap-highlight-color: transparent;
}

.counter-block__link:hover,
.counter-block__link:active {
  box-shadow: inset 0 3px 0 color-mix(in srgb, var(--kd-ink) 22%, transparent);
}

.counter-block__link:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 3px;
}
</style>
