<template>
  <Teleport to="body">
    <Transition name="counter-sheet">
      <div v-if="open" class="counter-sheet__scrim" @click="onScrim">
        <div
          ref="panelEl"
          class="counter-sheet"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="labelId"
          :aria-busy="busy ? 'true' : undefined"
          tabindex="-1"
          @click.stop
          @keydown="onKeydown"
        >
          <button
            type="button"
            class="counter-sheet__close"
            :aria-label="closeLabel"
            :disabled="busy"
            @click="emit('close')"
          >
            <X :size="20" :stroke-width="2.25" aria-hidden="true" />
          </button>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script lang="ts" setup>
import { X } from 'lucide-vue-next'

/**
 * Bottom sheet for counter results. Moves focus to the element marked
 * [data-autofocus] (usually the result heading) on open and whenever
 * `focusKey` changes, traps Tab, closes on Escape, and gives focus back to
 * whatever opened it.
 */
const props = withDefaults(defineProps<{
  open: boolean
  labelledby: string
  busy?: boolean
  closeLabel?: string
  /** Change to move focus again (e.g. result → success). */
  focusKey?: string | number
}>(), {
  busy: false,
  closeLabel: 'Close and scan again',
  focusKey: 0,
})

const emit = defineEmits<{ close: [] }>()

const panelEl = ref<HTMLElement | null>(null)
/** Follows the visible result's heading so the dialog name matches what is on screen. */
const labelId = ref(props.labelledby)
let returnFocus: HTMLElement | null = null

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusables = (): HTMLElement[] =>
  panelEl.value ? Array.from(panelEl.value.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null) : []

const focusStart = async () => {
  await nextTick()
  const panel = panelEl.value
  if (!panel) return
  const heading = panel.querySelector<HTMLElement>('h2[id]')
  labelId.value = heading?.id || props.labelledby
  const target = panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel
  target.focus({ preventScroll: true })
}

const onScrim = () => {
  if (!props.busy) emit('close')
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    if (props.busy) return
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab') return
  const nodes = focusables()
  if (!nodes.length) return
  const first = nodes[0]!
  const last = nodes[nodes.length - 1]!
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === panelEl.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(() => props.open, (open) => {
  if (!import.meta.client) return
  if (open) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    void focusStart()
    return
  }
  const target = returnFocus
  returnFocus = null
  if (target && document.contains(target)) target.focus({ preventScroll: true })
}, { immediate: true })

watch(() => props.focusKey, () => {
  if (props.open) void focusStart()
})
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-sheet__scrim {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: color-mix(in srgb, var(--kd-ink) 46%, transparent);
  caret-color: var(--kd-primary);
}

.counter-sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(100%, var(--kd-readable-max, 36rem));
  max-height: min(92dvh, 100%);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 22px 20px max(20px, calc(env(safe-area-inset-bottom) + 16px));
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-bottom: 0;
  border-radius: 16px 16px 0 0;
  background: #faf8f5;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.counter-sheet:focus {
  outline: none;
}

.counter-sheet__close {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--kd-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.counter-sheet__close:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: -2px;
}

.counter-sheet__close:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

@media (min-width: 600px) {
  .counter-sheet__scrim {
    align-items: center;
    padding: 24px;
  }

  .counter-sheet {
    border-bottom: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
    border-radius: 16px;
    padding-bottom: 20px;
  }
}

.counter-sheet-enter-active,
.counter-sheet-leave-active {
  transition: opacity 220ms ease;
}

.counter-sheet-enter-active .counter-sheet,
.counter-sheet-leave-active .counter-sheet {
  transition: transform 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

.counter-sheet-enter-from,
.counter-sheet-leave-to {
  opacity: 0;
}

.counter-sheet-enter-from .counter-sheet,
.counter-sheet-leave-to .counter-sheet {
  transform: translateY(24px);
}

@media (prefers-reduced-motion: reduce) {
  .counter-sheet-enter-active .counter-sheet,
  .counter-sheet-leave-active .counter-sheet {
    transition: none;
  }

  .counter-sheet-enter-from .counter-sheet,
  .counter-sheet-leave-to .counter-sheet {
    transform: none;
  }
}
</style>
