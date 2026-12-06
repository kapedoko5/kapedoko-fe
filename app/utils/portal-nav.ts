import { isSameAppPath, pathFromHref } from './app-tabs'

/** Set on a portal shell's `.ion-page` so settling can find the page that owns the URL. */
export const PORTAL_PAGE_PATH_ATTR = 'data-kd-portal-path'

/**
 * Pick the stacked ion-page to keep visible.
 * Ionic reuses pages already in the stack, so a page you navigate back to
 * is not always the last one in the DOM. The page that owns `livePath` wins;
 * the newest page is only the fallback.
 */
export function portalTopPageIndex(
  pagePaths: ReadonlyArray<string | null | undefined>,
  livePath?: string | null,
): number {
  if (pagePaths.length === 0) return -1
  const current = livePath ? pathFromHref(livePath) : ''
  if (current) {
    for (let index = pagePaths.length - 1; index >= 0; index -= 1) {
      const owned = pagePaths[index]
      if (owned && isSameAppPath(owned, current)) return index
    }
  }
  return pagePaths.length - 1
}

/**
 * Keep the ion-page for the current URL visible after a portal navigation.
 * Takes no arguments so it can be passed straight to requestAnimationFrame.
 */
export function settlePortalIonPages() {
  if (typeof document === 'undefined') return
  const pages = [...document.querySelectorAll('ion-router-outlet .ion-page')]
  if (pages.length < 2) return
  const livePath = typeof window === 'undefined'
    ? ''
    : `${window.location.pathname}${window.location.hash}`
  const top = portalTopPageIndex(pages.map((page) => page.getAttribute(PORTAL_PAGE_PATH_ATTR)), livePath)
  pages.forEach((page, index) => {
    if (index === top) {
      page.classList.remove('ion-page-hidden', 'ion-page-invisible')
      page.removeAttribute('aria-hidden')
    } else {
      page.classList.add('ion-page-hidden')
      page.setAttribute('aria-hidden', 'true')
    }
  })
}

export type PortalNavGate = {
  /** Claim a navigation. Returns null when the same href is already in flight. */
  begin: (href: string) => number | null
  /** Release a claim. A newer claim for another href is left alone. */
  end: (ticket: number) => void
  readonly pending: string | null
}

/**
 * Ignore repeat clicks on a nav item whose navigation has not finished.
 * The portal middleware awaits the network, so a double-click would otherwise
 * start a second navigation to the same page.
 */
export function createPortalNavGate(): PortalNavGate {
  let current: { href: string; ticket: number } | null = null
  let seq = 0
  return {
    begin(href) {
      if (current && isSameAppPath(current.href, href)) return null
      seq += 1
      current = { href, ticket: seq }
      return seq
    },
    end(ticket) {
      if (current?.ticket === ticket) current = null
    },
    get pending() {
      return current?.href ?? null
    },
  }
}

/** Shared by Admin, Auditor and Owner shells: every stacked shell instance sees the same claim. */
export const portalNavGate = createPortalNavGate()
