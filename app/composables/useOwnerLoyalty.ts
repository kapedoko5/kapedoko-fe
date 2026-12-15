import type {
  LoyaltyCardDraft,
  LoyaltyCardRow,
  OwnerLoyaltyCard,
  ShopStaffRow,
  StaffInviteCreated,
  StaffInviteRow,
} from '~/types/loyalty'
import { loyaltyCardPayload, loyaltyRewardsPayload, missingLoyaltySqlCopy } from '~/utils/loyalty-cards'
import { uploadPresignedImage } from '~/utils/presign-upload'

/** Owner desk data for stamp cards and counter staff. Every write is an RPC. */

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

function loyaltyError(err: unknown, fallback: string): string {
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

export type SaveOwnerLoyaltyCardInput = {
  draft: LoyaltyCardDraft
  shopIds: string[]
  allCafes: boolean
  /** New background; uploaded as purpose 'stamp-card' before the save. */
  backgroundFile?: File | null
}

export function useOwnerLoyalty() {
  const supabase = useSupabaseClient()
  const cards = useState<OwnerLoyaltyCard[]>('kd-owner-loyalty-cards', () => [])
  const cardsStatus = useState<LoadStatus>('kd-owner-loyalty-status', () => 'idle')
  const invites = useState<StaffInviteRow[]>('kd-owner-staff-invites', () => [])
  const staff = useState<ShopStaffRow[]>('kd-owner-shop-staff', () => [])
  const staffStatus = useState<LoadStatus>('kd-owner-staff-status', () => 'idle')
  const error = useState('kd-owner-loyalty-error', () => '')
  const saving = useState('kd-owner-loyalty-saving', () => false)

  const cardById = (id: string): OwnerLoyaltyCard | null =>
    cards.value.find((card) => card.id === id) ?? null

  const loadCards = async (): Promise<OwnerLoyaltyCard[]> => {
    cardsStatus.value = 'loading'
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('list_my_loyalty_cards')
      if (rpcError) throw rpcError
      cards.value = asArray<OwnerLoyaltyCard>(data)
      cardsStatus.value = 'ready'
      return cards.value
    } catch (err) {
      error.value = loyaltyError(err, 'Could not load stamp cards.')
      cardsStatus.value = 'error'
      throw new Error(error.value)
    }
  }

  const uploadBackground = async (file: File): Promise<string> => {
    try {
      return await uploadPresignedImage(file, 'stamp-card')
    } catch (err) {
      throw new Error(loyaltyError(err, 'Could not upload the card image.'))
    }
  }

  /** Create or update. Returns the saved card from a fresh list (stats included) when it is there. */
  const saveCard = async (input: SaveOwnerLoyaltyCardInput): Promise<OwnerLoyaltyCard | LoyaltyCardRow> => {
    saving.value = true
    error.value = ''
    try {
      let draft = input.draft
      if (input.backgroundFile) {
        const key = await uploadBackground(input.backgroundFile)
        draft = { ...draft, backgroundKey: key }
      }
      const { data, error: rpcError } = await supabase.rpc('save_owner_loyalty_card', {
        p_card: loyaltyCardPayload(draft),
        p_rewards: loyaltyRewardsPayload(draft.rewards),
        p_shop_ids: input.allCafes ? [] : input.shopIds,
        p_all_cafes: input.allCafes,
      })
      if (rpcError) throw rpcError
      const saved = data as LoyaltyCardRow | null
      if (!saved?.id) throw new Error('Could not save this stamp card.')
      try {
        await loadCards()
      } catch {
        // The save went through; a stale list is fine until the next load.
      }
      return cardById(saved.id) ?? saved
    } catch (err) {
      error.value = loyaltyError(err, 'Could not save this stamp card.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const endCard = async (cardId: string): Promise<void> => {
    saving.value = true
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('end_owner_loyalty_card', { p_card_id: cardId })
      if (rpcError) throw rpcError
      const ended = data as LoyaltyCardRow | null
      cards.value = cards.value.map((card) => (
        card.id === cardId
          ? {
              ...card,
              state: 'ended',
              enabled: false,
              cancelled_at: ended?.cancelled_at ?? new Date().toISOString(),
              ends_at: ended?.ends_at ?? card.ends_at,
              can_edit: card.can_edit,
            }
          : card
      ))
    } catch (err) {
      error.value = loyaltyError(err, 'Could not end this stamp card.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  // --- Staff ---

  const loadInvites = async (): Promise<StaffInviteRow[]> => {
    const { data, error: rpcError } = await supabase.rpc('list_my_staff_invites')
    if (rpcError) throw new Error(loyaltyError(rpcError, 'Could not load invite links.'))
    invites.value = asArray<StaffInviteRow>(data)
    return invites.value
  }

  const loadStaff = async (): Promise<ShopStaffRow[]> => {
    const { data, error: rpcError } = await supabase.rpc('list_shop_staff')
    if (rpcError) throw new Error(loyaltyError(rpcError, 'Could not load counter staff.'))
    staff.value = asArray<ShopStaffRow>(data)
    return staff.value
  }

  /** Invites and staff together, for the staff page. */
  const loadStaffDesk = async (): Promise<void> => {
    staffStatus.value = 'loading'
    error.value = ''
    try {
      await Promise.all([loadInvites(), loadStaff()])
      staffStatus.value = 'ready'
    } catch (err) {
      error.value = loyaltyError(err, 'Could not load counter staff.')
      staffStatus.value = 'error'
      throw new Error(error.value)
    }
  }

  /** The raw token is in the result only; it is never listed again. */
  const createInvite = async (shopIds: string[]): Promise<StaffInviteCreated> => {
    saving.value = true
    error.value = ''
    try {
      const { data, error: rpcError } = await supabase.rpc('create_staff_invite', { p_shop_ids: shopIds })
      if (rpcError) throw rpcError
      const created = data as StaffInviteCreated | null
      if (!created?.token) throw new Error('Could not make an invite link.')
      try {
        await loadInvites()
      } catch {
        // The link exists; the list catches up on the next load.
      }
      return created
    } catch (err) {
      error.value = loyaltyError(err, 'Could not make an invite link.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const revokeInvite = async (inviteId: string): Promise<void> => {
    saving.value = true
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('revoke_staff_invite', { p_invite_id: inviteId })
      if (rpcError) throw rpcError
      invites.value = invites.value.map((invite) => (
        invite.id === inviteId
          ? { ...invite, state: 'revoked', revoked_at: new Date().toISOString() }
          : invite
      ))
    } catch (err) {
      error.value = loyaltyError(err, 'Could not revoke this link.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  const removeStaff = async (shopId: string, userId: string): Promise<void> => {
    saving.value = true
    error.value = ''
    try {
      const { error: rpcError } = await supabase.rpc('remove_shop_staff', { p_shop_id: shopId, p_user_id: userId })
      if (rpcError) throw rpcError
      staff.value = staff.value.filter((row) => !(row.shop_id === shopId && row.user_id === userId))
    } catch (err) {
      error.value = loyaltyError(err, 'Could not remove this person.')
      throw new Error(error.value)
    } finally {
      saving.value = false
    }
  }

  return {
    cards,
    cardsStatus,
    invites,
    staff,
    staffStatus,
    error,
    saving,
    cardById,
    loadCards,
    uploadBackground,
    saveCard,
    endCard,
    loadInvites,
    loadStaff,
    loadStaffDesk,
    createInvite,
    revokeInvite,
    removeStaff,
  }
}
