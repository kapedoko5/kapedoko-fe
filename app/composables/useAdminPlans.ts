import {
  deriveShopPlans,
  missingPlanAdminSqlCopy,
  parseAdminTier,
  parseAdminTiers,
  parseClaimContext,
  parseOwnerPage,
  parsePioneerEnrollment,
  parsePioneerOverview,
  parsePlanRequest,
  parseProgramSettings,
  parseSubscription,
  type AdminOwnerPage,
  type AdminPlanTier,
  type ClaimContext,
  type PioneerEndStatus,
  type PioneerOverview,
  type ProgramSettings,
  type SettingsPatch,
  type ShopPlanSummary,
  type SubscriptionRowLite,
  type TierUpdateArgs,
  subscriptionArgs,
  type SubscriptionDraft,
} from '~/utils/admin-plans'

/**
 * Admin plans, subscriptions and Pioneer slots. Every call goes through the
 * audited admin_* functions in db/20261219_plan_admin_rpcs.sql (the admin
 * check lives inside each one). The only direct reads are the per-cafe plan
 * map for the cafes list, which uses the is_admin() read policies on the
 * plan tables (db/20261215_plan_subscriptions_pioneer.sql).
 *
 * Server messages (raise exception) are passed through as the Error message
 * so pages can show them as they are.
 */

export function adminPlanError(err: unknown, fallback: string): string {
  const message = err instanceof Error
    ? err.message
    : typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : ''
  return missingPlanAdminSqlCopy(message) ?? (message.trim() || fallback)
}

type RpcClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>
}

