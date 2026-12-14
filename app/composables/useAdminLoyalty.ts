import type {
  AdminLoyaltyCard,
  AdminLoyaltyEnrollment,
  AdminLoyaltyImpact,
  AdminLoyaltyStampEvent,
  AdminLoyaltyVoucher,
  AdminShopStaffRow,
} from '~/types/admin'
import type {
  AdminLoyaltyDeleteResult,
  LoyaltyCardDraft,
  LoyaltyCardPublicRow,
  LoyaltyCardRow,
  LoyaltyCardShopRow,
  LoyaltyEnrollmentRow,
  LoyaltyRewardRow,
  LoyaltyStampEventRow,
  LoyaltyStampResult,
  LoyaltyVoucherRow,
} from '~/types/loyalty'
import { adminEndCardPatch, adminPersonName } from '~/utils/admin-loyalty'
import { LOYALTY_CARD_SELECT, loyaltyCardPayload, loyaltyRewardsPayload, missingLoyaltySqlCopy } from '~/utils/loyalty-cards'
import { uploadPresignedImage } from '~/utils/presign-upload'

/**
 * Admin stamp cards. Reads are direct selects allowed by the is_admin() RLS
 * policies on loyalty_* and shop_staff; writes go through the admin RPCs
 * (db/20261213_loyalty_rpcs_admin.sql, admin_remove_shop_staff). Ending a card
 * is a direct audited update (there is no admin end RPC). QR secrets
 * (qr_token, token) are never selected.
 */

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

const ENROLLMENT_COLUMNS = 'id, card_id, customer_id, cycle, stamps, short_code, status, last_stamped_at, created_at, updated_at, completed_at, archived_at'
const VOUCHER_COLUMNS = 'id, enrollment_id, reward_id, issued_event_id, at_stamp, title_snapshot, details_snapshot, short_code, status, issued_at, expires_at, redeemed_at, redeemed_by, redeemed_shop_id, voided_at, voided_by, void_reason'
const EVENT_COLUMNS = 'id, enrollment_id, shop_id, staff_id, delta, kind, stamps_after, undo_of, note, created_at'
const ROW_LIMIT = 2000
const NAME_CHUNK = 150

type EnrollmentEmbed = { card_id: string; customer_id: string; cycle: number }

export function adminLoyaltyError(err: unknown, fallback: string): string {
  const message = err instanceof Error
    ? err.message
    : typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : ''
  return missingLoyaltySqlCopy(message) ?? (message.trim() || fallback)
}

function asArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : []
}

