// Rendering profile for low-spec devices. Leaflet + CSS filters + many DOM
// pins are fine on flagship phones but stall weaker GPUs/CPUs, so the main
// map switches to a leaner profile when the device hints it is low-spec.

type NavigatorHints = {
  deviceMemory?: number
  hardwareConcurrency?: number
  connection?: { saveData?: boolean }
}

/**
 * True when the device looks low-spec. Uses Chromium's deviceMemory (GB) and
 * hardwareConcurrency (logical cores) where available. Safari lacks
 * deviceMemory, so core count is the fallback there.
 */
export const isLowSpecDevice = (
  nav: NavigatorHints | null = typeof navigator === 'undefined'
    ? null
    : (navigator as unknown as NavigatorHints),
): boolean => {
  if (!nav) return false
  if (nav.connection?.saveData) return true
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return true
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) return true
  return false
}

/** Max cafe pins rendered as DOM markers at once on a low-spec device. */
export const LITE_MAP_PIN_LIMIT = 80

/**
 * Raster fallback options for low-spec devices: keep fewer tiles in memory, and don't
 * fetch or re-render tiles mid-pinch. Tiles still load once the gesture ends.
 */
export const LITE_TILE_OPTIONS = {
  keepBuffer: 1,
  updateWhenZooming: false,
  updateInterval: 200,
} as const

/**
 * MapLibre options for the vector basemap. Low-spec devices draw at most 1.5
 * canvas pixels per CSS pixel (a 3x phone fills a quarter of the pixels) and
 * cache fewer zoom levels. Label fades follow the map's own fade setting.
 */
export const glRenderOptions = (options: {
  lite: boolean
  fade: boolean
  devicePixelRatio: number
}) => ({
  ...(options.fade ? {} : { fadeDuration: 0 }),
  ...(options.lite
    ? { pixelRatio: Math.min(options.devicePixelRatio || 1, 1.5), maxTileCacheZoomLevels: 2 }
    : {}),
})
