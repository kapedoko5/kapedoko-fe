type ShopStub = { id: string; updated_at: string | null }

const PAGE = 1000

const STATIC_PATHS: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/app', changefreq: 'daily', priority: '0.9' },
  { path: '/app/search', changefreq: 'daily', priority: '0.8' },
  { path: '/app/map', changefreq: 'daily', priority: '0.8' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.3' },
  { path: '/terms', changefreq: 'yearly', priority: '0.3' },
  { path: '/pioneer-agreement', changefreq: 'yearly', priority: '0.2' },
]

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Approved shops via Supabase REST with the public anon key: only rows the public can already read. */
async function approvedShops(): Promise<ShopStub[]> {
  const supabase = useRuntimeConfig().public.supabase as { url?: string; key?: string } | undefined
  if (!supabase?.url || !supabase?.key) return []

  const all: ShopStub[] = []
  for (let from = 0; ; from += PAGE) {
    const rows = await $fetch<ShopStub[]>(`${supabase.url}/rest/v1/shops`, {
      query: { select: 'id,updated_at', status: 'eq.approved', order: 'id.asc' },
      headers: {
        apikey: supabase.key,
        Authorization: `Bearer ${supabase.key}`,
        Range: `${from}-${from + PAGE - 1}`,
      },
    }).catch(() => [] as ShopStub[])
    all.push(...rows)
    if (rows.length < PAGE) break
  }
  return all
}

const build = defineCachedFunction(async (origin: string) => {
  const shops = await approvedShops()
  const entries = [
    ...STATIC_PATHS.map(({ path, changefreq, priority }) =>
      `<url><loc>${esc(origin + path)}</loc><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`),
    ...shops.map((shop) => {
      const lastmod = shop.updated_at ? `<lastmod>${esc(new Date(shop.updated_at).toISOString())}</lastmod>` : ''
      return `<url><loc>${esc(`${origin}/app/cafes/${shop.id}`)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>0.7</priority></url>`
    }),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`
}, { maxAge: 60 * 60, swr: true, name: 'sitemap', getKey: (origin: string) => origin })

export default defineEventHandler(async (event) => {
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'cache-control', 'public, max-age=3600')
  if (!isIndexable()) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n'
  }
  return build(siteUrl())
})