function embedOf(row: { loyalty_enrollments?: EnrollmentEmbed | EnrollmentEmbed[] | null }): EnrollmentEmbed | null {
  const value = row.loyalty_enrollments
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export type SaveAdminLoyaltyCardInput = {
  draft: LoyaltyCardDraft
  shopIds: string[]
  enabled: boolean
  force: boolean
  /** New background; uploaded as purpose 'stamp-card' before the save. */
  backgroundFile?: File | null
}

export type AdminLoyaltyActivity = {
  enrollments: AdminLoyaltyEnrollment[]
  vouchers: AdminLoyaltyVoucher[]
  events: AdminLoyaltyStampEvent[]
}

export function useAdminLoyalty() {
  const supabase = useSupabaseClient()
  const cards = useState<AdminLoyaltyCard[]>('kd-admin-loyalty-cards', () => [])
  const cardsStatus = useState<LoadStatus>('kd-admin-loyalty-status', () => 'idle')
  const cardsError = useState('kd-admin-loyalty-error', () => '')
  const staff = useState<AdminShopStaffRow[]>('kd-admin-loyalty-staff', () => [])
  const staffStatus = useState<LoadStatus>('kd-admin-loyalty-staff-status', () => 'idle')
  const staffError = useState('kd-admin-loyalty-staff-error', () => '')

  /** id -> display name, from profiles (admins can read them). */
  const fetchNames = async (ids: readonly (string | null | undefined)[]): Promise<Map<string, string>> => {
    const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))]
    const names = new Map<string, string>()
    for (let i = 0; i < unique.length; i += NAME_CHUNK) {
      const chunk = unique.slice(i, i + NAME_CHUNK)
      const { data, error } = await supabase.from('profiles').select('id, display_name').in('id', chunk)
      if (error) throw error
      for (const row of asArray<{ id: string; display_name: string | null }>(data)) {
        names.set(row.id, adminPersonName(row.display_name))
      }
    }
    return names
  }

  const assemble = (
    rows: LoyaltyCardPublicRow[],
    links: LoyaltyCardShopRow[],
    rewards: LoyaltyRewardRow[],
  ): AdminLoyaltyCard[] => rows.map((row) => ({
    ...row,
    shop_ids: links.filter((link) => link.card_id === row.id).map((link) => link.shop_id),
    rewards: rewards
      .filter((reward) => reward.card_id === row.id)
      .sort((a, b) => a.at_stamp - b.at_stamp)
      .map((reward) => ({ id: reward.id, at_stamp: reward.at_stamp, title: reward.title, details: reward.details })),
  }))

  const putCard = (card: AdminLoyaltyCard) => {
    const exists = cards.value.some((row) => row.id === card.id)
    cards.value = exists
      ? cards.value.map((row) => (row.id === card.id ? card : row))
      : [card, ...cards.value]
  }

  const loadCards = async (): Promise<AdminLoyaltyCard[]> => {
    cardsStatus.value = 'loading'
    cardsError.value = ''
    try {
      const [cardRes, linkRes, rewardRes] = await Promise.all([
        supabase.from('loyalty_cards').select(LOYALTY_CARD_SELECT).order('created_at', { ascending: false }).limit(ROW_LIMIT),
        supabase.from('loyalty_card_shops').select('card_id, shop_id, created_at').limit(20000),
        supabase.from('loyalty_rewards').select('*').limit(20000),
      ])
      if (cardRes.error) throw cardRes.error
      if (linkRes.error) throw linkRes.error
      if (rewardRes.error) throw rewardRes.error
      cards.value = assemble(
        asArray<LoyaltyCardPublicRow>(cardRes.data),
        asArray<LoyaltyCardShopRow>(linkRes.data),
        asArray<LoyaltyRewardRow>(rewardRes.data),
      )
      cardsStatus.value = 'ready'
      return cards.value
    } catch (err) {
      cardsError.value = adminLoyaltyError(err, 'Could not load stamp cards.')
      cardsStatus.value = 'error'
      throw new Error(cardsError.value)
    }
  }

  const fetchCard = async (cardId: string): Promise<AdminLoyaltyCard | null> => {
    try {
      const [cardRes, linkRes, rewardRes] = await Promise.all([
        supabase.from('loyalty_cards').select(LOYALTY_CARD_SELECT).eq('id', cardId).maybeSingle(),
        supabase.from('loyalty_card_shops').select('card_id, shop_id, created_at').eq('card_id', cardId),
        supabase.from('loyalty_rewards').select('*').eq('card_id', cardId),
      ])
      if (cardRes.error) throw cardRes.error
      if (linkRes.error) throw linkRes.error
      if (rewardRes.error) throw rewardRes.error
      const row = cardRes.data as LoyaltyCardPublicRow | null
      if (!row) return null
      const [card] = assemble([row], asArray(linkRes.data), asArray(rewardRes.data))
      if (card) putCard(card)
      return card ?? null
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not load this stamp card.'))
    }
  }

  /** Who a hard delete affects, counted now (the RPC only reports after it ran). */
  const countImpact = async (cardId: string): Promise<AdminLoyaltyImpact> => {
    try {
      const [enrollmentRes, voucherRes] = await Promise.all([
        supabase.from('loyalty_enrollments').select('customer_id').eq('card_id', cardId).limit(50000),
        supabase
          .from('loyalty_vouchers')
          .select('id, loyalty_enrollments!inner(card_id)', { count: 'exact', head: true })
          .eq('loyalty_enrollments.card_id', cardId)
          .eq('status', 'issued')
          .gt('expires_at', new Date().toISOString()),
      ])
      if (enrollmentRes.error) throw enrollmentRes.error
      if (voucherRes.error) throw voucherRes.error
      const rows = asArray<{ customer_id: string }>(enrollmentRes.data)
      return {
        customers: new Set(rows.map((row) => row.customer_id)).size,
        enrollments: rows.length,
        openVouchers: voucherRes.count ?? 0,
      }
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not count who holds this card.'))
    }
  }

  const saveCard = async (input: SaveAdminLoyaltyCardInput): Promise<AdminLoyaltyCard> => {
    try {
      let draft = input.draft
      if (input.backgroundFile) {
        const key = await uploadPresignedImage(input.backgroundFile, 'stamp-card')
        draft = { ...draft, backgroundKey: key }
      }
      const { data, error } = await supabase.rpc('admin_save_loyalty_card', {
        p_card: { ...loyaltyCardPayload(draft), enabled: input.enabled },
        p_rewards: loyaltyRewardsPayload(draft.rewards),
        p_shop_ids: input.shopIds,
        p_force: input.force,
      })
      if (error) throw error
      const saved = data as LoyaltyCardRow | null
      if (!saved?.id) throw new Error('Could not save this stamp card.')
      return (await fetchCard(saved.id)) ?? { ...saved, shop_ids: input.shopIds, rewards: [] }
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not save this stamp card.'))
    }
  }

  const endCard = async (card: Pick<LoyaltyCardPublicRow, 'id' | 'starts_at' | 'ends_at'>): Promise<void> => {
    try {
      const { data, error } = await supabase
        .from('loyalty_cards')
        .update(adminEndCardPatch(card))
        .eq('id', card.id)
        .select(LOYALTY_CARD_SELECT)
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Card was not found')
      const row = data as LoyaltyCardPublicRow
      cards.value = cards.value.map((item) => (item.id === row.id ? { ...item, ...row } : item))
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not end this stamp card.'))
    }
  }

  const deleteCard = async (cardId: string): Promise<AdminLoyaltyDeleteResult> => {
    try {
      const { data, error } = await supabase.rpc('admin_delete_loyalty_card', { p_card_id: cardId })
      if (error) throw error
      cards.value = cards.value.filter((row) => row.id !== cardId)
      return data as AdminLoyaltyDeleteResult
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not delete this stamp card.'))
    }
  }

  // --- Card activity ---

  const loadActivity = async (cardId: string): Promise<AdminLoyaltyActivity> => {
    try {
      const [enrollmentRes, voucherRes, eventRes] = await Promise.all([
        supabase
          .from('loyalty_enrollments')
          .select(ENROLLMENT_COLUMNS)
          .eq('card_id', cardId)
          .order('created_at', { ascending: false })
          .limit(ROW_LIMIT),
        supabase
          .from('loyalty_vouchers')
          .select(`${VOUCHER_COLUMNS}, loyalty_enrollments!inner(card_id, customer_id, cycle)`)
          .eq('loyalty_enrollments.card_id', cardId)
          .order('issued_at', { ascending: false })
          .limit(ROW_LIMIT),
        supabase
          .from('loyalty_stamp_events')
          .select(`${EVENT_COLUMNS}, loyalty_enrollments!inner(card_id, customer_id, cycle)`)
          .eq('loyalty_enrollments.card_id', cardId)
          .order('created_at', { ascending: false })
          .limit(ROW_LIMIT),
      ])
      if (enrollmentRes.error) throw enrollmentRes.error
      if (voucherRes.error) throw voucherRes.error
      if (eventRes.error) throw eventRes.error

      const enrollmentRows = asArray<Omit<LoyaltyEnrollmentRow, 'qr_token'>>(enrollmentRes.data)
      type VoucherJoined = Omit<LoyaltyVoucherRow, 'token'> & { loyalty_enrollments?: EnrollmentEmbed | EnrollmentEmbed[] | null }
      type EventJoined = Omit<LoyaltyStampEventRow, 'idempotency_key'> & { loyalty_enrollments?: EnrollmentEmbed | EnrollmentEmbed[] | null }
      const voucherRows = asArray<VoucherJoined>(voucherRes.data)
      const eventRows = asArray<EventJoined>(eventRes.data)

      const names = await fetchNames([
        ...enrollmentRows.map((row) => row.customer_id),
        ...voucherRows.map((row) => embedOf(row)?.customer_id),
        ...eventRows.map((row) => embedOf(row)?.customer_id),
        ...eventRows.map((row) => row.staff_id),
      ])
      const nameOf = (id: string | null | undefined) => (id ? names.get(id) ?? 'KapéDoko user' : 'KapéDoko user')

      return {
        enrollments: enrollmentRows.map((row) => ({ ...row, customer_name: nameOf(row.customer_id) })),
        vouchers: voucherRows.map(({ loyalty_enrollments: _embed, ...row }) => {
          const embed = embedOf({ loyalty_enrollments: _embed })
          return {
            ...row,
            customer_id: embed?.customer_id ?? '',
            customer_name: nameOf(embed?.customer_id),
            cycle: embed?.cycle ?? 1,
          }
        }),
        events: eventRows.map(({ loyalty_enrollments: _embed, ...row }) => {
          const embed = embedOf({ loyalty_enrollments: _embed })
          return {
            ...row,
            customer_id: embed?.customer_id ?? '',
            customer_name: nameOf(embed?.customer_id),
            cycle: embed?.cycle ?? 1,
            staff_name: row.staff_id ? nameOf(row.staff_id) : null,
          }
        }),
      }
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not load customers for this card.'))
    }
  }

  const adjustStamps = async (enrollmentId: string, delta: number, note: string): Promise<LoyaltyStampResult> => {
    try {
      const { data, error } = await supabase.rpc('admin_adjust_stamps', {
        p_enrollment_id: enrollmentId,
        p_delta: delta,
        p_note: note,
      })
      if (error) throw error
      return data as LoyaltyStampResult
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not adjust these stamps.'))
    }
  }

  const voidVoucher = async (voucherId: string, reason: string): Promise<void> => {
    try {
      const { error } = await supabase.rpc('admin_void_voucher', { p_voucher_id: voucherId, p_reason: reason })
      if (error) throw error
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not void this voucher.'))
    }
  }

  const markVoucherRedeemed = async (voucherId: string, shopId: string | null): Promise<void> => {
    try {
      const { error } = await supabase.rpc('admin_mark_voucher_redeemed', {
        p_voucher_id: voucherId,
        p_shop_id: shopId || null,
      })
      if (error) throw error
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not mark this voucher redeemed.'))
    }
  }

  // --- Counter staff ---

  const loadStaff = async (): Promise<AdminShopStaffRow[]> => {
    staffStatus.value = 'loading'
    staffError.value = ''
    try {
      const { data, error } = await supabase
        .from('shop_staff')
        .select('shop_id, user_id, status, created_at, removed_at, invited_by')
        .order('created_at', { ascending: false })
        .limit(5000)
      if (error) throw error
      type StaffRow = Omit<AdminShopStaffRow, 'display_name' | 'invited_by_name'>
      const rows = asArray<StaffRow>(data)
      const names = await fetchNames([...rows.map((row) => row.user_id), ...rows.map((row) => row.invited_by)])
      staff.value = rows.map((row) => ({
        ...row,
        display_name: names.get(row.user_id) ?? 'KapéDoko user',
        invited_by_name: row.invited_by ? names.get(row.invited_by) ?? 'KapéDoko user' : null,
      }))
      staffStatus.value = 'ready'
      return staff.value
    } catch (err) {
      staffError.value = adminLoyaltyError(err, 'Could not load counter staff.')
      staffStatus.value = 'error'
      throw new Error(staffError.value)
    }
  }

  const removeStaff = async (shopId: string, userId: string): Promise<void> => {
    try {
      const { error } = await supabase.rpc('admin_remove_shop_staff', { p_shop_id: shopId, p_user_id: userId })
      if (error) throw error
      const at = new Date().toISOString()
      staff.value = staff.value.map((row) => (
        row.shop_id === shopId && row.user_id === userId && row.status === 'active'
          ? { ...row, status: 'removed', removed_at: at }
          : row
      ))
    } catch (err) {
      throw new Error(adminLoyaltyError(err, 'Could not remove this person.'))
    }
  }

  return {
    cards,
    cardsStatus,
    cardsError,
    staff,
    staffStatus,
    staffError,
    loadCards,
    fetchCard,
    countImpact,
    saveCard,
    endCard,
    deleteCard,
    loadActivity,
    adjustStamps,
    voidVoucher,
    markVoucherRedeemed,
    loadStaff,
    removeStaff,
  }
}
