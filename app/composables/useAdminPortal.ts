import type {
  AdCampaignRow,
  AdDestinationKind,
  AdminDashboardCounts,
  AdminUserRow,
  AdminUsersResponse,
  BadgeAwardRow,
  BadgeAwardShopRow,
  BadgeLucideId,
  BadgeNameRow,
  ShopVibeTagRow,
  VibeTagLucideId,
  VibeTagNameRow,
} from '~/types/admin'
import { isBadgeAwardActive } from '~/utils/admin-badges'
import type { EventRow } from '~/types/event'
import { isEventDisplayActive } from '~/utils/events'
import type { ContentReportRow, MarkerTier, ProfileRole, ProfileRow, ShopCheckinTotalsRow, ShopClaimRow, ShopPlacementRow, ShopRow, ShopStatus, WeeklyHours } from '~/types/shop'
import { authUserId } from '~/utils/auth'
import { adminLogoPayload } from '~/utils/admin-logos'
import {
  missingAdminCafeMediaSqlCopy,
  missingDeleteAdminShopCopy,
  missingMenuPriceSqlCopy,
  parseDeletedAdminShop,
  uniqueDeletableAdminObjectKeys,
} from '~/utils/admin-shop'
import { missingAdDestinationSqlCopy } from '~/utils/admin-ads'
import { bulkChainPartialCopy, chunkShopIds, missingShopChainSqlCopy, shopChainErrorFallback } from '~/utils/admin-shop-chain'
import { assignedVibeTagIdsForPrice, vibeIdsWithoutBudgetFriendly, vibeTagLabelTaken, vibeTagWriteError } from '~/utils/admin-vibe-tags'
import { missingPartnershipSqlCopy } from '~/utils/admin-placements'
import { placementFeaturesPayload } from '~/utils/placement-features'
import { missingCafeThemeSqlCopy } from '~/utils/cafe-theme'
import type { ShopPosterRow } from '~/utils/owner-ads'
import { fetchAdminShopRows } from '~/utils/approved-shops'
import { chunkImportDrafts, pendingImportDrafts } from '~/utils/cafe-csv-import'
import { isValidWeeklyHours } from '~/utils/hours'
import { effectiveMarkerTier } from '~/utils/marker-tier'
import { parseProfileRole } from '~/utils/profile-role'
import { edgeFunctionErrorMessage, mapAdminSearchUser, missingAdminSearchSqlCopy, type AdminSearchUserRow } from '~/utils/admin-users'
import { withReportedReviewText, type ReportedReviewSource } from '~/utils/moderation'
import { uploadPresignedImage } from '~/utils/presign-upload'

