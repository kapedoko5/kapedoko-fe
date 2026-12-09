import { describe, expect, test } from 'bun:test'
import type { ShopRow } from '../types/shop'
import type { ShopAmenityResolutionRow } from './amenity-status'
import type { ShopPaymentRow } from './cafe-payment'
import type { ShopSeatingRow } from './cafe-seating'
import { mapShopToCafe } from './shop-mapper'
import {
  APPROVED_SHOP_COLUMNS,
  chunkIds,
  fetchAdminShopRows,
  fetchAmenityRowsForShopIds,
  fetchApprovedCafeById,
  fetchApprovedCafePage,
  fetchApprovedCafes,
  fetchApprovedPickerRows,
  fetchApprovedShopRows,
  fetchNearestApprovedCafes,
  boundsOfPoints,
  nearestShopPoints,
  fetchPlacementCafes,
  fetchPages,
  groupAmenityRows,
  groupBadgeRows,
  isMissingShopChainColumn,
  isMissingShopGalleryColumn,
  isMissingShopThemeColumn,
  POSTGREST_PAGE_SIZE,
  resetApprovedShopSelectForTests,
  SHOP_ID_CHUNK,
  SHOP_ID_GET_CHUNK,
  SIDECAR_RPC,
  sidecarsFromPayload,
} from './approved-shops'

