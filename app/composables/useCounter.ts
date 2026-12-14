import { Preferences } from '@capacitor/preferences'
import type {
  CounterLookupResult,
  CounterShop,
  LoyaltyRedeemResult,
  LoyaltyStampResult,
  StaffInviteAccepted,
} from '~/types/loyalty'
import { authUserId } from '~/utils/auth'
import type { PendingStampKey } from '~/utils/counter'
import {
  COUNTER_NOT_FOUND_COPY,
  COUNTER_SHOP_STORAGE_KEY,
  counterErrorCopy,
  decodeRememberedShop,
  encodeRememberedShop,
  idempotencyKeyFor,
  randomUuid,
  sortCounterShops,
  stampSignature,
} from '~/utils/counter'

/**
 * Cafe counter data. Every call is a security-definer RPC from
 * db/20261212_shop_staff.sql and db/20261213_loyalty_rpcs.sql; errors are
 * rethrown as Error with copy a cashier can act on.
 */

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

/** list_my_counter_shops cache. Short, so a removed staff member loses access soon. */
const SHOPS_TTL_MS = 60_000

function fail(err: unknown, fallback: string): never {
  throw new Error(counterErrorCopy(err, fallback))
}

async function readStored(key: string): Promise<string | null> {
  if (!import.meta.client) return null
  try {
    const { value } = await Preferences.get({ key })
    if (value) return value
  } catch {
    /* fall through to the web key */
  }
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

async function writeStored(key: string, value: string): Promise<void> {
  if (!import.meta.client) return
  try {
    await Preferences.set({ key, value })
  } catch {
    /* localStorage below still remembers on web */
  }
  try {
    window.localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}

export function useCounter() {
  const supabase = useSupabaseClient()
  const { ensureLiveSession } = useAuth()

  const shops = useState<CounterShop[]>('kd-counter-shops', () => [])
  const shopsStatus = useState<LoadStatus>('kd-counter-shops-status', () => 'idle')
  const shopsError = useState('kd-counter-shops-error', () => '')
  const shopsLoaded = useState<{ at: number; userId: string | null }>('kd-counter-shops-at', () => ({ at: 0, userId: null }))
  const pendingStamp = useState<PendingStampKey | null>('kd-counter-pending-stamp', () => null)

  const currentUserId = async (): Promise<string | null> => authUserId(await ensureLiveSession())

  /** Cafes the signed-in person can work. Cached per account for a minute. */
  const loadShops = async (options?: { force?: boolean }): Promise<CounterShop[]> => {
    const userId = await currentUserId()
    if (!userId) {
      shops.value = []
      shopsStatus.value = 'ready'
      shopsLoaded.value = { at: Date.now(), userId: null }
      return []
    }
    if (
      !options?.force
      && shopsStatus.value === 'ready'
      && shopsLoaded.value.userId === userId
      && Date.now() - shopsLoaded.value.at < SHOPS_TTL_MS
    ) {
      return shops.value
    }
    shopsStatus.value = 'loading'
    shopsError.value = ''
    try {
      const { data, error } = await supabase.rpc('list_my_counter_shops')
      if (error) throw error
      shops.value = sortCounterShops(Array.isArray(data) ? (data as CounterShop[]) : [])
      shopsStatus.value = 'ready'
      shopsLoaded.value = { at: Date.now(), userId }
      return shops.value
    } catch (err) {
      shopsStatus.value = 'error'
      shopsError.value = counterErrorCopy(err, 'Could not load your cafes.')
      throw new Error(shopsError.value)
    }
  }

  /** Drop the cache (after accepting an invite, signing out, or losing access). */
  const invalidateShops = () => {
    shopsLoaded.value = { at: 0, userId: null }
    if (shopsStatus.value === 'ready') shopsStatus.value = 'idle'
  }

  const rememberShop = async (shopId: string) => {
    const userId = await currentUserId()
    if (!userId) return
    await writeStored(COUNTER_SHOP_STORAGE_KEY, encodeRememberedShop(userId, shopId))
  }

  const rememberedShop = async (): Promise<string | null> => {
    const userId = await currentUserId()
    return decodeRememberedShop(await readStored(COUNTER_SHOP_STORAGE_KEY), userId)
  }

  const lookup = async (payload: string, shopId: string): Promise<CounterLookupResult> => {
    try {
      const { data, error } = await supabase.rpc('lookup_loyalty_qr', { p_payload: payload, p_shop_id: shopId })
      if (error) throw error
      if (!data || typeof data !== 'object') throw new Error('Could not read that code.')
      return data as CounterLookupResult
    } catch (err) {
      fail(err, 'Could not read that code. Try again.')
    }
  }

  /**
   * Adds stamps. Call once per confirmed action. A retry of the same card,
   * cafe and count reuses the key, so a request that landed before the
   * connection dropped is replayed, not doubled.
   */
  const addStamps = async (payload: string, shopId: string, count: number): Promise<LoyaltyStampResult> => {
    const signature = stampSignature(payload, shopId, count)
    const pending = idempotencyKeyFor(pendingStamp.value, signature, () => randomUuid())
    pendingStamp.value = pending
    try {
      const { data, error } = await supabase.rpc('add_loyalty_stamps', {
        p_token: payload,
        p_shop_id: shopId,
        p_count: count,
        p_idempotency_key: pending.key,
      })
      if (error) throw error
      if (!data || typeof data !== 'object') throw new Error('Could not add stamps. Try again.')
      pendingStamp.value = null
      // Unknown code or another cafe's card: refused, not raised (keeps the throttle count).
      if ((data as { ok?: unknown }).ok === false) throw new Error(COUNTER_NOT_FOUND_COPY)
      return data as LoyaltyStampResult
    } catch (err) {
      // Keep the key: the cashier's retry must be the same request.
      fail(err, 'Could not add stamps. Try again.')
    }
  }

  /** Forget the retry key (new scan, or the cashier changed the count). */
  const clearPendingStamp = () => {
    pendingStamp.value = null
  }

  const undoStamps = async (eventId: string): Promise<LoyaltyStampResult> => {
    try {
      const { data, error } = await supabase.rpc('undo_loyalty_stamps', { p_event_id: eventId })
      if (error) throw error
      if (!data || typeof data !== 'object') throw new Error('Could not undo. Try again.')
      return data as LoyaltyStampResult
    } catch (err) {
      fail(err, 'Could not undo those stamps. Try again.')
    }
  }

  /** Voucher-state refusals come back as { ok: false, reason }; only real failures throw. */
  const redeemVoucher = async (payload: string, shopId: string): Promise<LoyaltyRedeemResult> => {
    try {
      const { data, error } = await supabase.rpc('redeem_loyalty_voucher', {
        p_token_or_code: payload,
        p_shop_id: shopId,
      })
      if (error) throw error
      if (!data || typeof data !== 'object') throw new Error('Could not redeem. Try again.')
      return data as LoyaltyRedeemResult
    } catch (err) {
      fail(err, 'Could not redeem this reward. Try again.')
    }
  }

  /** Throws the raw server message (the join page maps it to a state). */
  const acceptInvite = async (token: string): Promise<StaffInviteAccepted> => {
    const { data, error } = await supabase.rpc('accept_staff_invite', { p_token: token })
    if (error) throw new Error(error.message || 'Could not accept the invite.')
    invalidateShops()
    const result = (data ?? {}) as Partial<StaffInviteAccepted>
    return {
      shop_ids: Array.isArray(result.shop_ids) ? result.shop_ids : [],
      shop_names: Array.isArray(result.shop_names) ? result.shop_names : [],
    }
  }

  return {
    shops,
    shopsStatus,
    shopsError,
    loadShops,
    invalidateShops,
    rememberShop,
    rememberedShop,
    lookup,
    addStamps,
    clearPendingStamp,
    undoStamps,
    redeemVoucher,
    acceptInvite,
  }
}
