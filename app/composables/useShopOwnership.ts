import type { ShopVibeTagRow, VibeTagNameRow } from '~/types/admin'
import type { MarkerTier, ShopAmenityVerificationRow, ShopClaimRow, ShopMarkerTierRow, ShopOwnerPublic, ShopPlacementRow, ShopRow, ShopVerifiedOwnerRow, WeeklyHours } from '~/types/shop'
import { isPlacementActive } from '~/utils/marker-tier'
import { featureOn, parsePlacementFeatures, type PlacementFeatures } from '~/utils/placement-features'
import { parseOwnerPlan, parsePlanCatalog, type CafePlan, type OwnerPlan, type PlanCatalog } from '~/utils/plans'
import { openRequestCreatedAt, parseOwnerSubscriptions, upgradeRequestErrorCopy, type OwnerSubscription } from '~/utils/plan-ui'
import { adminLogoPayload } from '~/utils/admin-logos'
import { authUserId } from '~/utils/auth'
import { assignedVibeTagIdsForPrice, vibeIdsWithoutBudgetFriendly } from '~/utils/admin-vibe-tags'
import { missingMenuPriceSqlCopy } from '~/utils/admin-shop'
import { missingCafeThemeSqlCopy } from '~/utils/cafe-theme'
import { missingOwnerMediaSqlCopy, type ShopPosterRow } from '~/utils/owner-ads'
import { uploadPresignedImage } from '~/utils/presign-upload'
import type { OwnerVerifyDraft } from '~/utils/owner-verify'
import { ownerVerifySubmitPayload } from '~/utils/owner-verify'
import { adminCannotOwnCopy, missingShopOwnerSqlCopy } from '~/utils/shop-claims'

type OwnerUploadPurpose = 'shop-logo' | 'shop-poster' | 'shop-photo' | 'amenity-proof'

type ListedClaimRow = ShopClaimRow & { shop_name?: string | null }

let loadSeq = 0

async function uploadOwnerMedia(file: File, purpose: OwnerUploadPurpose): Promise<string> {
  return uploadPresignedImage(file, purpose)
}

function ownerWriteError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : fallback
  return missingMenuPriceSqlCopy(message)
    ?? missingCafeThemeSqlCopy(message)
    ?? missingOwnerMediaSqlCopy(message)
    ?? missingShopOwnerSqlCopy(message)
    ?? (message.trim() || fallback)
}

