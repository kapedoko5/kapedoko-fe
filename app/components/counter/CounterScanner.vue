<template>
  <section class="counter-scan" :class="{ 'is-live': showVideo }" aria-label="QR scanner">
    <div class="counter-scan__stage">
      <video
        ref="videoEl"
        class="counter-scan__video"
        :class="{ 'is-hidden': !showVideo }"
        muted
        playsinline
        autoplay
        aria-hidden="true"
      />

      <div v-if="showVideo" class="counter-scan__frame" aria-hidden="true">
        <span class="counter-scan__corner counter-scan__corner--tl" />
        <span class="counter-scan__corner counter-scan__corner--tr" />
        <span class="counter-scan__corner counter-scan__corner--bl" />
        <span class="counter-scan__corner counter-scan__corner--br" />
      </div>

      <div v-if="!showVideo" class="counter-scan__panel">
        <template v-if="problem">
          <span class="counter-scan__mark counter-scan__mark--alert" aria-hidden="true">
            <CameraOff :size="22" :stroke-width="2.25" />
          </span>
          <p class="counter-scan__title" role="alert">{{ problemCopy.title }}</p>
          <p class="counter-scan__copy">{{ problemCopy.body }}</p>
          <div class="counter-scan__actions">
            <button
              v-if="problem === 'denied' && isNative"
              type="button"
              class="kd-counter-btn kd-counter-btn--outline"
              @click="scanner.openSettings()"
            >
              <Settings :size="16" :stroke-width="2.25" aria-hidden="true" />
              Open Settings
            </button>
            <button
              v-if="problem !== 'insecure' && problem !== 'unsupported' && problem !== 'no-camera'"
              type="button"
              class="kd-counter-btn kd-counter-btn--outline"
              :disabled="disabled"
              @click="begin"
            >
              <RefreshCw :size="16" :stroke-width="2.25" aria-hidden="true" />
              Try again
            </button>
          </div>
        </template>

        <template v-else-if="status === 'starting'">
          <span class="counter-scan__mark" aria-hidden="true">
            <LoaderCircle class="kd-counter-spin" :size="22" :stroke-width="2.25" />
          </span>
          <p class="counter-scan__title" role="status">Starting the camera…</p>
          <p class="counter-scan__copy">If your phone asks, allow the camera.</p>
        </template>

        <template v-else>
          <span class="counter-scan__mark" aria-hidden="true">
            <ScanQrCode :size="22" :stroke-width="2.25" />
          </span>
          <p class="counter-scan__title">Scan the customer’s QR</p>
          <p class="counter-scan__copy">
            Their stamp card or reward voucher, from the Stamp cards wallet in their app.
          </p>
          <button
            type="button"
            class="kd-counter-btn kd-counter-btn--primary counter-scan__start"
            :disabled="disabled"
            @click="begin"
          >
            <Camera :size="18" :stroke-width="2.25" aria-hidden="true" />
            {{ isNative ? 'Scan QR' : 'Turn on camera' }}
          </button>
        </template>
      </div>

      <p v-if="showVideo" class="counter-scan__hint" role="status">
        Point at the QR on the customer’s phone
      </p>
    </div>

    <div class="counter-scan__footer">
      <button
        type="button"
        class="kd-counter-btn kd-counter-btn--quiet kd-counter-btn--wide counter-scan__type"
        :disabled="disabled"
        @click="emit('type-code')"
      >
        <Keyboard :size="18" :stroke-width="2.25" aria-hidden="true" />
        Type code
      </button>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { Camera, CameraOff, Keyboard, LoaderCircle, RefreshCw, ScanQrCode, Settings } from 'lucide-vue-next'
import type { QrScannerProblem } from '~/utils/qr-scanner'
import { scannerProblemCopy } from '~/utils/qr-scanner'

/**
 * Camera area for the counter. Web shows the live camera inline; native opens
 * ML Kit's full-screen scanner from the Scan button. `active=false` (a result
 * sheet or dialog is open) stops the camera; turning it back on restarts the
 * web camera if the cashier had it running.
 */