export function useAdminPlans() {
  const supabase = useSupabaseClient()
  const client = supabase as unknown as RpcClient

  const call = async (fn: string, args: Record<string, unknown> | undefined, fallback: string): Promise<unknown> => {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw new Error(adminPlanError(error, fallback))
    return data
  }

  // --- Plans & settings ---

  const listTiers = async (): Promise<AdminPlanTier[]> =>
    parseAdminTiers(await call('admin_list_plan_tiers', undefined, 'Could not load the plans.'))

  const updateTier = async (args: TierUpdateArgs): Promise<AdminPlanTier> => {
    const tier = parseAdminTier(await call('admin_update_plan_tier', args, 'Could not save this plan.'))
    if (!tier) throw new Error('Could not save this plan.')
    return tier
  }

  const listSettings = async (): Promise<ProgramSettings> =>
    parseProgramSettings(await call('admin_list_program_settings', undefined, 'Could not load the program settings.'))

  /** Runs each section in order; stops at the first refusal (earlier sections stay saved). */
  const saveSettings = async (patches: SettingsPatch[]): Promise<number> => {
    let saved = 0
    for (const patch of patches) {
      await call('admin_set_program_setting', { p_key: patch.key, p_value: patch.value }, 'Could not save these settings.')
      saved += 1
    }
    return saved
  }

  // --- Owners & subscriptions ---

  const listOwners = async (opts: { query?: string; ownerId?: string | null; limit?: number; offset?: number } = {}): Promise<AdminOwnerPage> =>
    parseOwnerPage(await call('admin_list_owner_subscriptions', {
      p_query: opts.query?.trim() || null,
      p_owner_id: opts.ownerId || null,
      p_limit: opts.limit ?? 25,
      p_offset: opts.offset ?? 0,
    }, 'Could not load owners.'))

  const fetchOwner = async (ownerId: string) => (await listOwners({ ownerId, limit: 1 })).owners[0] ?? null

  const assignSubscription = async (ownerId: string, draft: SubscriptionDraft, subscriptionId: string | null = null) => {
    const sub = parseSubscription(await call(
      'admin_assign_subscription',
      subscriptionArgs(ownerId, draft, subscriptionId),
      'Could not save this subscription.',
    ))
    if (!sub) throw new Error('Could not save this subscription.')
    return sub
  }

  const extendSubscription = async (subscriptionId: string, input: { endsAt: string | null; addDays: number | null; billingRef?: string; note?: string }) =>
    parseSubscription(await call('admin_extend_subscription', {
      p_subscription_id: subscriptionId,
      p_ends_at: input.endsAt,
      p_add_days: input.addDays,
      p_grace_until: null,
      p_billing_ref: input.billingRef?.trim() || null,
      p_note: input.note?.trim() || null,
    }, 'Could not extend this subscription.'))

  const cancelSubscription = async (subscriptionId: string, reason: string, immediate: boolean) =>
    parseSubscription(await call('admin_cancel_subscription', {
      p_subscription_id: subscriptionId,
      p_reason: reason.trim(),
      p_immediate: immediate,
    }, 'Could not cancel this subscription.'))

  const handleRequest = async (requestId: string, status: string, notes: string, subscriptionId: string | null = null) =>
    parsePlanRequest(await call('admin_handle_plan_request', {
      p_request_id: requestId,
      p_status: status,
      p_admin_notes: notes.trim() || null,
      p_subscription_id: subscriptionId,
    }, 'Could not update this request.'))

  // --- Pioneer ---

  const pioneerOverview = async (): Promise<PioneerOverview> =>
    parsePioneerOverview(await call('admin_pioneer_overview', undefined, 'Could not load Pioneer slots.'))

  const enrollPioneer = async (shopId: string, input: { freeDays: number | null; discountPct: number | null; notes: string }) =>
    call('admin_enroll_pioneer', {
      p_shop_id: shopId,
      p_free_days: input.freeDays,
      p_discount_pct: input.discountPct,
      p_notes: input.notes.trim() || null,
    }, 'Could not enroll this cafe.')

  const extendPioneer = async (shopId: string, input: { freeUntil: string | null; addDays: number | null; notes?: string }) =>
    parsePioneerEnrollment(await call('admin_extend_pioneer', {
      p_shop_id: shopId,
      p_free_until: input.freeUntil,
      p_add_days: input.addDays,
      p_notes: input.notes?.trim() || null,
    }, 'Could not extend this Pioneer.'))

  const endPioneer = async (shopId: string, status: PioneerEndStatus, reason: string) =>
    parsePioneerEnrollment(await call('admin_end_pioneer', {
      p_shop_id: shopId,
      p_status: status,
      p_reason: reason.trim(),
    }, 'Could not end this Pioneer slot.'))

  // --- Claims ---

  const claimContext = async (claimId: string): Promise<ClaimContext | null> =>
    parseClaimContext(await call('admin_claim_context', { p_claim_id: claimId }, 'Could not load this claim.'))

  /** Verify, optionally enrolling as Pioneer in the same transaction (a failed enrollment rolls the verify back). */
  const verifyClaim = async (claimId: string, enrollPioneer: boolean, input: { freeDays?: number | null; discountPct?: number | null; notes?: string } = {}) => {
    const data = await call('admin_verify_claim', {
      p_claim_id: claimId,
      p_enroll_pioneer: enrollPioneer,
      p_free_days: input.freeDays ?? null,
      p_discount_pct: input.discountPct ?? null,
      p_notes: input.notes?.trim() || null,
    }, enrollPioneer ? 'Could not verify and enroll this claim.' : 'Could not verify this claim.')
    const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
    return { claim: obj.claim ?? null, pioneer: obj.pioneer ?? null }
  }

  // --- Plan per cafe (cafes list) ---

  /**
   * Effective plan for every covered cafe, derived client-side from four admin
   * reads with the same rules as plan_effective. Cafes not in the map are Starter.
   * Pass the verified claims the admin portal already loaded.
   */
  const loadShopPlans = async (verifiedClaims: readonly { shop_id: string; claimant_id: string }[]): Promise<{
    plans: Map<string, ShopPlanSummary>
    tierLabels: Record<string, string>
  }> => {
    const [subRes, linkRes, tierRes, settingRes, pioneerRes] = await Promise.all([
      supabase.from('owner_subscriptions').select('id, owner_id, tier, source, status, starts_at, ends_at, grace_until').eq('status', 'active').limit(5000),
      supabase.from('owner_subscription_shops').select('subscription_id, shop_id').limit(20000),
      supabase.from('plan_tiers').select('code, label, sort_order'),
      supabase.from('program_settings').select('key, value').eq('key', 'limits'),
      supabase.from('pioneer_enrollments').select('shop_id, status').limit(5000),
    ])
    for (const res of [subRes, linkRes, tierRes, settingRes, pioneerRes]) {
      if (res.error) throw new Error(adminPlanError(res.error, 'Could not load cafe plans.'))
    }
    const tiers = (tierRes.data ?? []) as { code: string; label: string; sort_order: number }[]
    const tierOrder: Record<string, number> = {}
    const tierLabels: Record<string, string> = {}
    for (const t of tiers) {
      tierOrder[t.code] = Number(t.sort_order) || 0
      tierLabels[t.code] = t.label
    }
    const graceDays = parseProgramSettings(settingRes.data ?? []).limits.graceDays
    const plans = deriveShopPlans({
      subscriptions: (subRes.data ?? []) as SubscriptionRowLite[],
      links: (linkRes.data ?? []) as { subscription_id: string; shop_id: string }[],
      verifiedClaims,
      tierOrder,
      graceDays,
      pioneers: (pioneerRes.data ?? []) as { shop_id: string; status: string }[],
    })
    return { plans, tierLabels }
  }

  /** The verified owner of one cafe, or null. */
  const verifiedOwnerOf = async (shopId: string): Promise<string | null> => {
    const { data, error } = await supabase
      .from('shop_claims')
      .select('claimant_id, reviewed_at')
      .eq('shop_id', shopId)
      .eq('status', 'verified')
      .order('reviewed_at', { ascending: false })
      .limit(1)
    if (error) throw new Error(adminPlanError(error, 'Could not load the cafe owner.'))
    const row = (data ?? [])[0] as { claimant_id?: string } | undefined
    return row?.claimant_id ?? null
  }

  return {
    listTiers,
    updateTier,
    listSettings,
    saveSettings,
    listOwners,
    fetchOwner,
    assignSubscription,
    extendSubscription,
    cancelSubscription,
    handleRequest,
    pioneerOverview,
    enrollPioneer,
    extendPioneer,
    endPioneer,
    claimContext,
    verifyClaim,
    loadShopPlans,
    verifiedOwnerOf,
  }
}