describe('approved shop catalog fetch', () => {
  test('splits shop ids into POST-sized rpc batches', () => {
    const ids = Array.from({ length: 170 }, (_, index) => String(index))
    const chunks = chunkIds(ids)
    expect(chunks).toHaveLength(Math.ceil(170 / SHOP_ID_CHUNK))
    expect(chunks[0]).toHaveLength(SHOP_ID_CHUNK)
    expect(chunks.at(-1)).toHaveLength(170 % SHOP_ID_CHUNK || SHOP_ID_CHUNK)
  })

  test('pages until a short PostgREST window', async () => {
    const starts: number[] = []
    const rows = await fetchPages(async (from) => {
      starts.push(from)
      if (from === 0) return { data: Array.from({ length: POSTGREST_PAGE_SIZE }, (_, index) => index), error: null }
      return { data: [POSTGREST_PAGE_SIZE], error: null }
    })
    expect(starts).toEqual([0, POSTGREST_PAGE_SIZE])
    expect(rows).toHaveLength(POSTGREST_PAGE_SIZE + 1)
  })

  test('loads every approved picker cafe past the PostgREST 1000-row cap', async () => {
    const shops = Array.from({ length: 1498 }, (_, index) => shopRow(index + 1))
    const starts: number[] = []
    const rows = await fetchApprovedPickerRows({
      from() {
        return {
          select() { return this },
          eq() { return this },
          order() { return this },
          range(from: number, to: number) {
            starts.push(from)
            return Promise.resolve({ data: shops.slice(from, to + 1), error: null })
          },
        }
      },
    })
    expect(starts).toEqual([0, POSTGREST_PAGE_SIZE])
    expect(rows).toHaveLength(1498)
    expect(rows.at(-1)?.name).toBe('Cafe 1498')
  })

  test('loads every admin shop past the PostgREST 1000-row cap', async () => {
    const shops = Array.from({ length: 1498 }, (_, index) => shopRow(index + 1))
    const starts: number[] = []
    const rows = await fetchAdminShopRows({
      from() {
        return {
          select() { return this },
          order() { return this },
          range(from: number, to: number) {
            starts.push(from)
            return Promise.resolve({ data: shops.slice(from, to + 1), error: null })
          },
        }
      },
    })
    expect(starts).toEqual([0, POSTGREST_PAGE_SIZE])
    expect(rows).toHaveLength(1498)
  })

  test('groups amenity rows onto the cafe they belong to', () => {
    const grouped = groupAmenityRows([
      amenityRow(shopId(1), 'wifi', 'available'),
      amenityRow(shopId(1), 'outlets', 'unavailable'),
      amenityRow(shopId(2), 'wifi', 'unknown'),
    ])
    expect(grouped.get(shopId(1))?.map((row) => row.amenity_key)).toEqual(['wifi', 'outlets'])
    expect(grouped.get(shopId(2))).toHaveLength(1)
  })

  test('rpc payload keeps live badge color and icon on the cafe', () => {
    const sidecars = sidecarsFromPayload({
      badges: [{
        shop_id: shopId(89),
        badge_id: shopId(7),
        slug: 'hidden-gem',
        label: 'Hidden Gem',
        color: '#1F6F6B',
        lucide_icon: 'gem',
        icon_object_key: 'badge-icons/admin/gem.webp',
        starts_at: '2026-11-01T00:00:00.000Z',
        ends_at: '2026-11-30T00:00:00.000Z',
      }],
    })
    expect(sidecars.badgesById.get(shopId(89))?.[0]).toMatchObject({
      slug: 'hidden-gem',
      color: '#1F6F6B',
      lucide_icon: 'gem',
      icon_object_key: 'badge-icons/admin/gem.webp',
    })
    expect(groupBadgeRows(sidecars.badgesById.get(shopId(89)) ?? []).size).toBe(1)
  })

  test('rpc payload keeps live vibe stamps on the cafe', () => {
    const sidecars = sidecarsFromPayload({
      vibes: [{
        shop_id: shopId(89),
        tag_id: shopId(3),
        slug: 'quiet',
        label: 'Quiet',
        lucide_icon: 'volume-x',
        color: '#1F6F6B',
      }],
    })
    expect(sidecars.vibesById.get(shopId(89))?.[0]).toMatchObject({
      slug: 'quiet',
      label: 'Quiet',
      lucide_icon: 'volume-x',
      color: '#1F6F6B',
    })
  })

  test('rpc payload keeps team-verified wifi and outlets', () => {
    const sidecars = sidecarsFromPayload({
      amenities: [
        amenityRow(shopId(89), 'wifi', 'available'),
        amenityRow(shopId(89), 'outlets', 'available'),
      ],
      payments: [paymentRow(shopId(89))],
      seating: [{
        shop_id: shopId(89),
        seating_capacity: 24,
        source: 'owner',
        source_at: '2026-11-18T00:00:00.000Z',
      }],
    })
    expect(sidecars.amenityById.get(shopId(89))).toEqual([
      expect.objectContaining({ availability: 'available', confidence: 'team_verified' }),
      expect.objectContaining({ availability: 'available', confidence: 'team_verified' }),
    ])
    expect(sidecars.paymentById.get(shopId(89))).toMatchObject({
      qr: 'available',
      card: 'available',
      cash: 'available',
    })
    expect(sidecars.seatingById.get(shopId(89))).toMatchObject({
      count: 24,
      source: 'owner',
    })
  })

  test('large catalog uses the rpc, not one giant in() filter', async () => {
    const shops = Array.from({ length: 90 }, (_, index) => shopRow(index))
    const rpcChunks: number[] = []
    const sidecarInChunks: number[] = []
    const cafes = await fetchApprovedCafes(mockCatalog(shops, { rpcChunks, sidecarInChunks }), '')
    const audited = cafes.find((cafe) => cafe.id === shopId(89))

    expect(rpcChunks).toEqual([SHOP_ID_CHUNK, 10])
    expect(sidecarInChunks).toEqual([])
    expect(audited?.work.wifiStatus).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
    expect(audited?.work.outletsStatus).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
    expect(audited?.payment).toMatchObject({ qr: 'available', card: 'available', cash: 'available' })
    expect(audited?.seating).toMatchObject({ count: 24, source: 'team' })
    expect(audited?.badges).toEqual([
      expect.objectContaining({ slug: 'hidden-gem', label: 'Hidden Gem', lucideIcon: 'gem' }),
    ])
  })

  test('falls back to GET in() of 8 when the rpc is missing', async () => {
    const shops = Array.from({ length: 90 }, (_, index) => shopRow(index))
    const sidecarInChunks: number[] = []
    const rows = await fetchAmenityRowsForShopIds(
      mockCatalog(shops, { sidecarInChunks, rpcError: true }),
      shops.map((shop) => shop.id),
    )
    expect(sidecarInChunks.length).toBeGreaterThan(0)
    expect(sidecarInChunks.every((size) => size <= SHOP_ID_GET_CHUNK)).toBe(true)
    expect(sidecarInChunks).toContain(SHOP_ID_GET_CHUNK)
    expect(sidecarInChunks).toContain(90 % SHOP_ID_GET_CHUNK)
    expect(rows.find((row) => row.shop_id === shopId(89) && row.amenity_key === 'wifi')).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
  })

  test('retries a rejected in() down to one id', async () => {
    const shops = Array.from({ length: 16 }, (_, index) => shopRow(index)).concat(shopRow(89))
    const sidecarInChunks: number[] = []
    const rows = await fetchAmenityRowsForShopIds(
      mockCatalog(shops, { sidecarInChunks, rpcError: true, inErrorOver: 1 }),
      shops.map((shop) => shop.id),
    )
    expect(sidecarInChunks.some((size) => size > 1)).toBe(true)
    expect(sidecarInChunks).toContain(1)
    expect(rows.find((row) => row.shop_id === shopId(89) && row.amenity_key === 'wifi')).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
  })

  test('keeps the catalog and review-stat fallback when amenities never load', async () => {
    const shops = Array.from({ length: 90 }, (_, index) => shopRow(index))
    const cafes = await fetchApprovedCafes(
      mockCatalog(shops, { rpcError: true, amenityError: true }),
      '',
    )
    expect(cafes).toHaveLength(shops.length)
    expect(cafes.find((cafe) => cafe.id === shopId(89))?.work.wifiStatus).toMatchObject({
      availability: 'unknown',
      confidence: 'unknown',
    })
  })

  test('a feed page loads sidecars for that page only', async () => {
    const shops = Array.from({ length: 30 }, (_, index) => shopRow(index))
    const rpcChunks: number[] = []
    const first = await fetchApprovedCafePage(mockCatalog(shops, { rpcChunks }), '', { limit: 12 })
    expect(first.cafes).toHaveLength(12)
    expect(first.cafes[0]?.name).toBe('Cafe 000')
    expect(first.hasMore).toBe(true)
    expect(rpcChunks).toEqual([12])

    const secondChunks: number[] = []
    const second = await fetchApprovedCafePage(mockCatalog(shops, { rpcChunks: secondChunks }), '', {
      offset: 12,
      limit: 12,
    })
    expect(second.cafes[0]?.name).toBe('Cafe 012')
    expect(second.hasMore).toBe(true)
    expect(secondChunks).toEqual([12])

    const last = await fetchApprovedCafePage(mockCatalog(shops, { rpcChunks: [] }), '', {
      offset: 24,
      limit: 12,
    })
    expect(last.cafes).toHaveLength(6)
    expect(last.hasMore).toBe(false)
  })

  test('home catalog attaches markings on the first fetch', async () => {
    const shops = [shopRow(89), ...Array.from({ length: 11 }, (_, index) => shopRow(index))]
    const rpcChunks: number[] = []
    const cafes = await fetchApprovedCafes(mockCatalog(shops, { rpcChunks }), '')
    expect(rpcChunks[0]).toBe(shops.length)
    expect(cafes[0]?.work.wifiStatus).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
    expect(cafes[0]?.work.outletsStatus).toMatchObject({
      availability: 'available',
      confidence: 'team_verified',
    })
    expect(cafes[0]?.payment).toMatchObject({ qr: 'available' })
    expect(cafes[0]?.seating).toMatchObject({ count: 24, source: 'team' })
  })

  test('fills seating from the public view when the rpc omits it', async () => {
    const shops = [shopRow(89)]
    const sidecarInChunks: number[] = []
    const cafes = await fetchApprovedCafes(
      mockCatalog(shops, { sidecarInChunks, omitSeating: true }),
      '',
    )
    expect(sidecarInChunks.length).toBeGreaterThan(0)
    expect(cafes[0]?.seating).toMatchObject({ count: 24, source: 'team' })
  })

  test('retries shop catalog without gallery keys when the column is missing', async () => {
    resetApprovedShopSelectForTests()
    const shops = [shopRow(1)]
    const selects: string[] = []
    const missing = { code: '42703', message: 'column shops.gallery_object_keys does not exist' }
    const supabase = {
      async rpc() {
        return { data: { amenities: [], payments: [], stats: [], tiers: [] }, error: null }
      },
      from() {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        Object.assign(builder, {
          select(columns: string) {
            selects.push(columns)
            return builder
          },
          eq: chain,
          order: chain,
          limit: () => Promise.resolve(
            selects.at(-1)?.includes('gallery_object_keys')
              ? { data: null, error: missing }
              : { data: shops, error: null },
          ),
          range: () => Promise.resolve(
            selects.at(-1)?.includes('gallery_object_keys')
              ? { data: null, error: missing }
              : { data: shops, error: null },
          ),
          maybeSingle: () => Promise.resolve(
            selects.at(-1)?.includes('gallery_object_keys')
              ? { data: null, error: missing }
              : { data: shops[0], error: null },
          ),
        })
        return builder
      },
    }

    expect(isMissingShopGalleryColumn(missing)).toBe(true)
    expect(APPROVED_SHOP_COLUMNS).toContain('gallery_object_keys')
    expect(APPROVED_SHOP_COLUMNS).toContain('menu_price_php')
    const rows = await fetchApprovedShopRows(supabase)
    expect(rows).toHaveLength(1)
    const cafe = await fetchApprovedCafeById(supabase, '', shopId(1))
    expect(cafe?.id).toBe(shopId(1))
    expect(selects.some((columns) => columns.includes('gallery_object_keys'))).toBe(true)
    expect(selects.some((columns) => !columns.includes('gallery_object_keys'))).toBe(true)
    resetApprovedShopSelectForTests()
  })

  test('retries shop catalog without theme columns when they are missing', async () => {
    resetApprovedShopSelectForTests()
    const shops = [shopRow(1)]
    const selects: string[] = []
    const missing = { code: '42703', message: 'column shops.theme_button_hex does not exist' }
    const supabase = {
      async rpc() {
        return { data: { amenities: [], payments: [], stats: [], tiers: [] }, error: null }
      },
      from() {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        Object.assign(builder, {
          select(columns: string) {
            selects.push(columns)
            return builder
          },
          eq: chain,
          order: chain,
          limit: () => Promise.resolve(
            selects.at(-1)?.includes('theme_button_hex')
              ? { data: null, error: missing }
              : { data: shops, error: null },
          ),
          range: () => Promise.resolve(
            selects.at(-1)?.includes('theme_button_hex')
              ? { data: null, error: missing }
              : { data: shops, error: null },
          ),
          maybeSingle: () => Promise.resolve(
            selects.at(-1)?.includes('theme_button_hex')
              ? { data: null, error: missing }
              : { data: shops[0], error: null },
          ),
        })
        return builder
      },
    }

    expect(isMissingShopThemeColumn(missing)).toBe(true)
    expect(APPROVED_SHOP_COLUMNS).toContain('theme_button_hex')
    expect(APPROVED_SHOP_COLUMNS).toContain('theme_text_hex')
    expect(APPROVED_SHOP_COLUMNS).toContain('theme_background_hex')
    const rows = await fetchApprovedShopRows(supabase)
    expect(rows).toHaveLength(1)
    const cafe = await fetchApprovedCafeById(supabase, '', shopId(1))
    expect(cafe?.id).toBe(shopId(1))
    expect(selects.some((columns) => columns.includes('theme_button_hex'))).toBe(true)
    expect(selects.some((columns) => !columns.includes('theme_button_hex'))).toBe(true)
    resetApprovedShopSelectForTests()
  })

  test('retries shop catalog without is_chain and treats every cafe as local', async () => {
    resetApprovedShopSelectForTests()
    const shops = [shopRow(1)]
    const selects: string[] = []
    const missing = { code: '42703', message: 'column shops.is_chain does not exist' }
    const respond = <T>(data: T) => Promise.resolve(
      selects.at(-1)?.includes('is_chain')
        ? { data: null, error: missing }
        : { data, error: null },
    )
    const supabase = {
      async rpc() {
        return { data: { amenities: [], payments: [], stats: [], tiers: [] }, error: null }
      },
      from() {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        Object.assign(builder, {
          select(columns: string) {
            selects.push(columns)
            return builder
          },
          eq: chain,
          order: chain,
          limit: () => respond(shops),
          range: () => respond(shops),
          maybeSingle: () => respond(shops[0]),
        })
        return builder
      },
    }

    expect(isMissingShopChainColumn(missing)).toBe(true)
    expect(isMissingShopChainColumn({ message: 'Cafe was not found' })).toBe(false)
    expect(APPROVED_SHOP_COLUMNS).toContain('is_chain')
    const rows = await fetchApprovedShopRows(supabase)
    expect(rows).toHaveLength(1)
    const cafe = await fetchApprovedCafeById(supabase, '', shopId(1))
    expect(cafe?.id).toBe(shopId(1))
    expect(cafe?.isChain).toBe(false)
    const shopSelects = selects.filter((columns) => columns.includes('latitude'))
    expect(shopSelects[0]).toContain('is_chain')
    expect(shopSelects.at(-1)).not.toContain('is_chain')
    // Other optional columns survive the is_chain drop.
    expect(shopSelects.at(-1)).toContain('menu_price_php')
    resetApprovedShopSelectForTests()
  })

  test('detail fetch selects is_chain and maps it onto the cafe', async () => {
    resetApprovedShopSelectForTests()
    const selects: string[] = []
    const supabase = {
      async rpc() {
        return { data: { amenities: [], payments: [], stats: [], tiers: [] }, error: null }
      },
      from() {
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        Object.assign(builder, {
          select(columns: string) {
            selects.push(columns)
            return builder
          },
          eq: chain,
          in: chain,
          gt: chain,
          lte: chain,
          order: chain,
          limit: () => Promise.resolve({ data: [], error: null }),
          range: () => Promise.resolve({ data: [], error: null }),
          maybeSingle: () => Promise.resolve({ data: { ...shopRow(1), is_chain: true }, error: null }),
        })
        return builder
      },
    }

    const cafe = await fetchApprovedCafeById(supabase, '', shopId(1))
    expect(selects[0]).toContain('is_chain')
    expect(cafe?.isChain).toBe(true)
    resetApprovedShopSelectForTests()
  })

  test('mapper defaults to local unless is_chain is exactly true', () => {
    expect(mapShopToCafe(shopRow(1)).isChain).toBe(false)
    expect(mapShopToCafe({ ...shopRow(1), is_chain: null }).isChain).toBe(false)
    expect(mapShopToCafe({ ...shopRow(1), is_chain: false }).isChain).toBe(false)
    expect(mapShopToCafe({ ...shopRow(1), is_chain: true }).isChain).toBe(true)
  })

  test('home fallback only loads active placements flagged for Home', async () => {
    const tables: string[] = []
    const filters: string[] = []
    const cafes = await fetchPlacementCafes({
      from(table: string) {
        tables.push(table)
        const builder: Record<string, unknown> = {}
        const chain = () => builder
        Object.assign(builder, {
          select: chain,
          eq(column: string, value: unknown) {
            filters.push(`${column}:${value}`)
            return builder
          },
          lte: chain,
          gt: chain,
          in: chain,
          order: chain,
          range: () => Promise.resolve({ data: [], error: null }),
        })
        return builder
      },
      async rpc() {
        return { data: null, error: null }
      },
    }, '')
    expect(tables[0]).toBe('shop_placements')
    expect(filters).toContain('show_on_home:true')
    expect(cafes).toEqual([])
  })
})

