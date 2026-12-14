/**
 * Pure helpers for app/composables/useQrScanner.ts: camera error
 * classification, state copy, and frame sizing. No DOM access here.
 */

export type QrScannerStatus =
  | 'idle'
  | 'starting'
  | 'scanning'
  /** Camera permission refused (browser or OS). */
  | 'denied'
  /** No camera on this device, or none matches. */
  | 'no-camera'
  /** Another app or tab holds the camera. */
  | 'busy'
  /** Page is not https / localhost, so the browser hides the camera. */
  | 'insecure'
  /** No getUserMedia at all. */
  | 'unsupported'
  | 'error'

export type QrScannerProblem = Extract<QrScannerStatus, 'denied' | 'no-camera' | 'busy' | 'insecure' | 'unsupported' | 'error'>

function errName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) return String((err as { name?: unknown }).name ?? '')
  return ''
}

function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message?: unknown }).message ?? '')
  return ''
}

function errCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) return String((err as { code?: unknown }).code ?? '')
  return ''
}

/** getUserMedia / native plugin error → status. */
export function classifyCameraError(err: unknown): QrScannerProblem {
  const name = errName(err)
  const message = errMessage(err).toLowerCase()
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'denied'
  if (/denied|not allowed|permission/.test(message)) return 'denied'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-camera'
  if (/no camera|not found|no device/.test(message)) return 'no-camera'
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy'
  if (/in use|could not start|not readable/.test(message)) return 'busy'
  return 'error'
}

/** The native plugin is not compiled into this build (e.g. iOS with SPM, or before `cap sync`). */
export function isScannerPluginMissing(err: unknown): boolean {
  const code = errCode(err).toUpperCase()
  const message = errMessage(err).toLowerCase()
  return code === 'UNIMPLEMENTED' || /not implemented|plugin is not|not available on this platform/.test(message)
}

/** The cashier closed the native scanner. Not an error. */
export function isNativeScanCancel(err: unknown): boolean {
  return /scan canceled|scan cancelled|canceled|cancelled/.test(errMessage(err).toLowerCase())
}

export type QrScannerEnv = {
  isSecureContext: boolean
  hasGetUserMedia: boolean
}

/** Status before even asking for the camera, or null when it is worth trying. */
export function scannerPreflight(env: QrScannerEnv): QrScannerProblem | null {
  if (!env.isSecureContext) return 'insecure'
  if (!env.hasGetUserMedia) return 'unsupported'
  return null
}

export function scannerProblemCopy(status: QrScannerProblem, native = false): { title: string; body: string } {
  switch (status) {
    case 'denied':
      return native
        ? { title: 'Camera is off for KapeDoko', body: 'Allow the camera in Settings to scan, or type the code from the customer’s card.' }
        : { title: 'Camera is blocked', body: 'Allow the camera for this site in your browser settings, then try again. You can also type the code.' }
    case 'no-camera':
      return { title: 'No camera found', body: 'This device has no camera we can use. Type the code from the customer’s card instead.' }
    case 'busy':
      return { title: 'Camera is busy', body: 'Another app or tab is using the camera. Close it, then try again.' }
    case 'insecure':
      return { title: 'Camera needs a secure page', body: 'Browsers only share the camera on https pages. Type the code instead.' }
    case 'unsupported':
      return { title: 'This browser can’t scan', body: 'Type the code from the customer’s card, or open KapeDoko in an up-to-date browser.' }
    case 'error':
    default:
      return { title: 'Camera didn’t start', body: 'Try again, or type the code from the customer’s card.' }
  }
}

/** Downscale a frame for jsQR: big frames are slow and do not read better. */
export function scanFrameSize(width: number, height: number, maxSide = 640): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 }
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Same code seen again within `windowMs` is the same scan, not a new one. */
export function isRepeatScan(
  last: { value: string; at: number } | null,
  value: string,
  now: number,
  windowMs = 2500,
): boolean {
  return Boolean(last && last.value === value && now - last.at < windowMs)
}
