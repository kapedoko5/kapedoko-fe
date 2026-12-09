import type { ActiveShopBadgeRow, ActiveShopVibeTagRow, CafeBadge, CafeVibeTag } from '../types/admin'
import type { Cafe, LatLng } from '../types/cafe'
import { cafeBadgeFromName } from './admin-badges'
import { cafeVibeTagFromName } from './admin-vibe-tags'
import type { GeoBounds } from './geography'
import { distanceMeters } from './geo'
import type {
  MarkerTier,
  ShopBusynessNowRow,
  ShopCheckinStatsRow,
  ShopMarkerTierRow,
  ShopPlacementRow,
  ShopReviewPublicRow,
  ShopReviewRow,
  ShopReviewStatsRow,
  ShopRow,
} from '../types/shop'
import { mapPublicReview, matchaInsightFromStats, statsFromPublicReviews } from './cafe-review'
import type { ShopAmenityResolutionRow } from './amenity-status'
import {
  mapShopToCafe,
  publicObjectUrl,
  withCafeBadges,
  withCafeBusyness,
  withCafeCheckIns,
  withCafeReviews,
  withCafeVibeTags,
} from './shop-mapper'
import { paymentFromRow, type CafePayment, type ShopPaymentRow } from './cafe-payment'
import { seatingFromRow, type ShopSeatingRow } from './cafe-seating'
import {
  amenityFilterSpec,
  amenityRowMatchesFilter,
  CAFE_FEED_PAGE_SIZE,
  isPopularReviewStats,
  POPULAR_RECOMMEND_PCT,
  POPULAR_REVIEW_MIN,
} from './cafe-feed'
import type { CafeFilterId } from './cafe-filters'
import { homeCarouselShopIds } from './admin-placements'

const APPROVED_SHOP_COLUMNS_CORE =
  'id,name,description,address,latitude,longitude,categories,hours,cover_photo_url,logo_object_key,contact_number,status,submitted_by,reviewed_by,reviewed_at,rejection_reason,created_at,updated_at'

const APPROVED_SHOP_GALLERY_COLUMNS = 'gallery_object_keys'
const APPROVED_SHOP_THEME_COLUMNS = 'theme_button_hex,theme_text_hex,theme_background_hex'
const APPROVED_SHOP_PRICE_COLUMNS = 'menu_price_php'
const APPROVED_SHOP_CHAIN_COLUMNS = 'is_chain'

export const APPROVED_SHOP_COLUMNS =
  `${APPROVED_SHOP_COLUMNS_CORE},${APPROVED_SHOP_PRICE_COLUMNS},${APPROVED_SHOP_GALLERY_COLUMNS},${APPROVED_SHOP_THEME_COLUMNS},${APPROVED_SHOP_CHAIN_COLUMNS}`

let includeGalleryColumns = true
let includeThemeColumns = true
let includeMenuPriceColumns = true
let includeChainColumns = true

function shopColumnSelect(): string {
  const extra = [
    includeMenuPriceColumns ? APPROVED_SHOP_PRICE_COLUMNS : '',
    includeGalleryColumns ? APPROVED_SHOP_GALLERY_COLUMNS : '',
    includeThemeColumns ? APPROVED_SHOP_THEME_COLUMNS : '',
    includeChainColumns ? APPROVED_SHOP_CHAIN_COLUMNS : '',
  ].filter(Boolean)
  return extra.length ? `${APPROVED_SHOP_COLUMNS_CORE},${extra.join(',')}` : APPROVED_SHOP_COLUMNS_CORE
}

function shopColumnErrorMessage(error: unknown): { message: string; code: string } {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : String(error ?? '')
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : ''
  return { message, code }
}

function isMissingColumn(error: unknown, column: string): boolean {
  const { message, code } = shopColumnErrorMessage(error)
  return new RegExp(column, 'i').test(message)
    && (/does not exist|schema cache/i.test(message) || code === '42703')
}

export function isMissingShopGalleryColumn(error: unknown): boolean {
  return isMissingColumn(error, 'gallery_object_keys')
}

export function isMissingMenuPriceColumn(error: unknown): boolean {
  return isMissingColumn(error, 'menu_price_php')
}

export function isMissingShopThemeColumn(error: unknown): boolean {
  return isMissingColumn(error, 'theme_button_hex|theme_text_hex|theme_background_hex')
}

/** Before db/20261210_shop_is_chain.sql every cafe reads as local. */
export function isMissingShopChainColumn(error: unknown): boolean {
  return isMissingColumn(error, 'is_chain')
}

export function resetApprovedShopSelectForTests(): void {
  includeGalleryColumns = true
  includeThemeColumns = true
  includeMenuPriceColumns = true
  includeChainColumns = true
}

