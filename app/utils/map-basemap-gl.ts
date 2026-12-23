// MapLibre side of the basemap. Only ever reached through the dynamic import in
// map-basemap.ts, so maplibre-gl (JS, worker and CSS) stays out of every other chunk.
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

setWorkerUrl(workerUrl)

export { maplibreGL }
