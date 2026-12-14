import { describe, expect, test } from 'bun:test'
import {
  classifyCameraError,
  isNativeScanCancel,
  isRepeatScan,
  isScannerPluginMissing,
  scanFrameSize,
  scannerPreflight,
  scannerProblemCopy,
} from './qr-scanner'

const domError = (name: string, message = '') => Object.assign(new Error(message), { name })

describe('classifyCameraError', () => {
  test('permission refusals', () => {
    expect(classifyCameraError(domError('NotAllowedError'))).toBe('denied')
    expect(classifyCameraError(domError('SecurityError'))).toBe('denied')
    expect(classifyCameraError(new Error('User denied camera permission'))).toBe('denied')
  })
  test('missing camera', () => {
    expect(classifyCameraError(domError('NotFoundError'))).toBe('no-camera')
    expect(classifyCameraError(domError('OverconstrainedError'))).toBe('no-camera')
  })
  test('camera in use', () => {
    expect(classifyCameraError(domError('NotReadableError'))).toBe('busy')
    expect(classifyCameraError(new Error('Could not start video source'))).toBe('busy')
  })
  test('anything else', () => {
    expect(classifyCameraError(new Error('boom'))).toBe('error')
    expect(classifyCameraError(null)).toBe('error')
  })
})

describe('native plugin', () => {
  test('missing plugin', () => {
    expect(isScannerPluginMissing({ code: 'UNIMPLEMENTED', message: 'x' })).toBe(true)
    expect(isScannerPluginMissing(new Error('"BarcodeScanner" plugin is not implemented on ios'))).toBe(true)
    expect(isScannerPluginMissing(new Error('scan canceled.'))).toBe(false)
  })
  test('cancel', () => {
    expect(isNativeScanCancel(new Error('scan canceled.'))).toBe(true)
    expect(isNativeScanCancel(new Error('boom'))).toBe(false)
  })
})

describe('preflight and copy', () => {
  test('insecure before unsupported', () => {
    expect(scannerPreflight({ isSecureContext: false, hasGetUserMedia: false })).toBe('insecure')
    expect(scannerPreflight({ isSecureContext: true, hasGetUserMedia: false })).toBe('unsupported')
    expect(scannerPreflight({ isSecureContext: true, hasGetUserMedia: true })).toBeNull()
  })
  test('every problem has copy, native denial points to Settings', () => {
    for (const status of ['denied', 'no-camera', 'busy', 'insecure', 'unsupported', 'error'] as const) {
      const copy = scannerProblemCopy(status)
      expect(copy.title.length).toBeGreaterThan(5)
      expect(copy.body.length).toBeGreaterThan(20)
    }
    expect(scannerProblemCopy('denied', true).body).toContain('Settings')
  })
})

describe('frames', () => {
  test('downscales the long side', () => {
    expect(scanFrameSize(1280, 720)).toEqual({ width: 640, height: 360 })
    expect(scanFrameSize(480, 640)).toEqual({ width: 480, height: 640 })
    expect(scanFrameSize(0, 720)).toEqual({ width: 0, height: 0 })
  })
  test('repeat scans', () => {
    expect(isRepeatScan(null, 'a', 0)).toBe(false)
    expect(isRepeatScan({ value: 'a', at: 0 }, 'a', 1000)).toBe(true)
    expect(isRepeatScan({ value: 'a', at: 0 }, 'a', 3000)).toBe(false)
    expect(isRepeatScan({ value: 'a', at: 0 }, 'b', 1000)).toBe(false)
  })
})