function shopId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

function shopRow(n: number): ShopRow {
  return {
    id: shopId(n),
    name: `Cafe ${String(n).padStart(3, '0')}`,
    description: null,
    address: 'Marikina',
    latitude: 14.65,
    longitude: 121.1,
    categories: [],
    hours: null,
    cover_photo_url: null,
    logo_object_key: null,
    contact_number: null,
    status: 'approved',
    submitted_by: null,
    reviewed_by: null,
    reviewed_at: null,
    rejection_reason: null,
    created_at: '2026-10-02T00:00:00.000Z',
    updated_at: '2026-10-02T00:00:00.000Z',
  }
}

function amenityRow(
  id: string,
  amenityKey: 'wifi' | 'outlets' | 'long_stay_wifi',
  availability: 'available' | 'unavailable' | 'unknown',
): ShopAmenityResolutionRow {
  const verified = availability !== 'unknown'
  return {
    shop_id: id,
    amenity_key: amenityKey,
    availability,
    confidence: verified ? 'team_verified' : 'unknown',
    source_at: verified ? '2026-10-02T00:00:00.000Z' : null,
    decided_count: 0,
    yes_count: 0,
    no_count: 0,
    is_stale: false,
    needs_recheck: false,
    wifi_speed: null,
    wifi_time_limit: null,
    outlet_reliability: null,
  }
}

