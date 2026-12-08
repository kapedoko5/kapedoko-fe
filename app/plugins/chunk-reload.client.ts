// After a deploy, tabs that are still open (or cached HTML) point at JS chunks
// that no longer exist. Instead of showing a 500, reload once to pick up the
// new build. The session flag stops a reload loop if the chunk is truly missing.
const RELOAD_KEY = 'kd-chunk-reload-at'
const RELOAD_WINDOW_MS = 30_000

function reloadOnce(): void {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < RELOAD_WINDOW_MS) return
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // Storage blocked: reload once anyway, the browser will not loop on its own.
  }
  window.location.reload()
}

export default defineNuxtPlugin((nuxtApp) => {
  // Vite raises this when a dynamic import or its CSS preload fails.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    reloadOnce()
  })

  // Nuxt raises this when a route chunk fails to load during navigation.
  nuxtApp.hook('app:chunkError', reloadOnce)
})