function dropOptionalShopColumns(error: unknown): boolean {
  if (includeGalleryColumns && isMissingShopGalleryColumn(error)) {
    includeGalleryColumns = false
    return true
  }
  if (includeThemeColumns && isMissingShopThemeColumn(error)) {
    includeThemeColumns = false
    return true
  }
  if (includeMenuPriceColumns && isMissingMenuPriceColumn(error)) {
    includeMenuPriceColumns = false
    return true
  }
  if (includeChainColumns && isMissingShopChainColumn(error)) {
    includeChainColumns = false
    return true
  }
  return false
}

async function withShopGalleryFallback<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!dropOptionalShopColumns(error)) throw error
    return await withShopGalleryFallback(run)
  }
}

const SHOP_ID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

export function isShopId(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.length === 36 && SHOP_ID_RE.test(trimmed)
}

export function shopIdFromRoute(path: string, param?: unknown): string {
  const fromParam = typeof param === 'string'
    ? param
    : Array.isArray(param)
      ? String(param[0] || '')
      : ''
  if (isShopId(fromParam)) return fromParam.trim()
  const match = `${fromParam} ${path}`.match(SHOP_ID_RE)
  return match?.[0] ?? ''
}

export function resolveLiveShopId(
  fullPath: string,
  path: string,
  param?: unknown,
  extras: { ionPath?: string; href?: string } = {},
): string {
  return (
    shopIdFromRoute(fullPath, param)
    || shopIdFromRoute(path, param)
    || shopIdFromRoute(extras.ionPath || '', param)
    || shopIdFromRoute(extras.href || '', param)
  )
}

function firstRow<T>(data: T | T[] | null | undefined): T | null {
  if (Array.isArray(data)) return data[0] ?? null
  return data ?? null
}

function sanitizeSearch(query: string): string {
  return query.replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim()
}

export const SHOP_ID_CHUNK = 80
export const SHOP_ID_GET_CHUNK = 8
export const SHOP_ID_MIN_CHUNK = 1
export const POSTGREST_PAGE_SIZE = 1000
export const SIDECAR_RPC = 'shop_card_sidecars'
export const PICKER_SHOP_COLUMNS = 'id,name,address,status'

export type PickerShopRow = Pick<ShopRow, 'id' | 'name' | 'address' | 'status'>

const AMENITY_RESOLUTION_COLUMNS =
  'shop_id,amenity_key,availability,confidence,source_at,decided_count,yes_count,no_count,is_stale,needs_recheck,wifi_speed,wifi_time_limit,outlet_reliability'
const PAYMENT_COLUMNS = 'shop_id,accepts_qr,accepts_card,accepts_cash,source_at,source'
const SEATING_COLUMNS = 'shop_id,seating_capacity,source,source_at'

type PageResult<T> = { data: T[] | null; error: unknown }

export function chunkIds<T>(items: readonly T[], size = SHOP_ID_CHUNK): T[][] {
  const chunkSize = Math.max(1, size)
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize) as T[])
  }
  return chunks
}

export async function fetchPages<T>(
  loadPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = POSTGREST_PAGE_SIZE,
): Promise<T[]> {
  const size = Math.max(1, pageSize)
  const rows: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await loadPage(from, from + size - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < size) break
    from += size
  }
  return rows
}

export async function fetchByShopIds<T>(
  ids: string[],
  loadPage: (chunk: string[], from: number, to: number) => PromiseLike<PageResult<T>>,
  size = SHOP_ID_GET_CHUNK,
): Promise<T[]> {
  const rows: T[] = []
  for (const chunk of chunkIds(ids, size)) {
    rows.push(...await fetchShopIdChunk(chunk, loadPage))
  }
  return rows
}

/** GET ?shop_id=in.(…) 400s past a handful of uuids. Split until one id, which cards already load. */
async function fetchShopIdChunk<T>(
  chunk: string[],
  loadPage: (chunk: string[], from: number, to: number) => PromiseLike<PageResult<T>>,
): Promise<T[]> {
  try {
    return await fetchPages((from, to) => loadPage(chunk, from, to))
  } catch (err) {
    if (chunk.length <= SHOP_ID_MIN_CHUNK) throw err
    const rows: T[] = []
    for (const half of chunkIds(chunk, Math.ceil(chunk.length / 2))) {
      rows.push(...await fetchShopIdChunk(half, loadPage))
    }
    return rows
  }
}

export function groupAmenityRows(
  rows: ShopAmenityResolutionRow[],
): Map<string, ShopAmenityResolutionRow[]> {
  const grouped = new Map<string, ShopAmenityResolutionRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.shop_id) ?? []
    list.push(row)
    grouped.set(row.shop_id, list)
  }
  return grouped
}

