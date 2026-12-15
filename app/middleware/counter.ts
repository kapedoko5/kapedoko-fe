import { authUserId, safeRedirectPath } from '~/utils/auth'

/**
 * Cafe counter: signed in, and at least one cafe from list_my_counter_shops()
 * (verified owner, or staff under the current owner). Everyone else goes to /app.
 * The list is cached by useCounter for a minute, so moving around the counter
 * does not refetch it on every navigation. When the list cannot load at all,
 * the page shows the error instead of bouncing the cashier away.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { ensureLiveSession } = useAuth()
  const userId = authUserId(await ensureLiveSession())
  if (!userId) {
    return navigateTo({ path: '/login', query: { redirect: safeRedirectPath(to.fullPath) } })
  }

  const { loadShops } = useCounter()
  try {
    const shops = await loadShops()
    if (shops.length === 0) return navigateTo('/app')
  } catch {
    // Offline or the counter SQL is missing: let the page show the error and a
    // retry. Every counter RPC checks access again on the server.
  }
})
