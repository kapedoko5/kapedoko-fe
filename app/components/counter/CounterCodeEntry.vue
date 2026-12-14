<template>
  <form class="counter-code" novalidate @submit.prevent="submit">
    <p class="kd-counter-kicker">
      <Keyboard :size="14" :stroke-width="2.25" aria-hidden="true" />
      Type code
    </p>
    <h2 :id="headingId" class="kd-counter-title">Type the code</h2>
    <p class="kd-counter-copy">
      It’s under the QR on the customer’s card or reward, like KD-7Q4M 2XHB.
    </p>
    <label class="counter-code__field" :for="inputId">
      <span class="kd-counter-sr">Card or reward code</span>
      <input
        :id="inputId"
        ref="inputEl"
        v-model="value"
        data-autofocus
        type="text"
        inputmode="text"
        autocomplete="off"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck="false"
        maxlength="200"
        placeholder="KD-7Q4M2XHB"
        :aria-invalid="problem ? 'true' : undefined"
        :aria-describedby="`${inputId}-hint`"
        :disabled="busy"
      />
    </label>
    <p :id="`${inputId}-hint`" class="counter-code__hint" :class="{ 'is-problem': problem }" aria-live="polite">
      {{ problem || liveHint || 'Letters and numbers only. Case and dashes don’t matter.' }}
    </p>
    <button
      type="submit"
      class="kd-counter-btn kd-counter-btn--primary kd-counter-btn--wide"
      :disabled="busy"
    >
      <LoaderCircle v-if="busy" class="kd-counter-spin" :size="16" :stroke-width="2.5" aria-hidden="true" />
      {{ busy ? 'Looking up…' : 'Look up code' }}
    </button>
  </form>
</template>

<script lang="ts" setup>
import { Keyboard, LoaderCircle } from 'lucide-vue-next'
import { classifyCounterPayload, counterPayloadProblem, typedCodeHint } from '~/utils/counter'

const props = withDefaults(defineProps<{
  headingId: string
  busy?: boolean
}>(), {
  busy: false,
})

const emit = defineEmits<{ submit: [payload: string] }>()

const inputId = `kd-counter-code-${useId()}`
const inputEl = ref<HTMLInputElement | null>(null)
const value = ref('')
const problem = ref('')

const liveHint = computed(() => {
  const trimmed = value.value.trim()
  // Pasted QR text is fine; only hint while it looks like a typed code.
  if (trimmed.includes(':')) return null
  return typedCodeHint(trimmed)
})

watch(value, () => {
  problem.value = ''
})

const submit = () => {
  if (props.busy) return
  const payload = classifyCounterPayload(value.value)
  if (payload.kind !== 'loyalty') {
    problem.value = (payload.kind === 'other' && !payload.isLink && typedCodeHint(value.value)) || counterPayloadProblem(payload) || ''
    inputEl.value?.focus()
    return
  }
  emit('submit', payload.payload)
}
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-code {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.kd-counter-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.counter-code__field input {
  width: 100%;
  min-height: 52px;
  padding: 0 4px;
  border: 0;
  border-bottom: 2px solid var(--kd-ink);
  border-radius: 0;
  background: transparent;
  color: var(--kd-ink);
  font-family: inherit;
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  caret-color: var(--kd-primary);
}

.counter-code__field input::placeholder {
  color: color-mix(in srgb, var(--kd-ink) 40%, transparent);
  font-weight: 400;
}

.counter-code__field input:focus {
  outline: none;
  border-bottom-color: var(--kd-primary);
}

.counter-code__field input:focus-visible {
  outline: 2px solid var(--kd-primary);
  outline-offset: 2px;
}

.counter-code__field input[aria-invalid='true'] {
  border-bottom-color: var(--kd-destructive);
}

.counter-code__hint {
  margin: -4px 0 0;
  min-height: 1.4em;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.counter-code__hint.is-problem {
  color: var(--kd-destructive);
  font-weight: 700;
}
</style>