type ShopClient = {
  from: (relation: string) => any
  rpc?: (fn: string, args: Record<string, unknown>) => PromiseLike<PageResult<unknown>>
}

interface ShopCardSidecarsPayload {
  amenities?: ShopAmenityResolutionRow[] | null
  payments?: ShopPaymentRow[] | null
  seating?: ShopSeatingRow[] | null
  stats?: ShopReviewStatsRow[] | null
  tiers?: ShopMarkerTierRow[] | null
  badges?: ActiveShopBadgeRow[] | null
  vibes?: ActiveShopVibeTagRow[] | null
}

export function parseSidecarPayload(data: unknown): ShopCardSidecarsPayload | null {
  if (data == null) return null
  try {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as ShopCardSidecarsPayload
  } catch {
    return null
  }
}

export interface CafeSidecars {
  statsById: Map<string, ShopReviewStatsRow>
  tierById: Map<string, MarkerTier>
  amenityById: Map<string, ShopAmenityResolutionRow[]>
  paymentById: Map<string, CafePayment>
  seatingById: Map<string, Cafe['seating']>
  badgesById: Map<string, ActiveShopBadgeRow[]>
  vibesById: Map<string, ActiveShopVibeTagRow[]>
  amenitiesLoaded: boolean
  paymentsLoaded: boolean
  seatingLoaded: boolean
}

export function sidecarsFromPayload(payload?: ShopCardSidecarsPayload | null): CafeSidecars {
  const paymentById = new Map<string, CafePayment>()
  for (const row of payload?.payments ?? []) {
    const payment = paymentFromRow(row)
    if (payment) paymentById.set(row.shop_id, payment)
  }
  const seatingById = new Map<string, Cafe['seating']>()
  for (const row of payload?.seating ?? []) {
    const seating = seatingFromRow(row)
    if (seating) seatingById.set(row.shop_id, seating)
  }
  return {
    statsById: new Map((payload?.stats ?? []).map((row) => [row.shop_id, row])),
    tierById: new Map(
      (payload?.tiers ?? []).map((row) => [row.shop_id, row.marker_tier as MarkerTier]),
    ),
    amenityById: groupAmenityRows(payload?.amenities ?? []),
    paymentById,
    seatingById,
    badgesById: groupBadgeRows(payload?.badges ?? []),
    vibesById: groupVibeRows(payload?.vibes ?? []),
    amenitiesLoaded: Array.isArray(payload?.amenities),
    paymentsLoaded: Array.isArray(payload?.payments),
    seatingLoaded: Array.isArray(payload?.seating),
  }
}

export function groupBadgeRows(rows: ActiveShopBadgeRow[]): Map<string, ActiveShopBadgeRow[]> {
  const grouped = new Map<string, ActiveShopBadgeRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.shop_id) ?? []
    list.push(row)
    grouped.set(row.shop_id, list)
  }
  return grouped
}

export function groupVibeRows(rows: ActiveShopVibeTagRow[]): Map<string, ActiveShopVibeTagRow[]> {
  const grouped = new Map<string, ActiveShopVibeTagRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.shop_id) ?? []
    list.push(row)
    grouped.set(row.shop_id, list)
  }
  return grouped
}

export function mergeSidecars(target: CafeSidecars, extra: CafeSidecars): CafeSidecars {
  for (const [id, row] of extra.statsById) target.statsById.set(id, row)
  for (const [id, row] of extra.tierById) target.tierById.set(id, row)
  for (const [id, rows] of extra.amenityById) {
    target.amenityById.set(id, [...(target.amenityById.get(id) ?? []), ...rows])
  }
  for (const [id, row] of extra.paymentById) target.paymentById.set(id, row)
  for (const [id, row] of extra.seatingById) target.seatingById.set(id, row)
  for (const [id, rows] of extra.badgesById) {
    target.badgesById.set(id, [...(target.badgesById.get(id) ?? []), ...rows])
  }
  for (const [id, rows] of extra.vibesById) {
    target.vibesById.set(id, [...(target.vibesById.get(id) ?? []), ...rows])
  }
  target.amenitiesLoaded = target.amenitiesLoaded || extra.amenitiesLoaded
  target.paymentsLoaded = target.paymentsLoaded || extra.paymentsLoaded
  target.seatingLoaded = target.seatingLoaded || extra.seatingLoaded
  return target
}

async function rowsOrNull<T>(rows: Promise<T[]>): Promise<T[] | null> {
  try {
    return await rows
  } catch {
    return null
  }
}