function paymentRow(id: string): ShopPaymentRow {
  return {
    shop_id: id,
    accepts_qr: 'available',
    accepts_card: 'available',
    accepts_cash: 'available',
    source_at: '2026-10-02T00:00:00.000Z',
  }
}

function seatingRow(id: string): ShopSeatingRow {
  return {
    shop_id: id,
    seating_capacity: 24,
    source: 'team',
    source_at: '2026-10-02T00:00:00.000Z',
  }
}

function mockCatalog(
  shops: ShopRow[],
  options: {
    rpcChunks?: number[]
    sidecarInChunks?: number[]
    rpcError?: boolean
    amenityError?: boolean
    inErrorOver?: number
    omitSeating?: boolean
  } = {},
) {
  const amenityRows = shops.flatMap((shop) => {
    const availability = shop.id === shopId(89) ? 'available' : 'unknown'
    return [
      amenityRow(shop.id, 'wifi', availability),
      amenityRow(shop.id, 'outlets', availability),
      amenityRow(shop.id, 'long_stay_wifi', 'unknown'),
    ]
  })
  const paymentRows = shops
    .filter((shop) => shop.id === shopId(89))
    .map((shop) => paymentRow(shop.id))
  const seatingRows = shops
    .filter((shop) => shop.id === shopId(89))
    .map((shop) => seatingRow(shop.id))

  return {
    async rpc(fn: string, args: { p_shop_ids?: string[] }) {
      if (fn !== SIDECAR_RPC || options.rpcError) {
        return { data: null, error: { message: 'rpc missing' } }
      }
      const ids = args.p_shop_ids ?? []
      options.rpcChunks?.push(ids.length)
      return {
        data: {
          amenities: amenityRows.filter((row) => ids.includes(row.shop_id)),
          payments: paymentRows.filter((row) => ids.includes(row.shop_id)),
          ...(options.omitSeating
            ? {}
            : { seating: seatingRows.filter((row) => ids.includes(row.shop_id)) }),
          stats: [],
          tiers: [],
          badges: ids.includes(shopId(89))
            ? [{
              shop_id: shopId(89),
              badge_id: shopId(7),
              slug: 'hidden-gem',
              label: 'Hidden Gem',
              color: '#1F6F6B',
              lucide_icon: 'gem',
              icon_object_key: null,
              starts_at: '2026-11-01T00:00:00.000Z',
              ends_at: '2026-11-30T00:00:00.000Z',
            }]
            : [],
        },
        error: null,
      }
    },
    from(table: string) {
      const query = {
        ids: [] as string[],
        from: 0,
        to: POSTGREST_PAGE_SIZE - 1,
        limit: null as number | null,
      }
      const builder: Record<string, unknown> = {}
      const chain = () => builder
      Object.assign(builder, {
        select: chain,
        eq: (column: string, value: string) => {
          if (column === 'shop_id' || column === 'id') query.ids = [value]
          return builder
        },
        gte: chain,
        lte: chain,
        or: chain,
        order: chain,
        in: (_column: string, ids: string[]) => {
          query.ids = ids
          if (table !== 'shops') options.sidecarInChunks?.push(ids.length)
          return builder
        },
        limit: (value: number) => {
          query.limit = value
          return builder
        },
        range: (from: number, to: number) => {
          query.from = from
          query.to = to
          return builder
        },
        then: (resolve: (value: { data: unknown; error: unknown }) => unknown, reject: (reason: unknown) => unknown) => {
          const amenityDown = options.amenityError && table === 'shop_amenity_resolutions_public'
          const tooManyIds = table !== 'shops'
            && options.inErrorOver != null
            && query.ids.length > options.inErrorOver
          if (amenityDown || tooManyIds) {
            return Promise.resolve({ data: null, error: { message: 'request failed' } }).then(resolve, reject)
          }
          return Promise.resolve(loadTable(table, shops, amenityRows, paymentRows, seatingRows, query)).then(resolve, reject)
        },
      })
      return builder
    },
  }
}