function asClaimRow(row: ListedClaimRow): ShopClaimRow {
  return {
    id: row.id,
    shop_id: row.shop_id,
    claimant_id: row.claimant_id,
    status: row.status,
    evidence_note: row.evidence_note,
    contact_email: row.contact_email,
    contact_phone: row.contact_phone,
    rejection_reason: row.rejection_reason,
    reviewed_by: row.reviewed_by,
    reviewed_at: row.reviewed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function useShopOwnership() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const session = useSupabaseSession()
  const claims = useState<ShopClaimRow[]>('kd-shop-claims', () => [])
  const ownedShops = useState<ShopRow[]>('kd-owned-shops', () => [])
  const markerTierByShop = useState<Record<string, MarkerTier>>('kd-owner-marker-tiers', () => ({}))
  const featuresByShop = useState<Record<string, PlacementFeatures>>('kd-owner-placement-features', () => ({}))
  const ownerPlan = useState<OwnerPlan | null>('kd-owner-plan', () => null)
  const planCatalog = useState<PlanCatalog | null>('kd-plan-catalog', () => null)
  const ownerSubscriptions = useState<OwnerSubscription[]>('kd-owner-subscriptions', () => [])
  const openRequestAt = useState<string | null>('kd-owner-open-request-at', () => null)
  const claimShopNames = useState<Record<string, string>>('kd-claim-shop-names', () => ({}))
  const verifiedOwnerByShop = useState<Record<string, boolean>>('kd-shop-verified-owner', () => ({}))
  const shopOwnerByShop = useState<Record<string, ShopOwnerPublic>>('kd-shop-owner', () => ({}))
  const posters = useState<ShopPosterRow[]>('kd-owner-posters', () => [])
  const vibeTagNames = useState<VibeTagNameRow[]>('kd-owner-vibe-tag-names', () => [])
  const shopVibeTags = useState<ShopVibeTagRow[]>('kd-owner-shop-vibe-tags', () => [])
  const verifications = useState<ShopAmenityVerificationRow[]>('kd-owner-verifications', () => [])
  const status = useState<'idle' | 'loading' | 'ready' | 'error'>('kd-owner-status', () => 'idle')
  const error = useState('kd-owner-error', () => '')
  const saving = useState('kd-owner-saving', () => false)
  const priceMarks = useCafePriceMarks()

  const currentUserId = async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession()
    return data.session?.user?.id ?? session.value?.user?.id ?? authUserId(user.value)
  }

  const userId = computed(() => session.value?.user?.id ?? authUserId(user.value))

  const applyClaims = (rows: ListedClaimRow[]) => {
    claims.value = rows.map(asClaimRow)
    claimShopNames.value = Object.fromEntries(
      rows
        .filter((row) => row.shop_name)
        .map((row) => [row.shop_id, row.shop_name as string]),
    )
  }

  const loadOwnedShops = async (verifiedIds: string[]) => {
    if (!verifiedIds.length) {
      ownedShops.value = []
      markerTierByShop.value = {}
      featuresByShop.value = {}
      await loadVibeTags([])
      return
    }
    const { data: shops, error: shopsError } = await supabase
      .from('shops')
      .select('*')
      .in('id', verifiedIds)
      .order('name', { ascending: true })
    if (shopsError) throw shopsError
    ownedShops.value = (shops ?? []) as ShopRow[]
    const { data: tiers } = await supabase
      .from('shop_marker_tiers')
      .select('shop_id,marker_tier')
      .in('shop_id', verifiedIds)
    markerTierByShop.value = Object.fromEntries(
      ((tiers ?? []) as ShopMarkerTierRow[]).map((row) => [row.shop_id, row.marker_tier]),
    )
    const { data: placementRows } = await supabase
      .from('shop_placements')
      .select('shop_id,kind,features,show_on_home,starts_at,ends_at')
      .in('shop_id', verifiedIds)
    const nextFeatures: Record<string, PlacementFeatures> = {}
    for (const row of (placementRows ?? []) as ShopPlacementRow[]) {
      if (!isPlacementActive(row)) continue
      nextFeatures[row.shop_id] = parsePlacementFeatures(row)
    }
    featuresByShop.value = nextFeatures
    await loadVibeTags(verifiedIds)
  }

  const loadVibeTags = async (shopIds: string[]) => {
    const [names, assigned] = await Promise.all([
      supabase.from('vibe_tag_names').select('*').eq('enabled', true).order('label', { ascending: true }),
      shopIds.length
        ? supabase.from('shop_vibe_tags').select('*').in('shop_id', shopIds)
        : Promise.resolve({ data: [], error: null }),
    ])
    vibeTagNames.value = names.error ? [] : ((names.data ?? []) as VibeTagNameRow[])
    shopVibeTags.value = assigned.error ? [] : ((assigned.data ?? []) as ShopVibeTagRow[])
  }

  const loadPlan = async () => {
    const [plan, catalog] = await Promise.all([
      supabase.rpc('my_owner_plan'),
      supabase.rpc('get_plan_catalog'),
    ])
    // Plan data is additive: if the SQL is not live yet, keep placement-only behavior.
    ownerPlan.value = plan.error ? null : parseOwnerPlan(plan.data)
    ownerSubscriptions.value = plan.error ? [] : parseOwnerSubscriptions(plan.data)
    openRequestAt.value = plan.error ? null : openRequestCreatedAt(plan.data)
    planCatalog.value = catalog.error ? null : parsePlanCatalog(catalog.data)
  }

  const loadViaTable = async (uid: string) => {
    const { data, error: claimsError } = await supabase
      .from('shop_claims')
      .select('*')
      .eq('claimant_id', uid)
      .order('created_at', { ascending: false })
    if (claimsError) throw claimsError
    const rows = (data ?? []) as ShopClaimRow[]
    claims.value = rows
    const shopIds = [...new Set(rows.map((claim) => claim.shop_id))]
    if (!shopIds.length) {
      claimShopNames.value = {}
      return
    }
    const { data: named } = await supabase.from('shops').select('id, name').in('id', shopIds)
    claimShopNames.value = Object.fromEntries(
      ((named ?? []) as Array<{ id: string; name: string }>).map((shop) => [shop.id, shop.name]),
    )
  }

  const load = async () => {
    const seq = ++loadSeq
    const uid = await currentUserId()
    if (seq !== loadSeq) return
    if (!uid) {
      claims.value = []
      ownedShops.value = []
      ownerPlan.value = null
      ownerSubscriptions.value = []
      openRequestAt.value = null
      claimShopNames.value = {}
      vibeTagNames.value = []
      shopVibeTags.value = []
      status.value = 'ready'
      error.value = ''
      return
    }
    status.value = 'loading'
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('list_my_shop_claims')
      if (seq !== loadSeq) return
      if (rpcError) {
        await loadViaTable(uid)
      } else {
        applyClaims((data ?? []) as ListedClaimRow[])
      }
      if (seq !== loadSeq) return
      const verifiedIds = claims.value.filter((claim) => claim.status === 'verified').map((claim) => claim.shop_id)
      try {
        await loadOwnedShops(verifiedIds)
      } catch {
        ownedShops.value = []
      }
      try {
        await loadPlan()
      } catch {
        ownerPlan.value = null
      }
      await priceMarks.load()
      if (seq !== loadSeq) return
      status.value = 'ready'
    } catch (err) {
      if (seq !== loadSeq) return
      status.value = 'error'
      error.value = err instanceof Error ? err.message : 'Could not load your cafes.'
    }
  }

  const claimForShop = (shopId: string): ShopClaimRow | null =>
    claims.value.find((claim) => claim.shop_id === shopId) ?? null

  const isOwner = (shopId: string): boolean =>
    claims.value.some((claim) => claim.shop_id === shopId && claim.status === 'verified')

  const rememberOwner = (shopId: string, owner: ShopOwnerPublic) => {
    shopOwnerByShop.value = { ...shopOwnerByShop.value, [shopId]: owner }
    verifiedOwnerByShop.value = { ...verifiedOwnerByShop.value, [shopId]: owner.claimed }
  }

  const emptyOwner = (): ShopOwnerPublic => ({
    claimed: false,
    claimantId: null,
    displayName: null,
  })

  const shopOwner = (shopId: string): ShopOwnerPublic | null =>
    shopOwnerByShop.value[shopId] ?? null

  const shopHasVerifiedOwner = (shopId: string): boolean =>
    shopOwnerByShop.value[shopId]?.claimed === true
    || verifiedOwnerByShop.value[shopId] === true

  const shopOwnerFlagKnown = (shopId: string): boolean =>
    Object.prototype.hasOwnProperty.call(shopOwnerByShop.value, shopId)
    || Object.prototype.hasOwnProperty.call(verifiedOwnerByShop.value, shopId)

  const loadShopOwnerFlagFallback = async (shopId: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('shop_has_verified_owner', { p_shop_id: shopId })
    const owned = error ? true : data === true
    rememberOwner(shopId, {
      claimed: owned,
      claimantId: null,
      displayName: null,
    })
    return owned
  }

  const loadShopOwner = async (shopId: string): Promise<ShopOwnerPublic> => {
    if (!shopId) return emptyOwner()
    const { data, error } = await supabase.rpc('shop_verified_owner', { p_shop_id: shopId })
    if (error) {
      await loadShopOwnerFlagFallback(shopId)
      return shopOwnerByShop.value[shopId] ?? emptyOwner()
    }
    const row = (Array.isArray(data) ? data[0] : data) as ShopVerifiedOwnerRow | null
    const owner: ShopOwnerPublic = row?.claimant_id
      ? {
          claimed: true,
          claimantId: row.claimant_id,
          displayName: row.display_name,
        }
      : emptyOwner()
    rememberOwner(shopId, owner)
    return owner
  }

  const loadShopOwnerFlag = async (shopId: string): Promise<boolean> => {
    if (!shopId) return false
    const owner = await loadShopOwner(shopId)
    return owner.claimed
  }

  const transferShopOwnership = async (shopId: string, nextUserId: string): Promise<ShopClaimRow> => {
    saving.value = true
    error.value = ''
    try {
      const actorId = await currentUserId()
      if (actorId && actorId === nextUserId) {
        throw new Error(adminCannotOwnCopy())
      }
      const { data, error: rpcError } = await supabase.rpc('admin_transfer_shop_ownership', {
        p_shop_id: shopId,
        p_user_id: nextUserId,
      })
      const row = (Array.isArray(data) ? data[0] : data) as ShopClaimRow | null
      if (rpcError || !row) {
        const message = rpcError?.message || 'Could not transfer this cafe.'
        throw new Error(missingShopOwnerSqlCopy(message) || message)
      }
      rememberOwner(shopId, {
        claimed: true,
        claimantId: row.claimant_id,
        displayName: shopOwnerByShop.value[shopId]?.displayName ?? null,
      })
      return row
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not transfer this cafe.'
      error.value = missingShopOwnerSqlCopy(message) || message
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const shopNameForClaim = (shopId: string): string =>
    claimShopNames.value[shopId]
    || ownedShops.value.find((shop) => shop.id === shopId)?.name
    || 'This cafe'

  const loadClaimForShop = async (shopId: string): Promise<ShopClaimRow | null> => {
    const uid = await currentUserId()
    if (!uid) return null
    const { data, error: rpcError } = await supabase.rpc('list_my_shop_claims')
    if (!rpcError) {
      const rows = (data ?? []) as ListedClaimRow[]
      applyClaims(rows)
      return rows.map(asClaimRow).find((claim) => claim.shop_id === shopId) ?? null
    }
    const { data: tableData, error: claimError } = await supabase
      .from('shop_claims')
      .select('*')
      .eq('shop_id', shopId)
      .eq('claimant_id', uid)
      .order('created_at', { ascending: false })
      .limit(1)

    if (claimError) throw claimError
    const row = ((tableData ?? [])[0] ?? null) as ShopClaimRow | null
    if (row) {
      claims.value = claims.value.some((item) => item.id === row.id)
        ? claims.value.map((item) => (item.id === row.id ? row : item))
        : [row, ...claims.value]
    }
    return row
  }

  const submitClaim = async (input: {
    shopId: string
    note: string
    email: string
    phone: string
  }) => {
    saving.value = true
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('submit_shop_claim', {
        p_shop_id: input.shopId,
        p_evidence_note: input.note,
        p_contact_email: input.email.trim() || null,
        p_contact_phone: input.phone.trim() || null,
      })
      const row = (Array.isArray(data) ? data[0] : data) as ShopClaimRow | null
      if (rpcError || !row) throw new Error(rpcError?.message || 'Could not send this claim.')
      claims.value = [row, ...claims.value.filter((item) => item.id !== row.id)]
      return row
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not send this claim.'
      throw err
    } finally {
      saving.value = false
    }
  }

  const withdrawClaim = async (claimId: string) => {
    saving.value = true
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('withdraw_shop_claim', {
        p_claim_id: claimId,
      })
      if (rpcError) throw new Error(rpcError.message || 'Could not withdraw this claim.')
      const removed = claims.value.find((claim) => claim.id === claimId)
      claims.value = claims.value.filter((claim) => claim.id !== claimId)
      if (removed && !claims.value.some((claim) => claim.shop_id === removed.shop_id)) {
        const nextNames = { ...claimShopNames.value }
        delete nextNames[removed.shop_id]
        claimShopNames.value = nextNames
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Could not withdraw this claim.'
      throw err
    } finally {
      saving.value = false
    }
  }

  const updateOwnedShop = async (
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
      vibeTagIds?: string[]
      menu_price_php: number | null
    },
  ) => {
    saving.value = true
    error.value = ''
    try {
      let logoKey = adminLogoPayload({
        logoFile: input.logoFile,
        logoObjectKey: input.logoObjectKey,
      }).logoObjectKey
      if (input.logoFile) logoKey = await uploadOwnerMedia(input.logoFile, 'shop-logo')
      const extraKeys = [...(input.galleryObjectKeys ?? [])]
      for (const file of input.galleryFiles ?? []) {
        extraKeys.push(await uploadOwnerMedia(file, 'shop-photo'))
      }
      const { data, error: rpcError } = await supabase.rpc('update_owner_shop', {
        p_shop_id: shopId,
        p_name: input.name,
        p_address: input.address,
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_hours: input.hours,
        p_contact_number: input.contact_number,
        p_logo_object_key: logoKey,
        p_gallery_object_keys: extraKeys,
        p_menu_price_php: input.menu_price_php,
        ...(input.vibeTagIds
          ? { p_vibe_tag_ids: vibeIdsWithoutBudgetFriendly(input.vibeTagIds, vibeTagNames.value) }
          : {}),
      })
      const updated = (Array.isArray(data) ? data[0] : data) as ShopRow | null
      if (rpcError || !updated) {
        throw new Error(ownerWriteError(rpcError?.message || 'Could not save this cafe.', 'Could not save this cafe.'))
      }
      ownedShops.value = ownedShops.value.map((item) => (item.id === shopId ? updated : item))
      if (input.vibeTagIds) {
        const hidden = shopVibeTags.value.filter((row) => {
          if (row.shop_id !== shopId) return false
          const name = vibeTagNames.value.find((item) => item.id === row.tag_id)
          return Boolean(name && !name.enabled && name.slug !== 'budget-friendly')
        })
        shopVibeTags.value = [
          ...shopVibeTags.value.filter((row) => row.shop_id !== shopId),
          ...hidden,
          ...assignedVibeTagIdsForPrice(input.vibeTagIds, vibeTagNames.value, input.menu_price_php, priceMarks.marks.value)
            .map((tag_id) => ({ shop_id: shopId, tag_id })),
        ]
      }
      if (updated.name) {
        claimShopNames.value = { ...claimShopNames.value, [shopId]: updated.name }
      }
      return updated
    } catch (err) {
      error.value = ownerWriteError(err, 'Could not save this cafe.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const applyOwnedShopTheme = async (
    shopIds: string[],
    buttonHex: string | null,
    textHex: string | null,
    backgroundHex: string | null,
  ) => {
    if (shopIds.length === 0) {
      error.value = 'Choose at least one cafe.'
      throw new Error(error.value)
    }
    if (shopIds.some((id) => !hasFeature(id, 'theme'))) {
      error.value = 'Theme comes with the Pro plan. Choose cafes on Pro, or see your plan to upgrade.'
      throw new Error(error.value)
    }
    saving.value = true
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('apply_owner_shop_theme', {
        p_shop_ids: shopIds,
        p_button_hex: buttonHex,
        p_text_hex: textHex,
        p_background_hex: backgroundHex,
      })
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as ShopRow[]
      if (rpcError || rows.length === 0) {
        throw new Error(ownerWriteError(rpcError?.message || 'Could not stamp this look.', 'Could not stamp this look.'))
      }
      const byId = new Map(rows.map((row) => [row.id, row]))
      ownedShops.value = ownedShops.value.map((item) => byId.get(item.id) ?? item)
      return rows
    } catch (err) {
      error.value = ownerWriteError(err, 'Could not stamp this look.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const loadPosters = async () => {
    const { data, error: rpcError } = await supabase.rpc('list_my_shop_posters')
    if (rpcError) throw new Error(ownerWriteError(rpcError.message, 'Could not load posters.'))
    posters.value = (data ?? []) as ShopPosterRow[]
    return posters.value
  }

  const publishPoster = async (shopIds: string[], file: File) => {
    saving.value = true
    error.value = ''
    try {
      const key = await uploadOwnerMedia(file, 'shop-poster')
      const { data, error: rpcError } = await supabase.rpc('publish_owner_poster', {
        p_shop_ids: shopIds,
        p_poster_object_key: key,
      })
      if (rpcError) throw new Error(ownerWriteError(rpcError.message, 'Could not post this poster.'))
      const rows = (Array.isArray(data) ? data : data ? [data] : []) as ShopPosterRow[]
      const posted = new Set(rows.map((row) => row.shop_id))
      posters.value = [
        ...rows,
        ...posters.value.filter((row) => !posted.has(row.shop_id)),
      ]
      return rows
    } catch (err) {
      error.value = ownerWriteError(err, 'Could not post this poster.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const endPoster = async (posterId: string) => {
    saving.value = true
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('end_owner_poster', {
        p_poster_id: posterId,
      })
      if (rpcError) throw new Error(ownerWriteError(rpcError.message, 'Could not take down this poster.'))
      posters.value = posters.value.filter((row) => row.id !== posterId)
    } catch (err) {
      error.value = ownerWriteError(err, 'Could not take down this poster.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const loadVerifications = async () => {
    const { data, error: rpcError } = await supabase.rpc('list_my_shop_amenity_verifications')
    if (rpcError) throw new Error(ownerWriteError(rpcError.message, 'Could not load amenity proofs.'))
    verifications.value = (data ?? []) as ShopAmenityVerificationRow[]
    return verifications.value
  }

  const submitAmenityVerification = async (shopId: string, draft: OwnerVerifyDraft) => {
    saving.value = true
    error.value = ''
    try {
      const payload = ownerVerifySubmitPayload(draft)
      let wifiKey = draft.wifiKey
      let seatingKey = draft.seatingKey
      let outletsKey = draft.outletsKey
      if (payload.includeWifi && draft.wifiFile) {
        wifiKey = await uploadOwnerMedia(draft.wifiFile, 'amenity-proof')
      }
      if (payload.includeSeating && draft.seatingFile) {
        seatingKey = await uploadOwnerMedia(draft.seatingFile, 'amenity-proof')
      }
      if (payload.includeOutlets && draft.outletsFile) {
        outletsKey = await uploadOwnerMedia(draft.outletsFile, 'amenity-proof')
      }
      const { data, error: rpcError } = await supabase.rpc('submit_shop_amenity_verification', {
        p_shop_id: shopId,
        p_include_wifi: payload.includeWifi,
        p_wifi_screenshot_object_key: payload.includeWifi ? wifiKey : null,
        p_wifi_download_mbps: payload.wifiMbps,
        p_include_seating: payload.includeSeating,
        p_seating_photo_object_key: payload.includeSeating ? seatingKey : null,
        p_seating_capacity: payload.seatingCapacity,
        p_include_outlets: payload.includeOutlets,
        p_outlets_photo_object_key: payload.includeOutlets ? outletsKey : null,
        p_include_payment: payload.includePayment,
        p_accepts_qr: payload.acceptsQr,
        p_accepts_card: payload.acceptsCard,
        p_accepts_cash: payload.acceptsCash,
      })
      const saved = (Array.isArray(data) ? data[0] : data) as ShopAmenityVerificationRow | null
      if (rpcError || !saved) {
        throw new Error(ownerWriteError(rpcError?.message || 'Could not send this proof.', 'Could not send this proof.'))
      }
      verifications.value = [
        saved,
        ...verifications.value.filter((row) => row.id !== saved.id),
      ]
      return saved
    } catch (err) {
      error.value = ownerWriteError(err, 'Could not send this proof.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const markerTierFor = (shopId: string): MarkerTier =>
    markerTierByShop.value[shopId] ?? 'standard'

  const planFor = (shopId: string): CafePlan | null =>
    ownerPlan.value?.cafes.find((cafe) => cafe.shopId === shopId) ?? null

  /** Placement OR plan. */
  const hasFeature = (shopId: string, feature: string): boolean =>
    featureOn(featuresByShop.value[shopId], planFor(shopId)?.features, feature)

  /** null = unlimited (or unknown plan data). */
  const limitFor = (shopId: string, key: string): number | null =>
    planFor(shopId)?.limits[key] ?? null

  const usageFor = (shopId: string, key: string): number =>
    planFor(shopId)?.usage[key] ?? 0

  // Owners have SELECT only on plan_requests, so this goes through an RPC.
  // BACKEND: request_plan_upgrade(p_tier text, p_message text, p_shop_id uuid default null)
  const requestUpgrade = async (tier: string, message: string, shopId?: string | null) => {
    saving.value = true
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('request_plan_upgrade', {
        p_tier: tier,
        p_message: message.trim() || null,
        p_shop_id: shopId ?? null,
      })
      if (rpcError) throw new Error(upgradeRequestErrorCopy(rpcError.message))
      await loadPlan()
    } catch (err) {
      error.value = upgradeRequestErrorCopy(err instanceof Error ? err.message : null)
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  return {
    claims,
    ownedShops,
    markerTierByShop,
    markerTierFor,
    featuresByShop,
    hasFeature,
    ownerPlan,
    planCatalog,
    ownerSubscriptions,
    openRequestAt,
    planFor,
    limitFor,
    usageFor,
    requestUpgrade,
    /** Re-read plan, limits and usage (after a write that changes usage). Never throws. */
    reloadPlan: () => loadPlan().catch(() => {}),
    claimShopNames,
    posters,
    vibeTagNames,
    shopVibeTags,
    status,
    error,
    saving,
    userId,
    load,
    claimForShop,
    isOwner,
    shopOwner,
    shopHasVerifiedOwner,
    shopOwnerFlagKnown,
    loadShopOwner,
    loadShopOwnerFlag,
    transferShopOwnership,
    shopNameForClaim,
    loadClaimForShop,
    submitClaim,
    withdrawClaim,
    updateOwnedShop,
    applyOwnedShopTheme,
    loadPosters,
    publishPoster,
    endPoster,
    verifications,
    loadVerifications,
    submitAmenityVerification,
  }
}