async function loadCafeSidecarsByIn(supabase: ShopClient, ids: string[]): Promise<CafeSidecars> {
  const unique = [...new Set(ids)]
  if (!unique.length) return sidecarsFromPayload()

  const [amenities, stats, tiers, payments, seating, badges, vibes] = await Promise.all([
    rowsOrNull(fetchByShopIds<ShopAmenityResolutionRow>(unique, (chunk, from, to) =>
      supabase
        .from('shop_amenity_resolutions_public')
        .select(AMENITY_RESOLUTION_COLUMNS)
        .in('shop_id', chunk)
        .range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ShopReviewStatsRow>(unique, (chunk, from, to) =>
      supabase.from('shop_review_stats').select('*').in('shop_id', chunk).range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ShopMarkerTierRow>(unique, (chunk, from, to) =>
      supabase.from('shop_marker_tiers').select('shop_id,marker_tier').in('shop_id', chunk).range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ShopPaymentRow>(unique, (chunk, from, to) =>
      supabase.from('shop_payment_public').select(PAYMENT_COLUMNS).in('shop_id', chunk).range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ShopSeatingRow>(unique, (chunk, from, to) =>
      supabase.from('shop_seating_public').select(SEATING_COLUMNS).in('shop_id', chunk).range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ActiveShopBadgeRow>(unique, (chunk, from, to) =>
      supabase.from('active_shop_badges').select('*').in('shop_id', chunk).range(from, to),
    )),
    rowsOrNull(fetchByShopIds<ActiveShopVibeTagRow>(unique, (chunk, from, to) =>
      supabase.from('active_shop_vibe_tags').select('*').in('shop_id', chunk).range(from, to),
    )),
  ])

  return sidecarsFromPayload({ amenities, stats, tiers, payments, seating, badges, vibes })
}

async function loadCafeSidecarsByRpc(supabase: ShopClient, ids: string[]): Promise<CafeSidecars | null> {
  if (typeof supabase.rpc !== 'function') return null
  let bundled = sidecarsFromPayload()
  for (const chunk of chunkIds(ids)) {
    const payload = await rpcSidecarPayload(supabase, chunk)
    if (!payload) return null
    bundled = mergeSidecars(bundled, sidecarsFromPayload(payload))
  }
  return bundled
}

async function rpcSidecarPayload(
  supabase: ShopClient,
  chunk: string[],
): Promise<ShopCardSidecarsPayload | null> {
  try {
    const { data, error } = await supabase.rpc!(SIDECAR_RPC, { p_shop_ids: chunk })
    if (error) return null
    return parseSidecarPayload(data)
  } catch {
    return null
  }
}

/**
 * RPC first (POST ids). GET in() of 8 if the RPC is missing. Never one giant in().
 * A sidecar that cannot load stays unloaded so cards fall back to review stats.
 */
export async function loadCafeSidecars(supabase: ShopClient, ids: string[]): Promise<CafeSidecars> {
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return sidecarsFromPayload()
  const fromRpc = await loadCafeSidecarsByRpc(supabase, unique)
  if (!fromRpc) return await loadCafeSidecarsByIn(supabase, unique)
  if (fromRpc.seatingLoaded) return fromRpc
  const viaIn = await loadCafeSidecarsByIn(supabase, unique)
  for (const [id, row] of viaIn.seatingById) fromRpc.seatingById.set(id, row)
  fromRpc.seatingLoaded = viaIn.seatingLoaded
  return fromRpc
}

export async function fetchAmenityRowsForShopIds(
  supabase: ShopClient,
  ids: string[],
): Promise<ShopAmenityResolutionRow[]> {
  const sidecars = await loadCafeSidecars(supabase, ids)
  return [...sidecars.amenityById.values()].flat()
}

function cafeVibeTagsFromRows(rows: ActiveShopVibeTagRow[] | undefined): CafeVibeTag[] {
  const seen = new Set<string>()
  const tags: CafeVibeTag[] = []
  for (const row of rows ?? []) {
    if (seen.has(row.tag_id)) continue
    seen.add(row.tag_id)
    tags.push(cafeVibeTagFromName({
      id: row.tag_id,
      slug: row.slug,
      label: row.label,
      lucide_icon: row.lucide_icon,
      color: row.color,
    }))
  }
  return tags
}

function cafeBadgesFromRows(
  rows: ActiveShopBadgeRow[] | undefined,
  publicBase: string,
): CafeBadge[] {
  const seen = new Set<string>()
  const badges: CafeBadge[] = []
  for (const row of rows ?? []) {
    if (seen.has(row.badge_id)) continue
    seen.add(row.badge_id)
    badges.push(cafeBadgeFromName({
      id: row.badge_id,
      slug: row.slug,
      label: row.label,
      color: row.color,
      lucide_icon: row.lucide_icon,
      iconUrl: publicObjectUrl(row.icon_object_key, publicBase),
    }))
  }
  return badges
}

function cafeFromApprovedShop(
  shop: ShopRow,
  publicBase: string,
  sidecars: CafeSidecars,
): Cafe {
  const cafe = mapShopToCafe(
    shop,
    sidecars.statsById.get(shop.id),
    publicBase,
    sidecars.tierById.get(shop.id) ?? 'standard',
    sidecars.amenitiesLoaded ? sidecars.amenityById.get(shop.id) ?? [] : undefined,
    sidecars.paymentById.get(shop.id) ?? null,
    sidecars.seatingById.get(shop.id) ?? null,
  )
  return withCafeVibeTags(
    withCafeBadges(cafe, cafeBadgesFromRows(sidecars.badgesById.get(shop.id), publicBase)),
    cafeVibeTagsFromRows(sidecars.vibesById.get(shop.id)),
  )
}

function approvedShopQuery(
  supabase: { from: (relation: string) => any },
  options: {
    bounds?: GeoBounds
    query?: string
    ids?: string[]
  } = {},
) {
  let request = supabase
    .from('shops')
    .select(shopColumnSelect())
    .eq('status', 'approved')

  if (options.ids) request = request.in('id', options.ids)
  if (options.bounds) {
    request = request
      .gte('latitude', options.bounds.south)
      .lte('latitude', options.bounds.north)
      .gte('longitude', options.bounds.west)
      .lte('longitude', options.bounds.east)
  }

  const term = options.query ? sanitizeSearch(options.query) : ''
  if (term) {
    request = request.or(`name.ilike.%${term}%,address.ilike.%${term}%`)
  }

  return request.order('name')
}

export async function fetchAdminShopRows(supabase: ShopClient): Promise<ShopRow[]> {
  return await fetchPages<ShopRow>((from, to) =>
    supabase
      .from('shops')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  )
}

/** Name and address only, paged past the PostgREST 1000-row cap. */
export async function fetchApprovedPickerRows(supabase: ShopClient): Promise<PickerShopRow[]> {
  const rows = await fetchPages<PickerShopRow>((from, to) =>
    supabase
      .from('shops')
      .select(PICKER_SHOP_COLUMNS)
      .eq('status', 'approved')
      .order('name')
      .order('id')
      .range(from, to),
  )
  return rows.filter((shop) => shop.status === 'approved')
}

export interface ApprovedShopLocation {
  id: string
  address: string
  latitude: number
  longitude: number
}

/** Address and coordinates only, paged past the PostgREST 1000-row cap. */
export async function fetchApprovedShopLocations(
  supabase: ShopClient,
): Promise<ApprovedShopLocation[]> {
  return fetchPages<ApprovedShopLocation>((from, to) =>
    supabase
      .from('shops')
      .select('id,address,latitude,longitude')
      .eq('status', 'approved')
      .order('id')
      .range(from, to),
  )
}

export async function fetchApprovedShopRows(
  supabase: ShopClient,
  options: {
    bounds?: GeoBounds
    query?: string
    limit?: number
  } = {},
): Promise<ShopRow[]> {
  const shops = await withShopGalleryFallback(async () => {
    if (options.limit) {
      const { data, error } = await approvedShopQuery(supabase, options).limit(options.limit)
      if (error) throw error
      return (data ?? []) as ShopRow[]
    }
    return await fetchPages<ShopRow>((from, to) =>
      approvedShopQuery(supabase, options).range(from, to),
    )
  })
  return shops.filter((shop) => shop.status === 'approved')
}

export function cafesFromApprovedShops(
  shops: ShopRow[],
  publicBase: string,
  sidecars: CafeSidecars = sidecarsFromPayload(),
): Cafe[] {
  return shops.map((shop) => cafeFromApprovedShop(shop, publicBase, sidecars))
}

export async function fetchApprovedCafes(
  supabase: ShopClient,
  publicBase: string,
  options: {
    bounds?: GeoBounds
    query?: string
    limit?: number
  } = {},
): Promise<Cafe[]> {
  const approved = await fetchApprovedShopRows(supabase, options)
  if (!approved.length) return []
  const sidecars = await loadCafeSidecars(supabase, approved.map((shop) => shop.id))
  return cafesFromApprovedShops(approved, publicBase, sidecars)
}

export interface ShopPoint {
  id: string
  name: string
  lat: number
  lng: number
}

/** One screen of approved shops. Does not walk the rest of the catalog. */
export async function fetchApprovedCafePage(
  supabase: ShopClient,
  publicBase: string,
  options: {
    offset?: number
    limit?: number
    bounds?: GeoBounds
    query?: string
  } = {},
): Promise<{ cafes: Cafe[]; hasMore: boolean }> {
  const limit = Math.max(1, options.limit ?? CAFE_FEED_PAGE_SIZE)
  const offset = Math.max(0, options.offset ?? 0)
  return await withShopGalleryFallback(async () => {
    const { data, error } = await approvedShopQuery(supabase, {
      bounds: options.bounds,
      query: options.query,
    })
      .order('id')
      .range(offset, offset + limit - 1)

    if (error) throw error
    const rows = (data ?? []) as ShopRow[]
    const shops = rows.filter((shop) => shop.status === 'approved')
    if (!shops.length) return { cafes: [], hasMore: false }
    const sidecars = await loadCafeSidecars(supabase, shops.map((shop) => shop.id))
    return {
      cafes: cafesFromApprovedShops(shops, publicBase, sidecars),
      hasMore: rows.length === limit,
    }
  })
}

/** Id and position only, inside a map box. Callers rank these before loading cards. */
export async function fetchApprovedShopPoints(
  supabase: ShopClient,
  bounds: GeoBounds,
): Promise<ShopPoint[]> {
  const rows = await fetchPages<{
    id: string
    name: string
    latitude: number | string
    longitude: number | string
  }>((from, to) =>
    supabase
      .from('shops')
      .select('id,name,latitude,longitude')
      .eq('status', 'approved')
      .gte('latitude', bounds.south)
      .lte('latitude', bounds.north)
      .gte('longitude', bounds.west)
      .lte('longitude', bounds.east)
      .order('id')
      .range(from, to),
  )
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    lat: Number(row.latitude),
    lng: Number(row.longitude),
  }))
}

/**
 * The `limit` points closest to `origin`, nearest first (ties on id, so the
 * pick is stable). Map fetches rank by distance instead of taking the first
 * rows by name: a name-ordered cap drops whole late-alphabet brands
 * (Starbucks, Tim Hortons) in dense areas until a smaller box refetches them.
 */
export function nearestShopPoints<T extends { id: string; lat: number; lng: number }>(
  points: readonly T[],
  origin: LatLng,
  limit: number,
): T[] {
  return points
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))
    .map((point) => ({ point, d: distanceMeters(origin, point) }))
    .sort((a, b) => a.d - b.d || (a.point.id < b.point.id ? -1 : a.point.id > b.point.id ? 1 : 0))
    .slice(0, Math.max(0, limit))
    .map((entry) => entry.point)
}