function loadTable(
  table: string,
  shops: ShopRow[],
  amenityRows: ShopAmenityResolutionRow[],
  paymentRows: ShopPaymentRow[],
  seatingRows: ShopSeatingRow[],
  query: { ids: string[]; from: number; to: number; limit: number | null },
): { data: unknown; error: unknown } {
  if (table === 'shops') {
    const rows = query.ids.length ? shops.filter((shop) => query.ids.includes(shop.id)) : shops
    if (query.limit != null) return { data: rows.slice(0, query.limit), error: null }
    return { data: rows.slice(query.from, query.to + 1), error: null }
  }
  if (table === 'shop_amenity_resolutions_public') {
    const rows = query.ids.length
      ? amenityRows.filter((row) => query.ids.includes(row.shop_id))
      : amenityRows
    return { data: rows.slice(query.from, query.to + 1), error: null }
  }
  if (table === 'shop_payment_public') {
    const rows = query.ids.length
      ? paymentRows.filter((row) => query.ids.includes(row.shop_id))
      : paymentRows
    return { data: rows.slice(query.from, query.to + 1), error: null }
  }
  if (table === 'shop_seating_public') {
    const rows = query.ids.length
      ? seatingRows.filter((row) => query.ids.includes(row.shop_id))
      : seatingRows
    return { data: rows.slice(query.from, query.to + 1), error: null }
  }
  return { data: [], error: null }
}

