/**
 * Ionic's router outlet only renders in the browser, so the server HTML has no
 * page content. For cafe URLs, inject the title, description, canonical and
 * structured data into <head> here so crawlers see them without running JS.
 */
type ShopSeoRow = {
  id: string
  name: string
  address: string | null
  latitude: number | null
  longitude: number | null
  contact_number: string | null
}

const CAFE_PATH = /^\/app\/cafes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const loadShop = defineCachedFunction(async (id: string): Promise<ShopSeoRow | null> => {
  const supabase = useRuntimeConfig().public.supabase as { url?: string; key?: string } | undefined
  if (!supabase?.url || !supabase?.key) return null
  const rows = await $fetch<ShopSeoRow[]>(`${supabase.url}/rest/v1/shops`, {
    query: {
      select: 'id,name,address,latitude,longitude,contact_number',
      id: `eq.${id}`,
      status: 'eq.approved',
      limit: 1,
    },
    headers: { apikey: supabase.key, Authorization: `Bearer ${supabase.key}` },
  }).catch(() => [] as ShopSeoRow[])
  return rows[0] ?? null
}, { maxAge: 60 * 60, swr: true, name: 'cafe-seo', getKey: (id: string) => id })

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('render:html', async (html, { event }) => {
    const match = getRequestURL(event).pathname.match(CAFE_PATH)
    if (!match) return

    const shop = await loadShop(match[1]!.toLowerCase())
    if (!shop) {
      html.head.push('<meta name="robots" content="noindex">')
      return
    }

    const origin = String(useRuntimeConfig().public.siteUrl).replace(/\/$/, '')
    const url = `${origin}/app/cafes/${shop.id}`
    const title = `${shop.name} — WiFi, outlets & hours | KapeDoko`
    const description = `${shop.name}${shop.address ? ` at ${shop.address}` : ''}: check WiFi, power outlets, opening hours and reviews on KapeDoko.`
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'CafeOrCoffeeShop',
      name: shop.name,
      address: shop.address || undefined,
      telephone: shop.contact_number || undefined,
      geo: shop.latitude != null && shop.longitude != null
        ? { '@type': 'GeoCoordinates', latitude: shop.latitude, longitude: shop.longitude }
        : undefined,
      url,
    }).replace(/</g, '\\u003c')

    // The page's own useHead() takes over once the app hydrates.
    html.head = html.head.map((chunk) => chunk
      .replace(/<title>[^<]*<\/title>/, '')
      .replace(/<meta name="description"[^>]*>/, ''))
    html.head.push(
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}">`,
      `<meta property="og:title" content="${esc(title)}">`,
      `<meta property="og:description" content="${esc(description)}">`,
      `<link rel="canonical" href="${esc(url)}">`,
      `<script type="application/ld+json">${jsonLd}</script>`,
    )
    html.body.unshift(`<noscript><h1>${esc(shop.name)}</h1><p>${esc(shop.address || '')}</p></noscript>`)
  })
})