const props = withDefaults(defineProps<{
  active: boolean
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  detect: [value: string]
  'type-code': []
}>()

const scanner = useQrScanner()
const { status, mode } = scanner
const videoEl = ref<HTMLVideoElement | null>(null)
/** The cashier turned the web camera on at least once; resume it after each result. */
const wantsCamera = ref(false)

const isNative = computed(() => mode.value === 'native')
const showVideo = computed(() => !isNative.value && status.value === 'scanning')
const PROBLEMS: QrScannerProblem[] = ['denied', 'no-camera', 'busy', 'insecure', 'unsupported', 'error']
const problem = computed<QrScannerProblem | null>(() =>
  (PROBLEMS as string[]).includes(status.value) ? (status.value as QrScannerProblem) : null)
const problemCopy = computed(() => scannerProblemCopy(problem.value ?? 'error', isNative.value))

const handle = (value: string) => {
  emit('detect', value)
}

const startWebCamera = async () => {
  await nextTick()
  if (!videoEl.value) return
  wantsCamera.value = true
  await scanner.startWeb(videoEl.value, handle)
}

const begin = async () => {
  if (props.disabled) return
  if (isNative.value) {
    const value = await scanner.scanNative()
    if (value === 'fallback') {
      await startWebCamera()
      return
    }
    if (value) handle(value)
    return
  }
  await startWebCamera()
}

/** Resume without a tap when the browser already allows the camera. */
const cameraAlreadyAllowed = async (): Promise<boolean> => {
  try {
    const perm = await navigator.permissions?.query({ name: 'camera' as PermissionName })
    return perm?.state === 'granted'
  } catch {
    return false
  }
}

watch(() => props.active, async (active) => {
  if (!import.meta.client) return
  if (!active) {
    scanner.stop()
    return
  }
  if (isNative.value) return
  if (wantsCamera.value || await cameraAlreadyAllowed()) {
    if (props.active && status.value !== 'scanning') await startWebCamera()
  }
})

onMounted(async () => {
  if (!props.active || isNative.value) return
  if (await cameraAlreadyAllowed()) await startWebCamera()
})

defineExpose({ begin, stop: scanner.stop })
</script>

<style src="./counter.css"></style>

<style scoped>
.counter-scan {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.counter-scan__stage {
  position: relative;
  display: grid;
  flex: 1;
  place-items: center;
  min-height: min(62vh, 520px);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 34%, transparent);
  border-radius: 16px;
  background: #faf8f5;
}

.counter-scan.is-live .counter-scan__stage {
  border-color: var(--kd-ink);
  background: var(--kd-ink);
}

.counter-scan__video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Kept in the DOM (not display:none) so iOS keeps decoding frames while starting. */
.counter-scan__video.is-hidden {
  opacity: 0;
  pointer-events: none;
}

.counter-scan__frame {
  position: relative;
  width: min(68vw, 280px);
  aspect-ratio: 1;
}

.counter-scan__corner {
  position: absolute;
  width: 36px;
  height: 36px;
  border: 0 solid var(--kd-accent);
}

.counter-scan__corner--tl { top: 0; left: 0; border-top-width: 4px; border-left-width: 4px; border-top-left-radius: 16px; }
.counter-scan__corner--tr { top: 0; right: 0; border-top-width: 4px; border-right-width: 4px; border-top-right-radius: 16px; }
.counter-scan__corner--bl { bottom: 0; left: 0; border-bottom-width: 4px; border-left-width: 4px; border-bottom-left-radius: 16px; }
.counter-scan__corner--br { bottom: 0; right: 0; border-bottom-width: 4px; border-right-width: 4px; border-bottom-right-radius: 16px; }

.counter-scan__hint {
  position: absolute;
  bottom: 16px;
  left: 50%;
  margin: 0;
  padding: 8px 12px;
  border-radius: 16px;
  background: var(--kd-ink);
  color: #faf8f5;
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  transform: translateX(-50%);
}

.counter-scan__panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: 34ch;
  padding: 24px 20px;
  text-align: center;
}

.counter-scan__mark {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: 4px;
  border: 1px solid color-mix(in srgb, var(--kd-ink) 22%, transparent);
  border-radius: 16px;
  color: var(--kd-ink);
}

.counter-scan__mark--alert {
  border-color: var(--kd-destructive);
  color: var(--kd-destructive);
}

.counter-scan__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 700;
  line-height: 1.2;
}

.counter-scan__copy {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.counter-scan__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 8px;
}

.counter-scan__start {
  min-height: 52px;
  margin-top: 12px;
  padding: 0 24px;
}

.counter-scan__type {
  min-height: 52px;
}
</style>