describe('nearest-first map fetch', () => {
  const origin = { lat: 14.65, lng: 121.03 }

  test('ranks points by distance, not by name, with a stable id tie-break', () => {
    const points = [
      { id: 'b', name: 'Starbucks', lat: 14.6501, lng: 121.03 },
      { id: 'a', name: 'Aroma', lat: 14.70, lng: 121.03 },
      { id: 'd', name: 'Tim Hortons', lat: 14.6502, lng: 121.03 },
      { id: 'c', name: 'Tim Hortons', lat: 14.6502, lng: 121.03 },
      { id: 'x', name: 'Broken', lat: Number.NaN, lng: 121.03 },
    ]
    expect(nearestShopPoints(points, origin, 3).map((point) => point.id)).toEqual(['b', 'c', 'd'])
    expect(nearestShopPoints(points, origin, 0)).toEqual([])
  })

  test('boundsOfPoints wraps every point with a small edge margin', () => {
    expect(boundsOfPoints([])).toBeNull()
    const box = boundsOfPoints([{ lat: 1, lng: 2 }, { lat: 3, lng: -4 }])!
    expect(box.south).toBeLessThan(1)
    expect(box.north).toBeGreaterThan(3)
    expect(box.west).toBeLessThan(-4)
    expect(box.east).toBeGreaterThan(2)
    expect(box.north - box.south).toBeCloseTo(2, 4)
  })

  test('keeps late-alphabet chains that a name-ordered cap would drop', async () => {
    resetApprovedShopSelectForTests()
    // 6 local "A" cafes far out, 2 chains named "Starbucks" right at the origin.
    const shops: ShopRow[] = [
      ...Array.from({ length: 6 }, (_, index) => ({
        ...shopRow(index + 1),
        name: `Aroma ${index}`,
        latitude: 14.65 + 0.01 * (index + 1),
        longitude: 121.03,
        is_chain: false,
      })),
      { ...shopRow(50), name: 'Starbucks', latitude: 14.6501, longitude: 121.03, is_chain: true },
      { ...shopRow(51), name: 'Starbucks', latitude: 14.6502, longitude: 121.03, is_chain: true },
    ]
    const cafes = await fetchNearestApprovedCafes(boundedCatalog(shops), '', {
      bounds: { south: 14, north: 15, west: 120, east: 122 },
      near: origin,
      limit: 4,
    })
    expect(cafes.map((cafe) => cafe.id)).toEqual([shopId(50), shopId(51), shopId(1), shopId(2)])
    expect(cafes.filter((cafe) => cafe.isChain === true)).toHaveLength(2)
    expect(cafes.filter((cafe) => cafe.isChain === false)).toHaveLength(2)
  })

  test('returns nothing for an empty box', async () => {
    const cafes = await fetchNearestApprovedCafes(boundedCatalog([]), '', {
      bounds: { south: 14, north: 15, west: 120, east: 122 },
      near: origin,
      limit: 80,
    })
    expect(cafes).toEqual([])
  })
})