/** Smallest box holding every point, nudged out so edge points survive float rounding. */
export function boundsOfPoints(points: readonly { lat: number; lng: number }[]): GeoBounds | null {
  if (!points.length) return null
  const EDGE = 1e-6
  let south = Infinity
  let north = -Infinity
  let west = Infinity
  let east = -Infinity
  for (const point of points) {
    south = Math.min(south, point.lat)
    north = Math.max(north, point.lat)
    west = Math.min(west, point.lng)
    east = Math.max(east, point.lng)
  }
  return { south: south - EDGE, north: north + EDGE, west: west - EDGE, east: east + EDGE }
}

/**
 * Approved cafes inside `bounds`, capped at the `limit` nearest to `near`.
 * Ids and positions first (light), then full rows for the tight box around
 * the winners and sidecars for exactly those, so every kind of cafe in reach
 * (local or big chain) lands in one result.
 */
export async function fetchNearestApprovedCafes(
  supabase: ShopClient,
  publicBase: string,
  options: { bounds: GeoBounds; near: LatLng; limit: number },
): Promise<Cafe[]> {
  const points = await fetchApprovedShopPoints(supabase, options.bounds)
  const nearest = nearestShopPoints(points, options.near, options.limit)
  const box = boundsOfPoints(nearest)
  if (!box) return []
  const wanted = new Set(nearest.map((point) => point.id))

  const rows = await withShopGalleryFallback(() =>
    fetchPages<ShopRow>((from, to) =>
      approvedShopQuery(supabase, { bounds: box }).order('id').range(from, to),
    ),
  )
  const byId = new Map(
    rows
      .filter((shop) => shop.status === 'approved' && wanted.has(shop.id))
      .map((shop) => [shop.id, shop]),
  )
  const approved = nearest.flatMap((point) => {
    const shop = byId.get(point.id)
    return shop ? [shop] : []
  })
  if (!approved.length) return []
  const sidecars = await loadCafeSidecars(supabase, approved.map((shop) => shop.id))
  return cafesFromApprovedShops(approved, publicBase, sidecars)
}

