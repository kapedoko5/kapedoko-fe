<template>
  <figure class="kd-loyalty-qr" :style="{ '--kd-loyalty-qr-size': `${size}px` }">
    <svg
      v-if="path"
      class="kd-loyalty-qr__code"
      :viewBox="`0 0 ${viewSize} ${viewSize}`"
      :width="size"
      :height="size"
      role="img"
      :aria-label="label"
      shape-rendering="crispEdges"
    >
      <rect :width="viewSize" :height="viewSize" fill="#ffffff" />
      <path :d="path" fill="#1c1917" />
    </svg>
    <div
      v-else
      class="kd-loyalty-qr__code kd-loyalty-qr__placeholder"
      role="img"
      :aria-label="failed ? `QR code could not be drawn. ${codeSentence}` : `Drawing QR code. ${codeSentence}`"
    >
      <span aria-hidden="true">{{ failed ? 'Use the code below' : '' }}</span>
    </div>
    <figcaption v-if="shortCode" class="kd-loyalty-qr__code-text">
      <span class="kd-loyalty-qr__code-label">Code</span>
      <strong>{{ spacedCode }}</strong>
    </figcaption>
  </figure>
</template>

<script lang="ts" setup>
import { displayShortCode } from '~/utils/loyalty-qr'
import { qrPathFromMatrix, qrViewSize } from '~/utils/loyalty-qr-svg'

/**
 * QR code drawn client-side as inline SVG (the `qrcode` package builds the matrix).
 * Dark ink on white with a 4-module quiet zone, so it scans at any card color.
 * The short code sits under it for typing when the camera fails.
 */
const props = withDefaults(defineProps<{
  value: string
  shortCode?: string | null
  /** What the code is, e.g. "Stamp card QR" or "Voucher QR". */
  kind?: string
  size?: number
}>(), {
  shortCode: null,
  kind: 'QR code',
  size: 168,
})

const path = ref('')
const viewSize = ref(0)
const failed = ref(false)

const spacedCode = computed(() => (props.shortCode ? displayShortCode(props.shortCode) : ''))
const codeSentence = computed(() => (props.shortCode ? `Short code ${spacedCode.value}.` : ''))
const label = computed(() => `${props.kind}. ${codeSentence.value}`.trim())

let qrLib: typeof import('qrcode') | null = null

const draw = async () => {
  if (!import.meta.client) return
  const value = props.value
  if (!value) {
    path.value = ''
    return
  }
  try {
    qrLib ??= await import('qrcode')
    const create = qrLib.create ?? (qrLib as unknown as { default: typeof import('qrcode') }).default.create
    const qr = create(value, { errorCorrectionLevel: 'M' })
    if (value !== props.value) return
    viewSize.value = qrViewSize(qr.modules.size)
    path.value = qrPathFromMatrix({ size: qr.modules.size, data: qr.modules.data })
    failed.value = false
  } catch {
    path.value = ''
    failed.value = true
  }
}

onMounted(() => {
  void draw()
})
watch(() => props.value, () => {
  void draw()
})
</script>

<style scoped>
.kd-loyalty-qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: 0;
}

.kd-loyalty-qr__code {
  display: block;
  box-sizing: border-box;
  width: var(--kd-loyalty-qr-size);
  max-width: 100%;
  height: auto;
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 8px;
  background: #ffffff;
}

.kd-loyalty-qr__placeholder {
  display: grid;
  place-items: center;
  padding: 12px;
  color: var(--kd-ink);
  font-size: 0.75rem;
  text-align: center;
  background:
    repeating-linear-gradient(45deg, transparent 0 6px, color-mix(in srgb, var(--kd-ink) 6%, transparent) 6px 7px),
    #ffffff;
}

.kd-loyalty-qr__code-text {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--kd-ink);
  font-family: 'Kumbh Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.kd-loyalty-qr__code-label {
  font-size: 0.6875rem;
  font-weight: 700;
}

.kd-loyalty-qr__code-text strong {
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
  user-select: all;
}
</style>
