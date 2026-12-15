import { Capacitor } from '@capacitor/core'
import type { LoyaltyJoinResult, LoyaltyWalletItem } from '~/types/loyalty'
import { authUserId } from '~/utils/auth'
import { missingLoyaltySqlCopy } from '~/utils/loyalty-cards'
import {
  walletActiveCount,
  walletItemForCard,
  walletStampGains,
  walletStampSnapshot,
} from '~/utils/loyalty-customer'

/**
 * The signed-in customer's stamp card wallet (list_my_wallet / join_loyalty_card /
 * archive_wallet_card). Refetches when a `loyalty` notification arrives over the
 * realtime channel useNotifications already owns, and when the app wakes.
 */

type WalletStatus = 'idle' | 'loading' | 'ready' | 'error'

const WAKE_THROTTLE_MS = 5_000

// One set of listeners for the whole app, like useNotifications.
let liveBooted = false
let lastWake = 0
let generation = 0
let inflight: Promise<LoyaltyWalletItem[]> | null = null

function walletError(err: unknown, fallback: string): string {
  const message = err instanceof Error
    ? err.message
    : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : typeof err === 'string'
        ? err
        : ''
  return missingLoyaltySqlCopy(message) ?? (message.trim() || fallback)
}

export function useLoyaltyWallet() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()

  const items = useState<LoyaltyWalletItem[]>('kd-loyalty-wallet', () => [])
  const status = useState<WalletStatus>('kd-loyalty-wallet-status', () => 'idle')
  const error = useState('kd-loyalty-wallet-error', () => '')
  const owner = useState<string | null>('kd-loyalty-wallet-owner', () => null)
  /** When the current items were fetched (ms); loyalty notices newer than this trigger a refetch. */
  const loadedAt = useState('kd-loyalty-wallet-loaded-at', () => 0)
  /** New stamps per enrollment from the latest refetch; `gainsAt` changes on every refetch with gains. */
  const gains = useState<Record<string, number>>('kd-loyalty-wallet-gains', () => ({}))
  const gainsAt = useState('kd-loyalty-wallet-gains-at', () => 0)
  const joiningId = useState<string | null>('kd-loyalty-wallet-joining', () => null)

  const activeCount = computed(() => walletActiveCount(items.value))

  const clear = () => {
    generation += 1
    items.value = []
    status.value = 'idle'
    error.value = ''
    loadedAt.value = 0
    gains.value = {}
    gainsAt.value = 0
    owner.value = null
  }

  const load = async (): Promise<LoyaltyWalletItem[]> => {
    const uid = authUserId(user.value)
    if (!uid) {
      if (owner.value) clear()
      return []
    }
    if (owner.value && owner.value !== uid) clear()
    if (inflight) return inflight
    const ticket = generation
    const previous = status.value === 'ready' ? walletStampSnapshot(items.value) : null
    if (!items.value.length) status.value = 'loading'
    error.value = ''
    const startedAt = Date.now()
    inflight = (async () => {
      try {
        const { data, error: rpcError } = await supabase.rpc('list_my_wallet')
        if (rpcError) throw rpcError
        if (ticket !== generation) return items.value
        const next = Array.isArray(data) ? (data as LoyaltyWalletItem[]) : []
        const found = walletStampGains(previous, next)
        items.value = next
        owner.value = uid
        loadedAt.value = startedAt
        status.value = 'ready'
        if (Object.keys(found).length) {
          gains.value = found
          gainsAt.value = Date.now()
        }
        return next
      } catch (err) {
        if (ticket !== generation) return items.value
        error.value = walletError(err, 'Could not load your stamp cards. Check your connection and try again.')
        status.value = 'error'
        return items.value
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  /** Loads once per account; later calls are free. */
  const ensureLoaded = async () => {
    const uid = authUserId(user.value)
    if (!uid) return []
    if (owner.value === uid && status.value === 'ready') return items.value
    return load()
  }

  const join = async (cardId: string): Promise<LoyaltyJoinResult> => {
    joiningId.value = cardId
    try {
      const { data, error: rpcError } = await supabase.rpc('join_loyalty_card', { p_card_id: cardId })
      if (rpcError) throw rpcError
      await load()
      return data as LoyaltyJoinResult
    } catch (err) {
      throw new Error(walletError(err, 'Could not add this card. Try again.'))
    } finally {
      joiningId.value = null
    }
  }

  /** Hides a card from the wallet; progress is kept and joining again brings it back. */
  const archive = async (enrollmentId: string, archived = true) => {
    const { error: rpcError } = await supabase.rpc('archive_wallet_card', {
      p_enrollment_id: enrollmentId,
      p_archived: archived,
    })
    if (rpcError) throw new Error(walletError(rpcError, 'Could not update your wallet. Try again.'))
    if (archived) items.value = items.value.filter((item) => item.enrollment.id !== enrollmentId)
    await load()
  }

  const itemForCard = (cardId: string) => walletItemForCard(items.value, cardId)

  if (import.meta.client && !liveBooted) {
    liveBooted = true
    const { items: notices } = useNotifications()
    // Detached so the watchers outlive whichever component called this first.
    const scope = effectScope(true)
    scope.run(() => {
      // A loyalty notice newer than the wallet we hold means stamps or vouchers moved.
      watch(
        () => notices.value.find((notice) => notice.category === 'loyalty')?.created_at ?? null,
        (latest) => {
          if (!latest || status.value === 'idle') return
          const at = new Date(latest).getTime()
          if (Number.isFinite(at) && at > loadedAt.value) void load()
        },
      )

      watch(
        () => authUserId(user.value),
        (next) => {
          if (next !== owner.value && owner.value) clear()
        },
      )
    })

    const onWake = () => {
      if (!authUserId(user.value) || status.value === 'idle') return
      const now = Date.now()
      if (now - lastWake < WAKE_THROTTLE_MS) return
      lastWake = now
      void load()
    }
    window.addEventListener('focus', onWake)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onWake()
    })
    if (Capacitor.isNativePlatform()) {
      void import('@capacitor/app')
        .then(({ App }) => App.addListener('appStateChange', ({ isActive }) => {
          if (isActive) onWake()
        }))
        .catch(() => {
          /* focus still refreshes */
        })
    }
  }

  return {
    items,
    status,
    error,
    gains,
    gainsAt,
    joiningId,
    activeCount,
    load,
    ensureLoaded,
    join,
    archive,
    itemForCard,
  }
}