export async function countApprovedShops(
  supabase: ShopClient,
  options: { query?: string } = {},
): Promise<number> {
  let request = supabase
    .from('shops')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'approved')

  const term = options.query ? sanitizeSearch(options.query) : ''
  if (term) request = request.or(`name.ilike.%${term}%,address.ilike.%${term}%`)

  const { count, error } = await request
  if (error) throw error
  return count ?? 0
}

/** Shop ids carrying at least one of the picked vibe tags. */
export async function fetchVibeShopIds(
  supabase: ShopClient,
  tagIds: string[],
): Promise<string[]> {
  if (!tagIds.length) return []
  const rows = await fetchPages<Pick<ActiveShopVibeTagRow, 'shop_id'>>((from, to) =>
    supabase
      .from('active_shop_vibe_tags')
      .select('shop_id')
      .in('tag_id', tagIds)
      .order('shop_id')
      .range(from, to),
  )
  return [...new Set(rows.map((row) => row.shop_id))]
}

export async function fetchFilterShopIds(
  supabase: ShopClient,
  filter: CafeFilterId,
): Promise<string[]> {
  if (filter === 'popular') {
    const rows = await fetchPages<Pick<ShopReviewStatsRow, 'shop_id' | 'total_reviews' | 'recommend_pct'>>((from, to) =>
      supabase
        .from('shop_review_stats')
        .select('shop_id,total_reviews,recommend_pct')
        .gte('total_reviews', POPULAR_REVIEW_MIN)
        .gte('recommend_pct', POPULAR_RECOMMEND_PCT)
        .order('recommend_pct', { ascending: false })
        .order('shop_id')
        .range(from, to),
    )
    return [...new Set(rows.filter((row) => isPopularReviewStats(row)).map((row) => row.shop_id))]
  }

  const spec = amenityFilterSpec(filter)
  if (!spec) return []

  const rows = await fetchPages<ShopAmenityResolutionRow>((from, to) => {
    let request = supabase
      .from('shop_amenity_resolutions_public')
      .select(AMENITY_RESOLUTION_COLUMNS)
      .eq('amenity_key', spec.key)
      .eq('availability', 'available')
      .in('confidence', ['team_verified', 'owner_verified', 'community_confirmed'])
      .order('shop_id')
      .range(from, to)
    if (spec.wifiSpeed) request = request.eq('wifi_speed', spec.wifiSpeed)
    if (spec.outletReliability) request = request.eq('outlet_reliability', spec.outletReliability)
    return request
  })

  return [...new Set(
    rows
      .filter((row) => amenityRowMatchesFilter(row, filter))
      .map((row) => row.shop_id),
  )]
}