type AdminDatabase = {
  public: {
    Tables: Record<string, {
      Row: ShopRow & ProfileRow & ContentReportRow & ShopPlacementRow & ShopClaimRow & AdCampaignRow
      Insert: Record<string, unknown>
      Update: Record<string, unknown>
      Relationships: []
    }>
    Views: Record<string, {
      Row: Record<string, unknown>
      Relationships: []
    }>
    Functions: Record<string, {
      Args: Record<string, unknown>
      Returns: unknown
    }>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export async function requireAdminUserId(): Promise<string> {
  const supabase = useSupabaseClient<AdminDatabase>()
  const user = useSupabaseUser()
  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user?.id ?? authUserId(user.value)
  if (!userId) throw new Error('Sign in as an admin.')
  return userId
}

export async function uploadAdminAsset(file: File, purpose: 'shop-logo' | 'shop-photo' | 'shop-poster' | 'ad-banner' | 'event-image' | 'badge-icon'): Promise<string> {
  return uploadPresignedImage(file, purpose)
}

export async function deleteAdminAssets(objectKeys: string[]): Promise<void> {
  const keys = uniqueDeletableAdminObjectKeys(objectKeys)
  if (keys.length === 0) return
  const supabase = useSupabaseClient<AdminDatabase>()
  await supabase.functions.invoke('presign-upload', {
    body: { action: 'delete-objects', objectKeys: keys },
  }).catch(() => undefined)
}

export function useAdminData() {
  const supabase = useSupabaseClient<AdminDatabase>()
  const shops = useState<ShopRow[]>('kd-admin-shops', () => [])
  const placements = useState<ShopPlacementRow[]>('kd-admin-placements', () => [])
  const reports = useState<ContentReportRow[]>('kd-admin-reports', () => [])
  const ads = useState<AdCampaignRow[]>('kd-admin-ads', () => [])
  const events = useState<EventRow[]>('kd-admin-events', () => [])
  const badgeNames = useState<BadgeNameRow[]>('kd-admin-badge-names', () => [])
  const badgeAwards = useState<BadgeAwardRow[]>('kd-admin-badge-awards', () => [])
  const badgeAwardShops = useState<BadgeAwardShopRow[]>('kd-admin-badge-award-shops', () => [])
  const vibeTagNames = useState<VibeTagNameRow[]>('kd-admin-vibe-tag-names', () => [])
  const shopVibeTags = useState<ShopVibeTagRow[]>('kd-admin-shop-vibe-tags', () => [])
  const claims = useState<ShopClaimRow[]>('kd-admin-claims', () => [])
  const checkIns30d = useState('kd-admin-checkins-30d', () => 0)
  const status = useState<'idle' | 'loading' | 'ready' | 'forbidden' | 'error'>('kd-admin-status', () => 'idle')
  const loadSeq = useState('kd-admin-load-seq', () => 0)
  const error = ref('')
  const savingId = useState<string | null>('kd-admin-saving-id', () => null)
  const priceMarks = useCafePriceMarks()

  const putShop = (row: ShopRow, at: 'start' | 'inline' = 'inline') => {
    loadSeq.value += 1
    const exists = shops.value.some((item) => item.id === row.id)
    if (!exists) {
      shops.value = at === 'start' ? [row, ...shops.value] : [...shops.value, row]
      return
    }
    shops.value = shops.value.map((item) => (item.id === row.id ? row : item))
  }

  const dropShop = (shopId: string) => {
    loadSeq.value += 1
    shops.value = shops.value.filter((item) => item.id !== shopId)
    placements.value = placements.value.filter((row) => row.shop_id !== shopId)
    ads.value = ads.value.filter((row) => row.shop_id !== shopId)
    claims.value = claims.value.filter((row) => row.shop_id !== shopId)
    reports.value = reports.value.filter((row) => row.shop_id !== shopId)
    dropLiveBadgeAwardShop(shopId)
    shopVibeTags.value = shopVibeTags.value.filter((row) => row.shop_id !== shopId)
  }

  const dropLiveBadgeAwardShop = (shopId: string) => {
    const now = new Date().toISOString()
    const liveAwardIds = new Set(
      badgeAwards.value
        .filter((row) => row.enabled && !row.cancelled_at && row.starts_at <= now && row.ends_at > now)
        .map((row) => row.id),
    )
    badgeAwardShops.value = badgeAwardShops.value.filter(
      (row) => !(row.shop_id === shopId && liveAwardIds.has(row.award_id)),
    )
  }

  const placementsByShop = computed(() => {
    const grouped = new Map<string, ShopPlacementRow[]>()
    for (const row of placements.value) {
      const list = grouped.get(row.shop_id) ?? []
      list.push(row)
      grouped.set(row.shop_id, list)
    }
    return grouped
  })

  const counts = computed<AdminDashboardCounts>(() => {
    const now = Date.now()
    return {
      pending: shops.value.filter((shop) => shop.status === 'pending').length,
      approved: shops.value.filter((shop) => shop.status === 'approved').length,
      rejected: shops.value.filter((shop) => shop.status === 'rejected').length,
      hidden: shops.value.filter((shop) => shop.status === 'hidden').length,
      pendingClaims: claims.value.filter((claim) => claim.status === 'pending').length,
      openReports: reports.value.filter((report) => report.status === 'open').length,
      activePlacements: placements.value.filter((row) => new Date(row.starts_at).getTime() <= now && new Date(row.ends_at).getTime() > now).length,
      activeAds: ads.value.filter((row) => row.enabled && !row.cancelled_at && new Date(row.starts_at).getTime() <= now && new Date(row.ends_at).getTime() > now).length,
      activeEvents: events.value.filter((row) => isEventDisplayActive(row)).length,
      activeBadges: badgeAwards.value.filter((row) => isBadgeAwardActive(row)).length,
      users: 0,
      checkIns30d: checkIns30d.value,
    }
  })

  const loadPlacements = async () => {
    const { data, error: placementError } = await supabase
      .from('shop_placements')
      .select('*')
      .order('starts_at', { ascending: false })
    if (placementError) throw placementError
    placements.value = (data ?? []) as ShopPlacementRow[]
  }

  const loadReports = async () => {
    const { data, error: reportError } = await supabase
      .from('content_reports')
      .select('*')
      .order('created_at', { ascending: false })
    if (reportError) {
      reports.value = []
      return
    }
    const rows = (data ?? []) as ContentReportRow[]
    const reviewIds = [...new Set(rows.flatMap((row) => row.review_id ? [row.review_id] : []))]
    let reviewRows: ReportedReviewSource[] = []
    if (reviewIds.length > 0) {
      const { data: reviewData, error: reviewError } = await supabase
        .from('reviews')
        .select('id, comment, wifi_available, wifi_speed, power_available, power_access, recommend')
        .in('id', reviewIds)
      if (!reviewError) reviewRows = (reviewData ?? []) as ReportedReviewSource[]
    }
    reports.value = withReportedReviewText(rows, reviewRows)
  }

  const loadAds = async () => {
    const { data, error: adsError } = await supabase
      .from('ad_campaigns')
      .select('*')
      .order('starts_at', { ascending: false })
    if (adsError) {
      ads.value = []
      return
    }
    ads.value = (data ?? []) as AdCampaignRow[]
  }

  const loadEvents = async () => {
    const { data, error: eventsError } = await supabase
      .from('events')
      .select('*')
      .order('display_starts_at', { ascending: false })
    if (eventsError) {
      events.value = []
      return
    }
    events.value = (data ?? []) as EventRow[]
  }

  const loadBadgeCatalog = async () => {
    const [names, awards, shops] = await Promise.all([
      supabase.from('badge_names').select('*').order('label', { ascending: true }),
      supabase.from('badge_awards').select('*').order('starts_at', { ascending: false }),
      supabase.from('badge_award_shops').select('*'),
    ])
    if (names.error) {
      badgeNames.value = []
    } else {
      badgeNames.value = (names.data ?? []) as BadgeNameRow[]
    }
    if (awards.error) {
      badgeAwards.value = []
    } else {
      badgeAwards.value = (awards.data ?? []) as BadgeAwardRow[]
    }
    if (shops.error) {
      badgeAwardShops.value = []
    } else {
      badgeAwardShops.value = (shops.data ?? []) as BadgeAwardShopRow[]
    }
  }

  const loadVibeTags = async () => {
    const [names, assigned] = await Promise.all([
      supabase.from('vibe_tag_names').select('*').order('label', { ascending: true }),
      supabase.from('shop_vibe_tags').select('*'),
    ])
    if (names.error) {
      vibeTagNames.value = []
    } else {
      vibeTagNames.value = (names.data ?? []) as VibeTagNameRow[]
    }
    if (assigned.error) {
      shopVibeTags.value = []
    } else {
      shopVibeTags.value = (assigned.data ?? []) as ShopVibeTagRow[]
    }
  }

  const putShopVibeTags = (shopId: string, enabledIds: string[], menuPricePhp: number | null = null) => {
    const hidden = shopVibeTags.value.filter((row) => {
      if (row.shop_id !== shopId) return false
      const name = vibeTagNames.value.find((item) => item.id === row.tag_id)
      return Boolean(name && !name.enabled && name.slug !== 'budget-friendly')
    })
    shopVibeTags.value = [
      ...shopVibeTags.value.filter((row) => row.shop_id !== shopId),
      ...hidden,
      ...assignedVibeTagIdsForPrice(enabledIds, vibeTagNames.value, menuPricePhp, priceMarks.marks.value).map((tag_id) => ({ shop_id: shopId, tag_id })),
    ]
  }

  const putBadgeAward = (row: BadgeAwardRow, shopIds: string[]) => {
    const exists = badgeAwards.value.some((item) => item.id === row.id)
    badgeAwards.value = exists
      ? badgeAwards.value.map((item) => (item.id === row.id ? row : item))
      : [row, ...badgeAwards.value]
    badgeAwardShops.value = [
      ...badgeAwardShops.value.filter((item) => item.award_id !== row.id),
      ...shopIds.map((shop_id) => ({ award_id: row.id, shop_id })),
    ]
  }

  const loadClaims = async () => {
    const { data, error: claimsError } = await supabase
      .from('shop_claims')
      .select('*')
      .order('created_at', { ascending: false })
    if (claimsError) {
      claims.value = []
      return
    }
    claims.value = (data ?? []) as ShopClaimRow[]
  }

  const loadCheckIns = async () => {
    const { data, error: checkInError } = await supabase
      .from('shop_checkin_totals')
      .select('checkins_30d')
      .limit(1)
    if (checkInError) {
      checkIns30d.value = 0
      return
    }
    const row = Array.isArray(data) ? data[0] : data
    const count = (row as ShopCheckinTotalsRow | null)?.checkins_30d
    checkIns30d.value = typeof count === 'number' && Number.isFinite(count) ? count : 0
  }

  const loadShops = async (seq: number) => {
    const rows = await fetchAdminShopRows(supabase)
    if (seq !== loadSeq.value) return false
    shops.value = rows
    return true
  }

  const load = async (opts?: { silent?: boolean }) => {
    const seq = loadSeq.value + 1
    loadSeq.value = seq
    const keep = Boolean(opts?.silent) && status.value === 'ready'
    if (!keep) {
      status.value = 'loading'
      error.value = ''
    }
    try {
      const userId = await requireAdminUserId()
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle()
      if (profileError || profile?.role !== 'admin') {
        if (seq !== loadSeq.value) return
        status.value = 'forbidden'
        return
      }
      const applied = await loadShops(seq)
      if (!applied) return
      if (!keep) await Promise.all([loadPlacements(), loadReports(), loadAds(), loadEvents(), loadBadgeCatalog(), loadVibeTags(), loadClaims(), loadCheckIns(), priceMarks.load()])
      if (seq !== loadSeq.value) return
      status.value = 'ready'
    } catch (err) {
      if (seq !== loadSeq.value) return
      if (keep) return
      status.value = 'error'
      error.value = err instanceof Error ? err.message : 'Could not load the admin portal.'
    }
  }

  const fetchShop = async (shopId: string): Promise<ShopRow | null> => {
    const { data, error: shopError } = await supabase
      .from('shops')
      .select('*')
      .eq('id', shopId)
      .maybeSingle()
    if (shopError) throw shopError
    const row = (data ?? shops.value.find((item) => item.id === shopId) ?? null) as ShopRow | null
    if (row) putShop(row, 'start')
    return row
  }

  const markerTierFor = (shopId: string): MarkerTier =>
    effectiveMarkerTier(placementsByShop.value.get(shopId) ?? [])

  const applyShopStatus = async (
    shop: ShopRow,
    next: ShopStatus,
    rejectionReason = '',
  ) => {
    const { data, error: rpcError } = await supabase.rpc('moderate_admin_shop', {
      p_shop_id: shop.id,
      p_status: next,
      p_rejection_reason: next === 'rejected' ? rejectionReason : null,
    })
    const rpcRow = Array.isArray(data) ? data[0] : data
    let updated = rpcRow as ShopRow | null
    if (rpcError || !updated) {
      const reviewerId = await requireAdminUserId()
      const now = new Date().toISOString()
      const { data: row, error: updateError } = await supabase
        .from('shops')
        .update({
          status: next,
          rejection_reason: next === 'rejected' ? rejectionReason.trim() || 'Does not meet listing standards' : null,
          reviewed_by: next === 'approved' || next === 'rejected'
            ? reviewerId
            : next === 'hidden'
              ? shop.reviewed_by
              : null,
          reviewed_at: next === 'approved' || next === 'rejected'
            ? now
            : next === 'hidden'
              ? shop.reviewed_at
              : null,
        })
        .eq('id', shop.id)
        .select()
        .single()
      if (updateError || !row) {
        throw new Error(rpcError?.message || updateError?.message || 'Could not update this cafe.')
      }
      updated = row as ShopRow
    }
    return updated
  }

  const applyModerationSideEffects = (
    shopId: string,
    next: ShopStatus,
  ) => {
    if (next === 'approved') return
    const now = new Date().toISOString()
    placements.value = placements.value.map((row) =>
      row.shop_id === shopId && row.ends_at > now ? { ...row, ends_at: now } : row,
    )
    ads.value = ads.value.map((row) =>
      row.shop_id === shopId && !row.cancelled_at
        ? { ...row, cancelled_at: now, enabled: false, ends_at: row.ends_at > now ? now : row.ends_at }
        : row,
    )
    dropLiveBadgeAwardShop(shopId)
  }

  const moderate = async (
    shop: ShopRow,
    next: ShopStatus,
    rejectionReason = '',
  ) => {
    savingId.value = shop.id
    error.value = ''
    try {
      const updated = await applyShopStatus(shop, next, rejectionReason)
      putShop(updated)
      applyModerationSideEffects(shop.id, next)
      return updated
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not update this cafe.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const moderateMany = async (
    queue: ShopRow[],
    next: Extract<ShopStatus, 'approved' | 'rejected'>,
    rejectionReason = '',
    onProgress?: (done: number, total: number) => void,
  ) => {
    if (queue.length === 0) throw new Error('There are no pending cafes to stamp.')
    savingId.value = 'bulk'
    error.value = ''
    const done: ShopRow[] = []
    const failed: string[] = []
    try {
      const chunkSize = 4
      for (let i = 0; i < queue.length; i += chunkSize) {
        const chunk = queue.slice(i, i + chunkSize)
        const results = await Promise.allSettled(
          chunk.map((shop) => applyShopStatus(shop, next, rejectionReason)),
        )
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') done.push(result.value)
          else failed.push(chunk[index]?.name || 'a cafe')
        })
        onProgress?.(done.length + failed.length, queue.length)
      }
      const byId = new Map(done.map((row) => [row.id, row]))
      loadSeq.value += 1
      shops.value = shops.value.map((item) => byId.get(item.id) ?? item)
      for (const row of done) applyModerationSideEffects(row.id, next)
      if (failed.length > 0) {
        const verb = next === 'approved' ? 'Approved' : 'Rejected'
        const names = failed.slice(0, 3).join(', ')
        throw new Error(`${verb} ${done.length} of ${queue.length}. Could not update ${names}${failed.length > 3 ? '…' : ''}.`)
      }
      return done
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not update these cafes.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const savePlacement = async (
    shop: ShopRow,
    kind: 'standard' | 'partner' | 'sponsored',
    startsAt: string,
    endsAt: string,
    showOnHome = false,
    features: Record<string, boolean> | null = null,
  ) => {
    if (shop.status !== 'approved') throw new Error('Approve the cafe before setting a map pin.')
    savingId.value = shop.id
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('save_shop_placement', {
        p_shop_id: shop.id,
        p_kind: kind,
        p_starts_at: kind === 'standard' ? null : new Date(startsAt).toISOString(),
        p_ends_at: kind === 'standard' ? null : new Date(endsAt).toISOString(),
        p_show_on_home: kind === 'standard' ? false : (features?.home_carousel ?? showOnHome),
        p_features: kind === 'standard' ? null : placementFeaturesPayload(features),
      })
      if (rpcError) throw new Error(rpcError.message)
      await loadPlacements()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save this map pin.'
      error.value = missingPartnershipSqlCopy(message) ?? message
      throw err instanceof Error ? new Error(error.value) : err
    } finally {
      savingId.value = null
    }
  }

  const reviewOwnerShopName = async (shopId: string, accept: boolean) => {
    savingId.value = shopId
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('review_owner_shop_name', {
        p_shop_id: shopId,
        p_accept: accept,
      })
      const updated = (Array.isArray(data) ? data[0] : data) as ShopRow | null
      if (rpcError || !updated) throw new Error(rpcError?.message || 'Could not review this name.')
      putShop(updated)
      return updated
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not review this name.'
      error.value = missingPartnershipSqlCopy(message) ?? message
      throw err instanceof Error ? new Error(error.value) : err
    } finally {
      savingId.value = null
    }
  }

  const endPlacement = async (placementId: string) => {
    savingId.value = placementId
    try {
      const { error: rpcError } = await supabase.rpc('end_shop_placement', { p_placement_id: placementId })
      if (rpcError) throw new Error(rpcError.message)
      await loadPlacements()
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not end this placement.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const createShop = async (input: {
    name: string
    address: string
    latitude: number
    longitude: number
    hours: WeeklyHours
    contact_number: string | null
    logoFile: File | null
    logoObjectKey?: string | null
    menu_price_php?: number | null
  }) => {
    const planned = adminLogoPayload({
      logoFile: input.logoFile,
      logoObjectKey: input.logoObjectKey ?? null,
    })
    let logoKey = planned.logoObjectKey
    if (planned.shouldUpload && input.logoFile) logoKey = await uploadAdminAsset(input.logoFile, 'shop-logo')
    const { data, error: rpcError } = await supabase.rpc('create_admin_shop', {
      p_name: input.name,
      p_address: input.address,
      p_latitude: input.latitude,
      p_longitude: input.longitude,
      p_hours: input.hours,
      p_contact_number: input.contact_number,
      p_logo_object_key: logoKey,
      p_menu_price_php: input.menu_price_php ?? null,
    })
    if (rpcError || !data) {
      throw new Error(
        missingMenuPriceSqlCopy(rpcError?.message || '')
        || rpcError?.message
        || 'Could not create this cafe.',
      )
    }
    const created = (Array.isArray(data) ? data[0] : data) as ShopRow
    putShop(created, 'start')
    return created
  }

  const importShops = async (drafts: {
    name: string
    address: string
    latitude: number
    longitude: number
    hours: WeeklyHours
    contact_number: string | null
  }[]) => {
    if (drafts.length === 0) throw new Error('Confirm at least one cafe before importing.')
    const queued = pendingImportDrafts(drafts, shops.value)
    if (queued.length === 0) throw new Error('Those cafes are already listed.')

    const created: ShopRow[] = []
    try {
      for (const chunk of chunkImportDrafts(queued)) {
        const { data, error: rpcError } = await supabase.rpc('import_admin_shops', {
          p_shops: chunk,
        })
        if (rpcError) {
          const message = rpcError.message || 'Could not import these cafes.'
          if (/schema cache|does not exist|import_admin_shops/i.test(message)) {
            throw new Error('Apply db/20261008_admin_shop_csv_import.sql in the SQL editor, then try again.')
          }
          if (created.length > 0) {
            throw new Error(`Imported ${created.length} cafes, then stopped. ${message}`)
          }
          throw new Error(message)
        }
        const batch = (Array.isArray(data) ? data : data ? [data] : []) as ShopRow[]
        created.push(...batch)
      }
    } finally {
      if (created.length > 0) {
        loadSeq.value += 1
        const createdIds = new Set(created.map((row) => row.id))
        shops.value = [...created, ...shops.value.filter((item) => !createdIds.has(item.id))]
      }
    }
    if (created.length === 0) throw new Error('Could not import these cafes.')
    return created
  }

  const updateShop = async (
    shopId: string,
    input: {
      name: string
      address: string
      latitude: number
      longitude: number
      hours: WeeklyHours
      contact_number: string | null
      logoFile: File | null
      logoObjectKey: string | null
      galleryFiles?: File[]
      galleryObjectKeys?: string[]
      posterFile?: File | null
      vibeTagIds?: string[]
      menu_price_php: number | null
    },
  ) => {
    let logoKey = adminLogoPayload({
      logoFile: input.logoFile,
      logoObjectKey: input.logoObjectKey,
    }).logoObjectKey
    if (input.logoFile) logoKey = await uploadAdminAsset(input.logoFile, 'shop-logo')
    const extraKeys = input.galleryObjectKeys ? [...input.galleryObjectKeys] : null
    if (extraKeys) {
      for (const file of input.galleryFiles ?? []) {
        extraKeys.push(await uploadAdminAsset(file, 'shop-photo'))
      }
    }
    const payload: Record<string, unknown> = {
      p_shop_id: shopId,
      p_name: input.name,
      p_address: input.address,
      p_latitude: input.latitude,
      p_longitude: input.longitude,
      p_hours: input.hours,
      p_contact_number: input.contact_number,
      p_logo_object_key: logoKey,
      p_menu_price_php: input.menu_price_php,
    }
    if (extraKeys) payload.p_gallery_object_keys = extraKeys
    if (input.vibeTagIds) {
      payload.p_vibe_tag_ids = vibeIdsWithoutBudgetFriendly(input.vibeTagIds, vibeTagNames.value)
    }
    const { data, error: rpcError } = await supabase.rpc('update_admin_shop', payload)
    if (rpcError || !data) {
      throw new Error(
        missingMenuPriceSqlCopy(rpcError?.message || '')
        || missingAdminCafeMediaSqlCopy(rpcError?.message || '')
        || rpcError?.message
        || 'Could not save this cafe.',
      )
    }
    const updated = (Array.isArray(data) ? data[0] : data) as ShopRow
    putShop(updated)
    if (input.vibeTagIds) putShopVibeTags(shopId, input.vibeTagIds, input.menu_price_php)
    return updated
  }

  const fetchShopPoster = async (shopId: string): Promise<ShopPosterRow | null> => {
    try {
      const { data, error: posterError } = await supabase
        .from('shop_posters')
        .select('id, shop_id, poster_object_key, created_at')
        .eq('shop_id', shopId)
        .is('ended_at', null)
        .maybeSingle()
      if (posterError) return null
      return (data ?? null) as ShopPosterRow | null
    } catch {
      return null
    }
  }

  const publishShopPoster = async (shopId: string, file: File) => {
    const key = await uploadAdminAsset(file, 'shop-poster')
    const { data, error: rpcError } = await supabase.rpc('publish_admin_poster', {
      p_shop_id: shopId,
      p_poster_object_key: key,
    })
    if (rpcError || !data) {
      throw new Error(
        missingAdminCafeMediaSqlCopy(rpcError?.message || '')
        || rpcError?.message
        || 'Could not post this poster.',
      )
    }
    const posted = (Array.isArray(data) ? data[0] : data) as ShopPosterRow
    return posted
  }

  const endShopPoster = async (posterId: string) => {
    const { error: rpcError } = await supabase.rpc('end_admin_poster', {
      p_poster_id: posterId,
    })
    if (rpcError) {
      throw new Error(
        missingAdminCafeMediaSqlCopy(rpcError.message)
        || rpcError.message
        || 'Could not take down this poster.',
      )
    }
  }

  const mergeUpdatedShops = (updated: ShopRow[]) => {
    if (updated.length === 0) return
    const byId = new Map(updated.map((row) => [row.id, row]))
    shops.value = shops.value.map((item) => byId.get(item.id) ?? item)
  }

  const applyLogoWithShopWrite = async (shop: ShopRow, logoKey: string) => {
    const hours = shop.hours
    if (!hours || !isValidWeeklyHours(hours)) {
      throw new Error('Open this cafe and set hours before changing the logo.')
    }
    return await updateShop(shop.id, {
      name: shop.name,
      address: shop.address,
      latitude: shop.latitude,
      longitude: shop.longitude,
      hours,
      contact_number: shop.contact_number,
      logoFile: null,
      logoObjectKey: logoKey,
      menu_price_php: shop.menu_price_php ?? null,
    })
  }

  const updateShopLogos = async (
    targets: ShopRow[],
    input: { logoFile: File | null; logoObjectKey: string | null },
    onProgress?: (done: number, total: number) => void,
  ) => {
    const queue = [...new Map(targets.map((shop) => [shop.id, shop])).values()]
    if (queue.length === 0) {
      error.value = 'Tick at least one cafe.'
      throw new Error(error.value)
    }
    savingId.value = queue.length === 1 ? queue[0].id : 'logos'
    error.value = ''
    try {
      let logoKey = adminLogoPayload(input).logoObjectKey
      if (input.logoFile) logoKey = await uploadAdminAsset(input.logoFile, 'shop-logo')
      if (!logoKey) {
        throw new Error('Choose a logo to stamp.')
      }

      const { data, error: rpcError } = await supabase.rpc('apply_admin_shop_logos', {
        p_shop_ids: queue.map((shop) => shop.id),
        p_logo_object_key: logoKey,
      })
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as ShopRow[]
      if (!rpcError && rows.length > 0) {
        mergeUpdatedShops(rows)
        onProgress?.(rows.length, queue.length)
        return rows
      }
      const missingFn = rpcError && /schema cache|does not exist|apply_admin_shop_logos/i.test(rpcError.message)
      if (rpcError && !missingFn) {
        throw new Error(rpcError.message)
      }

      const done: ShopRow[] = []
      const failed: string[] = []
      const chunkSize = 4
      for (let i = 0; i < queue.length; i += chunkSize) {
        const chunk = queue.slice(i, i + chunkSize)
        const results = await Promise.allSettled(
          chunk.map((shop) => applyLogoWithShopWrite(shop, logoKey)),
        )
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') done.push(result.value)
          else failed.push(chunk[index]?.name || 'a cafe')
        })
        onProgress?.(done.length + failed.length, queue.length)
      }
      mergeUpdatedShops(done)
      if (failed.length > 0) {
        const names = failed.slice(0, 3).join(', ')
        throw new Error(`Stamped ${done.length} of ${queue.length}. Could not update ${names}${failed.length > 3 ? '…' : ''}.`)
      }
      return done
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not stamp this logo.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const applyShopTheme = async (
    shopIds: string[],
    buttonHex: string | null,
    textHex: string | null,
    backgroundHex: string | null,
  ) => {
    const ids = [...new Set(shopIds)]
    if (ids.length === 0) {
      error.value = 'Tick at least one cafe.'
      throw new Error(error.value)
    }
    savingId.value = ids.length === 1 ? ids[0]! : 'theme'
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('apply_admin_shop_theme', {
        p_shop_ids: ids,
        p_button_hex: buttonHex,
        p_text_hex: textHex,
        p_background_hex: backgroundHex,
      })
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as ShopRow[]
      if (rpcError || rows.length === 0) {
        throw new Error(
          missingCafeThemeSqlCopy(rpcError?.message || '')
          || rpcError?.message
          || 'Could not stamp this look.',
        )
      }
      mergeUpdatedShops(rows)
      return rows
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not stamp this look.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  /**
   * Big chain / local flag. Optimistic on the desk list; only is_chain is
   * merged back, so callers holding a form keyed on updated_at keep edits.
   */
  const setShopChain = async (shopIds: string[], isChain: boolean) => {
    const ids = [...new Set(shopIds)]
    if (ids.length === 0) throw new Error('Choose at least one cafe.')
    // Snapshot of the flag only, so a revert never undoes unrelated edits.
    const snapshot = new Map(shops.value.filter((item) => ids.includes(item.id)).map((item) => [item.id, item.is_chain]))
    const wanted = new Set(ids)
    shops.value = shops.value.map((item) => (wanted.has(item.id) ? { ...item, is_chain: isChain } : item))
    savingId.value = ids.length === 1 ? ids[0]! : 'chain'
    // The RPC takes 1-200 ids, so large picks go in sequential batches. A
    // failed batch and every batch after it are reverted; saved ones stay.
    const batches = chunkShopIds(ids)
    const done: { id: string; isChain: boolean }[] = []
    let saved = 0
    try {
      for (const batch of batches) {
        const { data, error: rpcError } = await supabase.rpc('admin_set_shop_chain', {
          p_shop_ids: batch,
          p_is_chain: isChain,
        })
        if (rpcError) {
          throw new Error(missingShopChainSqlCopy(rpcError.message || '') || rpcError.message || shopChainErrorFallback())
        }
        const rows = (Array.isArray(data) ? data : data ? [data] : []) as Pick<ShopRow, 'id' | 'is_chain'>[]
        const flags = new Map(rows.map((row) => [row.id, row.is_chain === true]))
        shops.value = shops.value.map((item) => (
          flags.has(item.id) ? { ...item, is_chain: flags.get(item.id) } : item
        ))
        for (const row of rows) done.push({ id: row.id, isChain: row.is_chain === true })
        saved += batch.length
        for (const id of batch) snapshot.delete(id)
      }
      return done
    } catch (err) {
      shops.value = shops.value.map((item) => (
        snapshot.has(item.id) ? { ...item, is_chain: snapshot.get(item.id) } : item
      ))
      if (saved > 0 && err instanceof Error) {
        throw new Error(bulkChainPartialCopy(err.message, saved, ids.length))
      }
      throw err
    } finally {
      savingId.value = null
    }
  }

  const updateShopLogo = async (
    shop: ShopRow,
    input: { logoFile: File | null; logoObjectKey: string | null },
  ) => {
    const [updated] = await updateShopLogos([shop], input)
    return updated
  }

  const deleteShop = async (shop: ShopRow) => {
    savingId.value = shop.id
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('delete_admin_shop', {
        p_shop_id: shop.id,
      })
      if (rpcError) {
        throw new Error(
          missingDeleteAdminShopCopy(rpcError.message)
          || rpcError.message
          || 'Could not delete this cafe.',
        )
      }
      const deleted = parseDeletedAdminShop(data) ?? { id: shop.id, name: shop.name, objectKeys: [] }
      dropShop(deleted.id)
      void deleteAdminAssets(deleted.objectKeys)
      return deleted
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not delete this cafe.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const resolveReport = async (reportId: string, outcome: 'hidden' | 'dismissed') => {
    savingId.value = reportId
    try {
      const { error: rpcError } = await supabase.rpc('moderate_report', {
        p_report_id: reportId,
        p_outcome: outcome,
      })
      if (rpcError) throw rpcError
      reports.value = reports.value.map((report) =>
        report.id === reportId ? { ...report, status: outcome } : report,
      )
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not update this report.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  const saveAd = async (payload: {
    id?: string
    destination_kind: AdDestinationKind
    shop_id: string | null
    destination_url: string | null
    bannerFile: File | null
    banner_object_key?: string | null
    starts_at: string
    ends_at: string
    label: string
    priority: number
    enabled: boolean
  }) => {
    let bannerKey = payload.banner_object_key ?? null
    if (payload.bannerFile) bannerKey = await uploadAdminAsset(payload.bannerFile, 'ad-banner')
    if (!bannerKey) throw new Error('Upload a banner image.')
    const cafeLinked = payload.destination_kind === 'cafe'
    const row = {
      shop_id: cafeLinked ? payload.shop_id : null,
      destination_kind: payload.destination_kind,
      destination_url: cafeLinked ? null : payload.destination_url,
      banner_object_key: bannerKey,
      starts_at: new Date(payload.starts_at).toISOString(),
      ends_at: new Date(payload.ends_at).toISOString(),
      label: payload.label.trim() || null,
      priority: payload.priority,
      enabled: payload.enabled,
      cancelled_at: payload.enabled ? null : new Date().toISOString(),
    }
    if (payload.id) {
      const { data, error: updateError } = await supabase.from('ad_campaigns').update(row).eq('id', payload.id).select().single()
      if (updateError || !data) {
        const message = updateError?.message || 'Could not save this ad.'
        throw new Error(missingAdDestinationSqlCopy(message) || message)
      }
      ads.value = ads.value.map((item) => (item.id === payload.id ? (data as AdCampaignRow) : item))
      return data as AdCampaignRow
    }
    const { data, error: insertError } = await supabase.from('ad_campaigns').insert(row).select().single()
    if (insertError || !data) {
      const message = insertError?.message || 'Could not save this ad.'
      throw new Error(missingAdDestinationSqlCopy(message) || message)
    }
    ads.value = [data as AdCampaignRow, ...ads.value]
    return data as AdCampaignRow
  }

  const saveEvent = async (payload: {
    id?: string
    name: string
    organizer_name: string
    organizer_contact_name: string
    organizer_contact_number: string
    description: string
    address: string
    latitude: number
    longitude: number
    event_starts_at: string
    event_ends_at: string
    display_starts_at: string
    display_ends_at: string
    posterFile: File | null
    poster_object_key?: string | null
    galleryFiles: File[]
    gallery_object_keys: string[]
    enabled: boolean
  }) => {
    let posterKey = payload.poster_object_key ?? null
    if (payload.posterFile) posterKey = await uploadAdminAsset(payload.posterFile, 'event-image')
    if (!posterKey) throw new Error('Upload a poster image.')
    const extraKeys = [...payload.gallery_object_keys]
    for (const file of payload.galleryFiles) {
      extraKeys.push(await uploadAdminAsset(file, 'event-image'))
    }
    const row = {
      name: payload.name.trim(),
      organizer_name: payload.organizer_name.trim(),
      organizer_contact_name: payload.organizer_contact_name.trim() || null,
      organizer_contact_number: payload.organizer_contact_number.trim() || null,
      description: payload.description.trim() || null,
      address: payload.address.trim(),
      latitude: payload.latitude,
      longitude: payload.longitude,
      event_starts_at: new Date(payload.event_starts_at).toISOString(),
      event_ends_at: new Date(payload.event_ends_at).toISOString(),
      display_starts_at: new Date(payload.display_starts_at).toISOString(),
      display_ends_at: new Date(payload.display_ends_at).toISOString(),
      poster_object_key: posterKey,
      gallery_object_keys: extraKeys,
      enabled: payload.enabled,
      cancelled_at: payload.enabled ? null : new Date().toISOString(),
    }
    if (payload.id) {
      const { data, error: updateError } = await supabase.from('events').update(row).eq('id', payload.id).select().single()
      if (updateError || !data) throw new Error(updateError?.message || 'Could not save this event.')
      events.value = events.value.map((item) => (item.id === payload.id ? (data as EventRow) : item))
      return data as EventRow
    }
    const { data, error: insertError } = await supabase.from('events').insert(row).select().single()
    if (insertError || !data) throw new Error(insertError?.message || 'Could not save this event.')
    events.value = [data as EventRow, ...events.value]
    return data as EventRow
  }

  const cancelEvent = async (id: string) => {
    const now = new Date().toISOString()
    const { data, error: updateError } = await supabase
      .from('events')
      .update({ enabled: false, cancelled_at: now })
      .eq('id', id)
      .select()
      .single()
    if (updateError || !data) throw new Error(updateError?.message || 'Could not end this event.')
    events.value = events.value.map((item) => (item.id === id ? (data as EventRow) : item))
  }

  const fetchEvent = async (eventId: string): Promise<EventRow | null> => {
    const { data, error: eventError } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle()
    if (eventError) throw eventError
    const row = (data ?? events.value.find((item) => item.id === eventId) ?? null) as EventRow | null
    if (row) {
      events.value = events.value.some((item) => item.id === row.id)
        ? events.value.map((item) => (item.id === row.id ? row : item))
        : [row, ...events.value]
    }
    return row
  }

  const saveBadgeName = async (payload: {
    id?: string
    label: string
    color: string
    lucide_icon: BadgeLucideId
    iconFile: File | null
    icon_object_key?: string | null
    clearIcon?: boolean
    enabled: boolean
  }) => {
    const previousKey = payload.id
      ? badgeNames.value.find((item) => item.id === payload.id)?.icon_object_key ?? null
      : null
    let iconKey = payload.clearIcon ? null : (payload.icon_object_key ?? previousKey)
    if (payload.iconFile) iconKey = await uploadAdminAsset(payload.iconFile, 'badge-icon')
    const row = {
      label: payload.label.trim(),
      color: payload.color,
      lucide_icon: payload.lucide_icon,
      icon_object_key: iconKey,
      enabled: payload.enabled,
    }
    let saved: BadgeNameRow
    if (payload.id) {
      const { data, error: updateError } = await supabase
        .from('badge_names')
        .update(row)
        .eq('id', payload.id)
        .select()
        .single()
      if (updateError || !data) throw new Error(updateError?.message || 'Could not save this badge.')
      saved = data as BadgeNameRow
      badgeNames.value = badgeNames.value.map((item) => (item.id === payload.id ? saved : item))
    } else {
      const { data, error: insertError } = await supabase.from('badge_names').insert(row).select().single()
      if (insertError || !data) throw new Error(insertError?.message || 'Could not save this badge.')
      saved = data as BadgeNameRow
      badgeNames.value = [saved, ...badgeNames.value].sort((a, b) => a.label.localeCompare(b.label))
    }
    if (previousKey && previousKey !== saved.icon_object_key) {
      await deleteAdminAssets([previousKey])
    }
    return saved
  }

  const fetchBadgeName = async (badgeId: string): Promise<BadgeNameRow | null> => {
    const { data, error: badgeError } = await supabase
      .from('badge_names')
      .select('*')
      .eq('id', badgeId)
      .maybeSingle()
    if (badgeError) throw badgeError
    const row = (data ?? badgeNames.value.find((item) => item.id === badgeId) ?? null) as BadgeNameRow | null
    if (row) {
      badgeNames.value = badgeNames.value.some((item) => item.id === row.id)
        ? badgeNames.value.map((item) => (item.id === row.id ? row : item))
        : [row, ...badgeNames.value].sort((a, b) => a.label.localeCompare(b.label))
    }
    return row
  }

  const disableBadgeName = async (id: string, enabled: boolean) => {
    const { data, error: updateError } = await supabase
      .from('badge_names')
      .update({ enabled })
      .eq('id', id)
      .select()
      .single()
    if (updateError || !data) throw new Error(updateError?.message || 'Could not update this badge.')
    const saved = data as BadgeNameRow
    badgeNames.value = badgeNames.value.map((item) => (item.id === id ? saved : item))
    return saved
  }

  const deleteBadgeName = async (row: BadgeNameRow) => {
    if (badgeAwards.value.some((award) => award.badge_id === row.id)) {
      throw new Error('End or wait out awards before deleting this badge.')
    }
    const { error: deleteError } = await supabase.from('badge_names').delete().eq('id', row.id)
    if (deleteError) throw new Error(deleteError.message || 'Could not delete this badge.')
    badgeNames.value = badgeNames.value.filter((item) => item.id !== row.id)
    if (row.icon_object_key) await deleteAdminAssets([row.icon_object_key])
  }

  const saveVibeTag = async (payload: {
    id?: string
    label: string
    lucide_icon: VibeTagLucideId
    color: string
    enabled: boolean
  }) => {
    const row = {
      label: payload.label.trim(),
      lucide_icon: payload.lucide_icon,
      color: payload.color,
      enabled: payload.enabled,
    }
    if (vibeTagLabelTaken(row.label, vibeTagNames.value, payload.id)) {
      throw new Error(vibeTagWriteError({ code: '23505' }, row.label))
    }
    let saved: VibeTagNameRow
    if (payload.id) {
      const { data, error: updateError } = await supabase
        .from('vibe_tag_names')
        .update(row)
        .eq('id', payload.id)
        .select()
        .single()
      if (updateError || !data) throw new Error(vibeTagWriteError(updateError, row.label))
      saved = data as VibeTagNameRow
      vibeTagNames.value = vibeTagNames.value.map((item) => (item.id === payload.id ? saved : item))
    } else {
      const { data, error: insertError } = await supabase.from('vibe_tag_names').insert(row).select().single()
      if (insertError || !data) throw new Error(vibeTagWriteError(insertError, row.label))
      saved = data as VibeTagNameRow
      vibeTagNames.value = [saved, ...vibeTagNames.value].sort((a, b) => a.label.localeCompare(b.label))
    }
    return saved
  }

  const fetchVibeTag = async (tagId: string): Promise<VibeTagNameRow | null> => {
    const { data, error: tagError } = await supabase
      .from('vibe_tag_names')
      .select('*')
      .eq('id', tagId)
      .maybeSingle()
    if (tagError) throw tagError
    const row = (data ?? vibeTagNames.value.find((item) => item.id === tagId) ?? null) as VibeTagNameRow | null
    if (row) {
      vibeTagNames.value = vibeTagNames.value.some((item) => item.id === row.id)
        ? vibeTagNames.value.map((item) => (item.id === row.id ? row : item))
        : [row, ...vibeTagNames.value].sort((a, b) => a.label.localeCompare(b.label))
    }
    return row
  }

  const disableVibeTag = async (id: string, enabled: boolean) => {
    const { data, error: updateError } = await supabase
      .from('vibe_tag_names')
      .update({ enabled })
      .eq('id', id)
      .select()
      .single()
    if (updateError || !data) throw new Error(vibeTagWriteError(updateError, '', 'Could not update this vibe tag.'))
    const saved = data as VibeTagNameRow
    vibeTagNames.value = vibeTagNames.value.map((item) => (item.id === id ? saved : item))
    return saved
  }

  const deleteVibeTag = async (row: VibeTagNameRow) => {
    if (shopVibeTags.value.some((item) => item.tag_id === row.id)) {
      throw new Error('Unassign this tag from every cafe before deleting it.')
    }
    const { error: deleteError } = await supabase.from('vibe_tag_names').delete().eq('id', row.id)
    if (deleteError) throw new Error(vibeTagWriteError(deleteError, '', 'Could not delete this vibe tag.'))
    vibeTagNames.value = vibeTagNames.value.filter((item) => item.id !== row.id)
  }

  const saveBadgeAward = async (payload: {
    id?: string
    badge_id: string
    starts_at: string
    ends_at: string
    shop_ids: string[]
  }) => {
    const { data, error: rpcError } = await supabase.rpc('save_badge_award', {
      p_id: payload.id ?? null,
      p_badge_id: payload.badge_id,
      p_starts_at: new Date(payload.starts_at).toISOString(),
      p_ends_at: new Date(payload.ends_at).toISOString(),
      p_shop_ids: payload.shop_ids,
    })
    const rpcRow = Array.isArray(data) ? data[0] : data
    if (rpcError || !rpcRow) throw new Error(rpcError?.message || 'Could not save this award.')
    const saved = rpcRow as BadgeAwardRow
    putBadgeAward(saved, payload.shop_ids)
    return saved
  }

  const endBadgeAward = async (id: string) => {
    const { data, error: rpcError } = await supabase.rpc('end_badge_award', { p_id: id })
    const rpcRow = Array.isArray(data) ? data[0] : data
    if (rpcError || !rpcRow) throw new Error(rpcError?.message || 'Could not end this award.')
    const saved = rpcRow as BadgeAwardRow
    badgeAwards.value = badgeAwards.value.map((item) => (item.id === id ? saved : item))
    return saved
  }

  const cancelAd = async (id: string) => {
    const now = new Date().toISOString()
    const { data, error: updateError } = await supabase
      .from('ad_campaigns')
      .update({ enabled: false, cancelled_at: now, ends_at: now })
      .eq('id', id)
      .select()
      .single()
    if (updateError || !data) throw new Error(updateError?.message || 'Could not end this ad.')
    ads.value = ads.value.map((item) => (item.id === id ? (data as AdCampaignRow) : item))
  }

  const reorderAds = async (ids: string[]) => {
    const total = ids.length
    const saved = await Promise.all(ids.map(async (id, index) => {
      const { data, error: updateError } = await supabase
        .from('ad_campaigns')
        .update({ priority: total - index })
        .eq('id', id)
        .select()
        .single()
      if (updateError || !data) throw new Error(updateError?.message || 'Could not reorder these ads.')
      return data as AdCampaignRow
    }))
    const byId = new Map(saved.map((row) => [row.id, row]))
    ads.value = ads.value.map((item) => byId.get(item.id) ?? item)
  }

  const moderateClaim = async (
    claim: ShopClaimRow,
    next: Extract<ShopClaimRow['status'], 'verified' | 'rejected'>,
    rejectionReason = '',
  ) => {
    savingId.value = claim.id
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('moderate_shop_claim', {
        p_claim_id: claim.id,
        p_status: next,
        p_rejection_reason: next === 'rejected' ? rejectionReason : null,
      })
      const rpcRow = Array.isArray(data) ? data[0] : data
      if (rpcError || !rpcRow) {
        throw new Error(rpcError?.message || 'Could not update this claim.')
      }
      const updated = rpcRow as ShopClaimRow
      claims.value = claims.value.map((item) => (item.id === claim.id ? updated : item))
      return updated
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not update this claim.'
      throw err
    } finally {
      savingId.value = null
    }
  }

  return {
    supabase,
    shops,
    placements,
    placementsByShop,
    reports,
    ads,
    events,
    badgeNames,
    badgeAwards,
    badgeAwardShops,
    vibeTagNames,
    shopVibeTags,
    claims,
    counts,
    status,
    error,
    savingId,
    load,
    fetchShop,
    fetchShopPoster,
    publishShopPoster,
    endShopPoster,
    loadPlacements,
    loadAds,
    loadEvents,
    loadBadgeCatalog,
    loadVibeTags,
    loadClaims,
    markerTierFor,
    moderate,
    moderateMany,
    savePlacement,
    reviewOwnerShopName,
    endPlacement,
    createShop,
    importShops,
    updateShop,
    updateShopLogo,
    updateShopLogos,
    applyShopTheme,
    setShopChain,
    deleteShop,
    resolveReport,
    saveAd,
    reorderAds,
    cancelAd,
    saveEvent,
    cancelEvent,
    fetchEvent,
    saveBadgeName,
    fetchBadgeName,
    disableBadgeName,
    deleteBadgeName,
    saveBadgeAward,
    endBadgeAward,
    saveVibeTag,
    fetchVibeTag,
    disableVibeTag,
    deleteVibeTag,
    moderateClaim,
  }
}

export function useAdminUsers() {
  const supabase = useSupabaseClient<AdminDatabase>()
  const users = ref<AdminUserRow[]>([])
  const total = ref(0)
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const error = ref('')
  const savingId = ref<string | null>(null)

  const loadFromProfiles = async (query = '', page = 1) => {
    const perPage = 20
    const from = (page - 1) * perPage
    const term = query.replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim()
    let request = supabase
      .from('profiles')
      .select('id, display_name, role, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, from + perPage - 1)
    if (term) request = request.ilike('display_name', `%${term}%`)
    const { data, error: profileError, count } = await request
    if (profileError) throw profileError
    const rows = (data ?? []) as Array<{ id: string; display_name: string | null; role: ProfileRole; created_at: string }>
    const ids = rows.map((row) => row.id)
    const shopCounts = new Map<string, number>()
    const reviewCounts = new Map<string, number>()
    if (ids.length) {
      const [{ data: shopRows }, { data: reviewRows }] = await Promise.all([
        supabase.from('shops').select('submitted_by').in('submitted_by', ids),
        supabase.from('reviews').select('user_id').in('user_id', ids),
      ])
      for (const row of shopRows ?? []) {
        const id = String((row as { submitted_by?: string }).submitted_by ?? '')
        if (id) shopCounts.set(id, (shopCounts.get(id) ?? 0) + 1)
      }
      for (const row of reviewRows ?? []) {
        const id = String((row as { user_id?: string }).user_id ?? '')
        if (id) reviewCounts.set(id, (reviewCounts.get(id) ?? 0) + 1)
      }
    }
    users.value = rows.map((row) => ({
      id: row.id,
      email: null,
      displayName: row.display_name,
      role: parseProfileRole(row.role),
      banned: false,
      createdAt: row.created_at,
      lastSignInAt: null,
      shopCount: shopCounts.get(row.id) ?? 0,
      reviewCount: reviewCounts.get(row.id) ?? 0,
    }))
    total.value = count ?? rows.length
  }

  const loadFromRpc = async (query = '', excludeIds: string[] = []) => {
    const { data, error: rpcError } = await supabase.rpc('admin_search_users', {
      p_query: query,
      p_limit: 20,
      p_exclude_ids: excludeIds,
    })
    if (rpcError) throw rpcError
    users.value = ((data ?? []) as AdminSearchUserRow[]).map(mapAdminSearchUser)
    total.value = users.value.length
  }

  const load = async (query = '', page = 1) => {
    status.value = 'loading'
    error.value = ''
    try {
      const { data, error: fnError } = await supabase.functions.invoke('admin-users', {
        body: { action: 'list', query, page, perPage: 20 },
      })
      const payload = data as (AdminUsersResponse & { error?: string }) | null
      const fnMessage = edgeFunctionErrorMessage(fnError, payload)
      if (!fnError && payload && !payload.error) {
        users.value = payload.users ?? []
        total.value = payload.total ?? 0
        status.value = 'ready'
        return
      }
      await loadFromProfiles(query, page)
      status.value = 'ready'
      if (fnMessage && !/non-2xx/i.test(fnMessage)) {
        error.value = ''
      }
    } catch (err) {
      status.value = 'error'
      error.value = err instanceof Error ? err.message : 'Could not load users.'
    }
  }

  const search = async (query = '', excludeIds: string[] = []) => {
    status.value = 'loading'
    error.value = ''
    try {
      try {
        await loadFromRpc(query, excludeIds)
        status.value = 'ready'
        return
      } catch (rpcErr) {
        const hint = missingAdminSearchSqlCopy(rpcErr instanceof Error ? rpcErr.message : '')
        await load(query, 1)
        const excluded = new Set(excludeIds)
        users.value = users.value.filter((row) => !excluded.has(row.id))
        total.value = users.value.length
        if (!users.value.length && hint && query.includes('@')) {
          error.value = hint
          status.value = 'error'
          throw new Error(hint)
        }
        status.value = 'ready'
      }
    } catch (err) {
      if (status.value === 'ready') return
      const message = err instanceof Error ? err.message : 'Could not search people.'
      error.value = missingAdminSearchSqlCopy(message) || message
      status.value = 'error'
      users.value = []
      total.value = 0
      throw new Error(error.value)
    }
  }

  const setRole = async (userId: string, role: ProfileRole) => {
    savingId.value = userId
    try {
      const { error: rpcError } = await supabase.rpc('admin_set_profile_role', {
        p_user_id: userId,
        p_role: role,
      })
      if (rpcError) throw new Error(rpcError.message)
      users.value = users.value.map((row) => (row.id === userId ? { ...row, role } : row))
    } finally {
      savingId.value = null
    }
  }

  const setBanned = async (userId: string, banned: boolean) => {
    savingId.value = userId
    try {
      const { data, error: fnError } = await supabase.functions.invoke('admin-users', {
        body: { action: banned ? 'suspend' : 'reactivate', userId },
      })
      const payload = (data ?? null) as { error?: string } | null
      const message = edgeFunctionErrorMessage(fnError, payload)
      if (fnError || payload?.error) {
        throw new Error(message || 'Could not update this account. Redeploy the admin-users function.')
      }
      users.value = users.value.map((row) => (row.id === userId ? { ...row, banned } : row))
    } finally {
      savingId.value = null
    }
  }

  return { users, total, status, error, savingId, load, search, setRole, setBanned }
}
