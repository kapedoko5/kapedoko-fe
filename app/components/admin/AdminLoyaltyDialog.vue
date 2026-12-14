<template>
  <dialog
    ref="dialogEl"
    class="loyalty-dialog"
    :aria-labelledby="titleId"
    :aria-describedby="message ? messageId : undefined"
    @close="onNativeClose"
    @cancel.prevent="onCancel"
    @click="onBackdrop"
  >
    <form class="loyalty-dialog__sheet" novalidate @submit.prevent="emit('confirm')">
      <h2 :id="titleId" class="loyalty-dialog__title">{{ title }}</h2>
      <p v-if="message" :id="messageId" class="loyalty-dialog__message">{{ message }}</p>
      <div class="loyalty-dialog__body">
        <slot />
      </div>
      <p v-if="error" class="loyalty-dialog__error" role="alert">{{ error }}</p>
      <div class="loyalty-dialog__actions">
        <button type="button" class="admin-btn admin-btn--ghost" :disabled="busy" @click="onCancel">Cancel</button>
        <button
          type="submit"
          class="admin-btn"
          :class="{ 'admin-btn--danger': variant === 'destructive' }"
          :disabled="busy"
          :aria-busy="busy || undefined"
        >
          <AdminBusyLabel :busy="busy">{{ busy ? busyLabel : confirmLabel }}</AdminBusyLabel>
        </button>
      </div>
    </form>
  </dialog>
</template>

<script lang="ts" setup>
import AdminBusyLabel from '~/components/admin/AdminBusyLabel.vue'

/**
 * Small native modal for admin stamp-card actions that need more than the
 * shared confirm's one text prompt (adjust stamps, mark a voucher redeemed).
 * `showModal()` gives focus trapping and Escape; focus returns to the opener.
 */
const props = withDefaults(defineProps<{
  open: boolean
  title: string
  message?: string
  confirmLabel?: string
  busyLabel?: string
  busy?: boolean
  error?: string
  variant?: 'default' | 'destructive'
}>(), {
  message: '',
  confirmLabel: 'Save',
  busyLabel: 'Saving…',
  busy: false,
  error: '',
  variant: 'default',
})

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const uid = useId()
const titleId = `${uid}-title`
const messageId = `${uid}-message`
const dialogEl = ref<HTMLDialogElement | null>(null)
let opener: HTMLElement | null = null

const onCancel = () => {
  if (props.busy) return
  emit('cancel')
}

const onBackdrop = (event: MouseEvent) => {
  if (event.target === dialogEl.value) onCancel()
}

const onNativeClose = () => {
  if (props.open) emit('cancel')
}

watch(() => props.open, async (open) => {
  if (!import.meta.client) return
  if (open) {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    if (!dialogEl.value?.open) dialogEl.value?.showModal()
    const first = dialogEl.value?.querySelector<HTMLElement>('input, select, textarea')
    first?.focus()
  } else {
    if (dialogEl.value?.open) dialogEl.value.close()
    opener?.focus()
    opener = null
  }
}, { immediate: true })
</script>

<style scoped>
.loyalty-dialog {
  width: min(440px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  background: #faf8f5;
  color: var(--kd-ink);
}

.loyalty-dialog::backdrop {
  /* ::backdrop does not inherit custom properties everywhere. */
  background: rgb(28 25 23 / 0.48);
}

.loyalty-dialog__sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
}

.loyalty-dialog__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.25;
}

.loyalty-dialog__message {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 78%, #faf8f5);
  font-size: 0.875rem;
  line-height: 1.4;
}

.loyalty-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.loyalty-dialog__body :deep(label) {
  display: grid;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
}

.loyalty-dialog__body :deep(input),
.loyalty-dialog__body :deep(select),
.loyalty-dialog__body :deep(textarea) {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #fff;
  color: var(--kd-ink);
  font: inherit;
  font-size: 1rem;
}

.loyalty-dialog__body :deep(textarea) {
  resize: vertical;
}

.loyalty-dialog__body :deep(input:focus-visible),
.loyalty-dialog__body :deep(select:focus-visible),
.loyalty-dialog__body :deep(textarea:focus-visible) {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.loyalty-dialog__body :deep(.loyalty-dialog__meta) {
  margin: 0;
  color: color-mix(in srgb, var(--kd-ink) 72%, #faf8f5);
  font-size: 0.75rem;
  font-weight: 400;
}

.loyalty-dialog__error {
  margin: 0;
  color: var(--kd-destructive);
  font-size: 13px;
  font-weight: 700;
}

.loyalty-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
}
</style>
