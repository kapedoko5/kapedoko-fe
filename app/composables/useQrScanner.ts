import { Capacitor } from '@capacitor/core'
import type { QrScannerStatus } from '~/utils/qr-scanner'
import {
  classifyCameraError,
  isNativeScanCancel,
  isRepeatScan,
  isScannerPluginMissing,
  scanFrameSize,
  scannerPreflight,
} from '~/utils/qr-scanner'

/**
 * QR scanning for the cafe counter.
 *
 * Native shells use @capacitor-mlkit/barcode-scanning's full-screen scanner
 * (`scanNative`). Web uses getUserMedia on a <video> the caller owns, then the
 * browser's BarcodeDetector when it reads QR, else jsQR on canvas frames
 * (`startWeb`). When the native plugin is missing from the build (iOS uses
 * SPM, which ML Kit does not support), native falls back to the web path,
 * which WKWebView supports on iOS 14.3+.
 *
 * Permission UX follows useDeviceLocation: check, ask once, then report a
 * plain status the page turns into copy. The camera always stops on unmount
 * and when the page is hidden.
 */

type Detector = (source: HTMLVideoElement) => Promise<string | null>

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>
}

type BarcodeDetectorCtor = {
  new (options?: { formats?: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

const FRAME_INTERVAL_MS = 120

export function useQrScanner() {
  const status = ref<QrScannerStatus>('idle')
  /** 'native' until the plugin proves missing; 'web' in browsers. */
  const mode = ref<'native' | 'web'>(import.meta.client && Capacitor.isNativePlatform() ? 'native' : 'web')
  const engine = ref<'mlkit' | 'barcode-detector' | 'jsqr' | null>(null)

  let stream: MediaStream | null = null
  let video: HTMLVideoElement | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let canvas: HTMLCanvasElement | null = null
  let detectFrame: Detector | null = null
  let onDetect: ((value: string) => void) | null = null
  let lastScan: { value: string; at: number } | null = null
  let runId = 0
  let nativeOpen = false

  const stopTracks = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
      stream = null
    }
    if (video) {
      try {
        video.pause()
      } catch {
        /* already gone */
      }
      video.srcObject = null
    }
  }

  /** Stops the camera and any pending frame. Safe to call repeatedly. */
  const stop = () => {
    runId += 1
    stopTracks()
    onDetect = null
    if (status.value === 'starting' || status.value === 'scanning') status.value = 'idle'
  }

  const buildDetector = async (): Promise<Detector> => {
    const Ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
    if (Ctor) {
      try {
        const formats = Ctor.getSupportedFormats ? await Ctor.getSupportedFormats() : ['qr_code']
        if (formats.includes('qr_code')) {
          const detector = new Ctor({ formats: ['qr_code'] })
          engine.value = 'barcode-detector'
          return async (source) => {
            const codes = await detector.detect(source)
            return codes.find((code) => code.rawValue)?.rawValue ?? null
          }
        }
      } catch {
        /* fall through to jsQR */
      }
    }

    const { default: jsQR } = await import('jsqr')
    engine.value = 'jsqr'
    canvas = canvas ?? document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas is not available')
    return async (source) => {
      const size = scanFrameSize(source.videoWidth, source.videoHeight)
      if (!size.width || !size.height || !canvas) return null
      if (canvas.width !== size.width) canvas.width = size.width
      if (canvas.height !== size.height) canvas.height = size.height
      ctx.drawImage(source, 0, 0, size.width, size.height)
      const image = ctx.getImageData(0, 0, size.width, size.height)
      const code = jsQR(image.data, size.width, size.height, { inversionAttempts: 'attemptBoth' })
      return code?.data || null
    }
  }

  const loop = (id: number) => {
    if (id !== runId || !video || !detectFrame) return
    timer = setTimeout(async () => {
      if (id !== runId || !video || !detectFrame) return
      let value: string | null = null
      if (video.readyState >= 2) {
        try {
          value = await detectFrame(video)
        } catch {
          value = null
        }
      }
      if (id !== runId) return
      const now = Date.now()
      if (value && !isRepeatScan(lastScan, value, now)) {
        lastScan = { value, at: now }
        const handler = onDetect
        // One code per start: stop the camera before handing the value over.
        stop()
        handler?.(value)
        return
      }
      loop(id)
    }, FRAME_INTERVAL_MS)
  }

  /** Starts the camera into `el` and calls `handler` once with the first QR read. */
  const startWeb = async (el: HTMLVideoElement, handler: (value: string) => void) => {
    stop()
    const id = runId
    video = el
    onDetect = handler
    mode.value = mode.value === 'native' ? 'web' : mode.value

    const problem = scannerPreflight({
      isSecureContext: Boolean(window.isSecureContext),
      hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
    })
    if (problem) {
      status.value = problem
      return
    }

    status.value = 'starting'
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })
      if (id !== runId) {
        for (const track of media.getTracks()) track.stop()
        return
      }
      stream = media
      el.muted = true
      el.setAttribute('playsinline', 'true')
      el.setAttribute('muted', 'true')
      el.srcObject = media
      await el.play().catch(() => undefined)
      detectFrame = detectFrame ?? await buildDetector()
      if (id !== runId) return
      status.value = 'scanning'
      loop(id)
    } catch (err) {
      if (id !== runId) return
      stopTracks()
      status.value = classifyCameraError(err)
    }
  }

  /**
   * Opens the native full-screen scanner. Resolves with the QR text, or null
   * when the cashier closes it or the camera is unavailable (see `status`).
   * Resolves `'fallback'` when the plugin is missing so the caller can use
   * the web scanner.
   */
  const scanNative = async (): Promise<string | null | 'fallback'> => {
    if (nativeOpen) return null
    nativeOpen = true
    status.value = 'starting'
    try {
      const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning')
      const supported = await BarcodeScanner.isSupported().catch(() => ({ supported: false }))
      if (!supported.supported) {
        status.value = 'no-camera'
        return null
      }
      let perm = await BarcodeScanner.checkPermissions()
      if (perm.camera !== 'granted' && perm.camera !== 'limited') {
        perm = await BarcodeScanner.requestPermissions()
      }
      if (perm.camera !== 'granted' && perm.camera !== 'limited') {
        status.value = 'denied'
        return null
      }
      engine.value = 'mlkit'
      status.value = 'scanning'
      const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] })
      status.value = 'idle'
      const value = barcodes.find((code) => code.rawValue)?.rawValue ?? null
      return value
    } catch (err) {
      if (isScannerPluginMissing(err)) {
        mode.value = 'web'
        status.value = 'idle'
        return 'fallback'
      }
      if (isNativeScanCancel(err)) {
        status.value = 'idle'
        return null
      }
      status.value = classifyCameraError(err)
      return null
    } finally {
      nativeOpen = false
    }
  }

  /** Opens app settings so a cashier can turn the camera back on (native only). */
  const openSettings = async () => {
    if (mode.value !== 'native') return
    try {
      const { BarcodeScanner } = await import('@capacitor-mlkit/barcode-scanning')
      await BarcodeScanner.openSettings()
    } catch {
      /* nothing else to try */
    }
  }

  const resetStatus = () => {
    status.value = 'idle'
  }

  const onVisibility = () => {
    if (document.visibilityState === 'hidden' && (status.value === 'scanning' || status.value === 'starting')) stop()
  }

  if (import.meta.client) {
    onMounted(() => document.addEventListener('visibilitychange', onVisibility))
  }

  onBeforeUnmount(() => {
    if (import.meta.client) document.removeEventListener('visibilitychange', onVisibility)
    stop()
  })

  return {
    status: readonly(status),
    mode: readonly(mode),
    engine: readonly(engine),
    startWeb,
    scanNative,
    stop,
    openSettings,
    resetStatus,
  }
}
