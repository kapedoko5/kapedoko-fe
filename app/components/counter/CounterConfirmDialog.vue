<template>
  <Teleport to="body">
    <div v-if="open" class="counter-confirm__scrim" @click="onScrim">
      <div
        ref="dialogEl"
        class="counter-confirm"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="message || delta ? messageId : undefined"
        :aria-busy="busy ? 'true' : undefined"
        @click.stop
        @keydown="onKeydown"
      >
        <h2 :id="titleId" class="counter-confirm__title">{{ title }}</h2>
        <div :id="messageId" class="counter-confirm__body">
          <p v-if="delta" class="counter-confirm__delta">
            <span class="kd-counter-sr">Stamps go from </span>{{ delta }}
          </p>
          <p v-if="message" class="counter-confirm__message">{{ message }}</p>
        </div>
        <p v-if="error" class="kd-counter-error" role="alert">{{ error }}</p>
        <div class="counter-confirm__actions">
          <button
            ref="cancelEl"
            type="button"
            class="kd-counter-btn kd-counter-btn--quiet"
            :disabled="busy"
            @click="emit('cancel')"
          >
            Cancel
          </button>
          <button
            ref="confirmEl"
            type="button"
            class="kd-counter-btn kd-counter-btn--primary"
            :disabled="busy"
            :aria-busy="busy || undefined"
            @click="emit('confirm')"
          >
            <LoaderCircle v-if="busy" class="kd-counter-spin" :size="16" :stroke-width="2.5" aria-hidden="true" />
            {{ busy ? busyLabel : (error ? retryLabel : confirmLabel) }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script lang="ts" setup>
import { LoaderCircle } from 'lucide-vue-next'

const props = withDefaults(defineProps<{
  open: boolean
  title: string
  /** Big "4 → 6" line. */
  delta?: string
  message?: string
  confirmLabel?: string
  retryLabel?: string
  busyLabel?: string
  busy?: boolean
  error?: string
}>(), {
  delta: '',
  message: '',
  confirmLabel: 'Confirm',
  retryLabel: 'Try again',
  busyLabel: 'Working…',
  busy: false,
  error: '',
})

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const dialogEl = ref<HTMLElement | null>(null)
const cancelEl = ref<HTMLButtonElement | null>(null)
const confirmEl = ref<HTMLButtonElement | null>(null)
const uid = useId()
const titleId = `kd-counter-confirm-title-${uid}`
const messageId = `kd-counter-confirm-msg-${uid}`
let returnFocus: HTMLElement | null = null

const onScrim = () => {
  if (!props.busy) emit('cancel')
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    if (props.busy) return
    event.preventDefault()
    emit('cancel')
    return
  }
  if (event.key !== 'Tab') return
  const nodes = [cancelEl.value, confirmEl.value].filter((el): el is HTMLButtonElement => Boolean(el && !el.disabled))
  if (nodes.length < 2) {
    event.preventDefault()
    return
  }
  const [first, last] = [nodes[0]!, nodes[nodes.length - 1]!]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(() => props.open, async (open) => {
  if (!import.meta.client) return
  if (open) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    // Cancel first: a stray tap on the counter should never add stamps.
    cancelEl.value?.focus()
    return
  }
  const target = returnFocus
  returnFocus = null
  if (target && document.contains(target)) target.focus({ preventScroll: true })
}, { immediate: true })
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-confirm__scrim {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: end center;
  padding: 16px;
  padding-bottom: max(16px, env(safe-area-inset-bottom));
  background: color-mix(in srgb, var(--kd-ink) 52%, transparent);
}

.counter-confirm {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, 100%);
  padding: 20px 16px 16px;
  border: 1px solid color-mix(in srgb, var(--kd-accent) 70%, #faf8f5);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.counter-confirm__title {
  margin: 0;
  font-size: 1.325rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.counter-confirm__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.counter-confirm__delta {
  margin: 0;
  font-size: 2rem;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.counter-confirm__message {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.counter-confirm__actions {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 8px;
  margin-top: 4px;
}

@media (min-width: 600px) {
  .counter-confirm__scrim {
    place-items: center;
  }
}
</style>