/** Shops table that honours latitude/longitude gte/lte; sidecar tables are empty. */
function boundedCatalog(shops: ShopRow[]) {
  return {
    async rpc() {
      return { data: null, error: { message: 'rpc missing' } }
    },
    from(table: string) {
      const filters: Array<(shop: ShopRow) => boolean> = []
      let range: [number, number] = [0, POSTGREST_PAGE_SIZE - 1]
      const builder: Record<string, unknown> = {}
      const chain = () => builder
      const num = (shop: ShopRow, column: string) => Number((shop as unknown as Record<string, unknown>)[column])
      Object.assign(builder, {
        select: chain,
        eq: chain,
        or: chain,
        order: chain,
        in: chain,
        gte: (column: string, value: number) => {
          filters.push((shop) => num(shop, column) >= value)
          return builder
        },
        lte: (column: string, value: number) => {
          filters.push((shop) => num(shop, column) <= value)
          return builder
        },
        range: (from: number, to: number) => {
          range = [from, to]
          return builder
        },
        then(resolve: (value: { data: unknown[]; error: null }) => unknown) {
          if (table !== 'shops') return Promise.resolve(resolve({ data: [], error: null }))
          const rows = shops
            .filter((shop) => filters.every((keep) => keep(shop)))
            .slice(range[0], range[1] + 1)
          return Promise.resolve(resolve({ data: rows, error: null }))
        },
      })
      return builder
    },
  }
}
