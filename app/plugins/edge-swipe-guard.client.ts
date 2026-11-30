// Safari's native edge-swipe history back runs alongside Ionic's swipe-back
// gesture and pops history twice. Cancel the native one for touches that start
// at the left edge; Ionic's own gesture still receives the events and drives
// the single, animated back.
export default defineNuxtPlugin(() => {
  document.addEventListener('touchstart', (event) => {
    const touch = event.touches[0]
    if (touch && touch.clientX <= 16 && event.cancelable) event.preventDefault()
  }, { passive: false })
})