export async function fetchPlacementCafes(
  supabase: ShopClient,
  publicBase: string,
  now = new Date(),
): Promise<Cafe[]> {
  const at = now.toISOString()
  const { data, error } = await supabase
    .from('shop_placements')
    .select('shop_id,kind,starts_at,ends_at,show_on_home')
    .eq('show_on_home', true)
    .lte('starts_at', at)
    .gt('ends_at', at)

  if (error) throw error
  const ids = homeCarouselShopIds((data ?? []) as ShopPlacementRow[], now)
  if (!ids.length) return []
  return fetchApprovedCafesByIds(supabase, publicBase, ids)
}

export async function fetchApprovedCafesByIds(
  supabase: ShopClient,
  publicBase: string,
  shopIds: string[],
): Promise<Cafe[]> {
  const ids = [...new Set(shopIds.filter((id) => isShopId(id)))]
  if (!ids.length) return []

  const found = await withShopGalleryFallback(() =>
    fetchByShopIds<ShopRow>(ids, (chunk, from, to) =>
      approvedShopQuery(supabase, { ids: chunk }).range(from, to),
    ),
  )
  const approved = found.filter((shop) => shop.status === 'approved')
  if (!approved.length) return []

  const sidecars = await loadCafeSidecars(supabase, approved.map((shop) => shop.id))
  const byId = new Map(
    approved.map((shop) => [shop.id, cafeFromApprovedShop(shop, publicBase, sidecars)]),
  )

  return ids.flatMap((id) => {
    const cafe = byId.get(id)
    return cafe ? [cafe] : []
  })
}

export async function fetchApprovedCafeById(
  supabase: { from: (relation: string) => any },
  publicBase: string,
  shopId: string,
): Promise<Cafe | null> {
  if (!isShopId(shopId)) return null

  const shop = await withShopGalleryFallback(async () => {
    const { data, error } = await supabase
      .from('shops')
      .select(shopColumnSelect())
      .eq('id', shopId)
      .eq('status', 'approved')
      .maybeSingle()
    if (error) throw error
    return data
  })
  if (!shop) return null

  const sidecars = await loadCafeSidecars(supabase, [shopId])
  const cafe = cafeFromApprovedShop(shop as ShopRow, publicBase, sidecars)
  const poster = await fetchLiveShopPoster(supabase, shopId, publicBase)
  return poster ? { ...cafe, poster } : cafe
}

