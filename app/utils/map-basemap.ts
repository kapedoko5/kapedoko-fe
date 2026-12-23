import L from 'leaflet'
import type { Map as LeafletMap } from 'leaflet'
import '~/assets/css/basemap.css'
import { glRenderOptions, LITE_TILE_OPTIONS } from '~/utils/map-performance'

export type BasemapConfig = {
  /** MapLibre style JSON (OpenFreeMap). */
  styleUrl: string
  styleAttribution: string
  /** Raster tiles, used only where WebGL2 is missing. */
  url: string
  attribution: string
}

type BasemapOptions = {
  lite: boolean
  /** The first tile arrived. Fires once, and still fires after onError if tiles turn up late. */
  onReady?: () => void
  /** Nothing arrived within timeoutMs, or within errorGraceMs of the first failed request. Fires once. */
  onError?: () => void
  timeoutMs?: number
  errorGraceMs?: number
}

const MAX_ZOOM = 19

let webgl2: boolean | null = null

/** MapLibre needs WebGL2. The probe context is released, since browsers cap how many can be live. */
const hasWebGL2 = () => {
  if (webgl2 === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2')
      webgl2 = Boolean(gl)
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      webgl2 = false
    }
  }
  return webgl2
}

/**
 * Adds the basemap to a Leaflet map that already has a view: OpenFreeMap vector
 * tiles through MapLibre, or raster tiles on devices without WebGL2. Cleans up
 * after itself when the Leaflet map is removed.
 */
export const attachBasemap = (map: LeafletMap, config: BasemapConfig, options: BasemapOptions) => {
  let removed = false
  let ready = false
  let failed = false
  let deadline: number | undefined
  let grace: number | undefined

  const clearTimers = () => {
    window.clearTimeout(deadline)
    window.clearTimeout(grace)
  }

  const markReady = () => {
    if (removed || ready) return
    ready = true
    clearTimers()
    options.onReady?.()
  }

  const markFailed = () => {
    if (removed || ready || failed) return
    failed = true
    clearTimers()
    options.onError?.()
  }

  const onRequestError = () => {
    if (removed || ready || failed || grace !== undefined || options.errorGraceMs === undefined) return
    grace = window.setTimeout(markFailed, options.errorGraceMs)
  }

  map.once('unload', () => {
    removed = true
    clearTimers()
  })

  // The vector layer does not report a zoom limit to Leaflet the way tile layers do.
  map.setMaxZoom(MAX_ZOOM)

  if (options.timeoutMs !== undefined) {
    deadline = window.setTimeout(markFailed, options.timeoutMs)
  }

  const addRaster = () => {
    L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: MAX_ZOOM,
      ...(options.lite ? LITE_TILE_OPTIONS : {}),
    })
      .on('load', markReady)
      .on('tileload', markReady)
      .on('tileerror', onRequestError)
      .addTo(map)
  }

  const addVector = async () => {
    const { maplibreGL } = await import('~/utils/map-basemap-gl')
    if (removed) return

    const layer = maplibreGL({
      style: config.styleUrl,
      // The plugin shows this in Leaflet's own control instead of the sources' attribution.
      attributionControl: { customAttribution: config.styleAttribution },
      ...glRenderOptions({
        lite: options.lite,
        fade: map.options.fadeAnimation !== false,
        devicePixelRatio: window.devicePixelRatio,
      }),
    })

    try {
      layer.addTo(map)
    } catch {
      // MapLibre throws when the GPU refuses a context. The layer is half added by then,
      // and its onRemove expects a MapLibre map, so give it a stub to remove.
      Object.assign(layer, { _glMap: { remove: () => {} } })
      layer.remove()
      addRaster()
      return
    }

    // Decorative, like the raster tiles: MapLibre labels its canvas as a "Map" region.
    layer.getContainer().setAttribute('aria-hidden', 'true')

    const gl = layer.getMaplibreMap()
    gl.on('load', markReady)
    gl.on('sourcedata', (event) => {
      // Only events for a loaded tile carry one; the rest are source metadata.
      if (event.tile) markReady()
    })
    gl.on('error', onRequestError)
  }

  if (hasWebGL2()) addVector().catch(markFailed)
  else addRaster()
}
