// Map marker artwork shared by KapeMap and the /utils/brand-book reference page.

/** Cafe pin: espresso circle with a white cup, white ring. */
export const CUP_PIN_SVG = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <circle cx="20" cy="20" r="16.2" fill="#372d25" stroke="#ffffff" stroke-width="3.2" paint-order="stroke fill" />
  <path d="M15.6 10.8v3.8M21.4 10.3v4.2" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
  <path d="M11.4 16.4h14.4v7.4a3.7 3.7 0 0 1-3.7 3.7h-7a3.7 3.7 0 0 1-3.7-3.7z" fill="#ffffff" />
  <path d="M25.8 18.1c3.6.15 4.4 2.55 4.4 4s-1 3.9-4.45 4.05" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
</svg>`

/**
 * Local cafe pin: brand-teal rounded square with the same white cup
 * (90% scale) and a small orange badge dot, white ring. Big chains keep
 * CUP_PIN_SVG.
 */
export const LOCAL_PIN_SVG = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <rect x="3.8" y="3.8" width="32.4" height="32.4" rx="9" fill="#1F6F6B" stroke="#ffffff" stroke-width="3.2" paint-order="stroke fill" />
  <g transform="translate(20 20) scale(0.9) translate(-20 -20)">
    <path d="M15.6 10.8v3.8M21.4 10.3v4.2" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
    <path d="M11.4 16.4h14.4v7.4a3.7 3.7 0 0 1-3.7 3.7h-7a3.7 3.7 0 0 1-3.7-3.7z" fill="#ffffff" />
    <path d="M25.8 18.1c3.6.15 4.4 2.55 4.4 4s-1 3.9-4.45 4.05" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
  </g>
  <circle cx="32.4" cy="7.6" r="4.2" fill="#D9793B" stroke="#1c1917" stroke-width="1.5" />
</svg>`

/** Event pin: teal circle with a white calendar, white ring. */
export const EVENT_PIN_SVG = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <circle cx="20" cy="20" r="16.2" fill="#1F6F6B" stroke="#ffffff" stroke-width="3.2" paint-order="stroke fill" />
  <rect x="12.2" y="13.4" width="15.6" height="14.2" rx="2.2" stroke="#ffffff" stroke-width="2.1" />
  <path d="M12.2 18.2h15.6" stroke="#ffffff" stroke-width="2.1" />
  <path d="M16.2 11.2v4.2M23.8 11.2v4.2" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" />
</svg>`

/** Espresso fill of the cafe pin. Not a token in tokens.css. */
export const CUP_PIN_FILL = '#372D25'

/** Brand-teal fill of the local cafe pin (same hue as the event pin). */
export const LOCAL_PIN_FILL = '#1F6F6B'