export async function fetchLiveShopPoster(
  supabase: { from: (relation: string) => any },
  shopId: string,
  publicBase: string,
): Promise<string | null> {
  if (!isShopId(shopId)) return null
  try {
    const { data, error } = await supabase
      .from('live_shop_posters')
      .select('poster_object_key')
      .eq('shop_id', shopId)
      .maybeSingle()
    if (error || !data) return null
    return publicObjectUrl(
      (data as { poster_object_key?: string | null }).poster_object_key,
      publicBase,
    )
  } catch {
    return null
  }
}

export async function fetchPublicCafeReviews(
  supabase: { from: (relation: string) => any },
  shopId: string,
  limit = 20,
): Promise<Cafe['reviews']> {
  const rows = await fetchPublicCafeReviewRows(supabase, shopId, limit)
  return rows.map(mapPublicReview)
}

export async function fetchPublicCafeReviewRows(
  supabase: { from: (relation: string) => any },
  shopId: string,
  limit = 20,
): Promise<ShopReviewPublicRow[]> {
  if (!isShopId(shopId)) return []

  const fromView = await supabase
    .from('shop_reviews_public')
    .select('*')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (!fromView.error) {
    const viewRows = (fromView.data ?? []) as ShopReviewPublicRow[]
    if (viewRows.length) return viewRows
  }

  const fromTable = await supabase
    .from('reviews')
    .select('id, shop_id, created_at, updated_at, wifi_available, wifi_speed, wifi_time_limit, power_available, power_access, serves_matcha, noise, stay_fit, recommend, visit_again, comment')
    .eq('shop_id', shopId)
    .is('flagged_at', null)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (fromTable.error) return []
  return ((fromTable.data ?? []) as ShopReviewRow[]).map((row) => ({
    id: row.id,
    shop_id: row.shop_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author_name: 'KapéBean',
    wifi_available: row.wifi_available,
    wifi_speed: row.wifi_speed,
    wifi_time_limit: row.wifi_time_limit,
    power_available: row.power_available,
    power_access: row.power_access,
    serves_matcha: row.serves_matcha,
    noise: row.noise,
    stay_fit: row.stay_fit,
    recommend: row.recommend,
    visit_again: row.visit_again,
    comment: row.comment,
  }))
}

export async function fetchShopBusynessNow(
  supabase: { from: (relation: string) => any },
  shopId: string,
): Promise<ShopBusynessNowRow | null> {
  if (!isShopId(shopId)) return null

  const { data, error } = await supabase
    .from('shop_busyness_now')
    .select('*')
    .eq('shop_id', shopId)
    .limit(1)

  if (error) return null
  return firstRow(data as ShopBusynessNowRow[] | ShopBusynessNowRow | null)
}

export async function fetchShopCheckinStats(
  supabase: { from: (relation: string) => any },
  shopId: string,
): Promise<ShopCheckinStatsRow | null> {
  if (!isShopId(shopId)) return null

  const { data, error } = await supabase
    .from('shop_checkin_stats')
    .select('*')
    .eq('shop_id', shopId)
    .limit(1)

  if (error) return null
  return firstRow(data as ShopCheckinStatsRow[] | ShopCheckinStatsRow | null)
}

export async function hydrateCafeDetail(
  supabase: { from: (relation: string) => any },
  cafe: Cafe,
): Promise<Cafe> {
  const [rowsResult, busynessResult, checkInResult] = await Promise.allSettled([
    fetchPublicCafeReviewRows(supabase, cafe.id),
    fetchShopBusynessNow(supabase, cafe.id),
    fetchShopCheckinStats(supabase, cafe.id),
  ])
  const rows = rowsResult.status === 'fulfilled' ? rowsResult.value : []
  const derived = statsFromPublicReviews(rows)
  const reviewed: Cafe = {
    ...withCafeReviews(cafe, rows.map(mapPublicReview)),
    wifiInsight: cafe.wifiInsight,
    plugInsight: cafe.plugInsight,
    matchaInsight: cafe.matchaInsight ?? matchaInsightFromStats(derived),
  }
  const busyness = busynessResult.status === 'fulfilled' ? busynessResult.value : null
  const checkIns = checkInResult.status === 'fulfilled' ? checkInResult.value : null
  return withCafeCheckIns(withCafeBusyness(reviewed, busyness), checkIns)
}

export async function fetchOwnShopReview(
  supabase: { from: (relation: string) => any },
  shopId: string,
  userId: string,
): Promise<ShopReviewRow | null> {
  if (!isShopId(shopId) || !isShopId(userId)) return null

  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('shop_id', shopId)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  return (data ?? null) as ShopReviewRow | null
}
