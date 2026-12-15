import { LOYALTY_CARD_SELECT } from '~/utils/loyalty-cards'
import { cafeLoyaltyCards, type CafeLoyaltyCard, type CafeLoyaltyCardRow } from '~/utils/loyalty-customer'

/**
 * Live stamp cards at one cafe, read straight from the RLS-readable tables
 * (loyalty_cards + loyalty_card_shops + loyalty_rewards). Works for guests.
 * Results are cached per cafe for the session; a failed read hides the section.
 */

type CafeCardsStatus = 'loading' | 'ready' | 'error'


const inflight = new Map<string, Promise<CafeLoyaltyCard[]>>()

export function useLoyaltyCards() {
  const supabase = useSupabaseClient()
  const byCafe = useState<Record<string, CafeLoyaltyCard[]>>('kd-loyalty-cafe-cards', () => ({}))
  const statusByCafe = useState<Record<string, CafeCardsStatus>>('kd-loyalty-cafe-cards-status', () => ({}))

  const cardsFor = (shopId: string): CafeLoyaltyCard[] => byCafe.value[shopId] ?? []
  const statusFor = (shopId: string): CafeCardsStatus | 'idle' => statusByCafe.value[shopId] ?? 'idle'

  const load = async (shopId: string, options: { force?: boolean } = {}): Promise<CafeLoyaltyCard[]> => {
    if (!shopId) return []
    if (!options.force && statusByCafe.value[shopId] === 'ready') return cardsFor(shopId)
    const pending = inflight.get(shopId)
    if (pending) return pending
    statusByCafe.value = { ...statusByCafe.value, [shopId]: 'loading' }
    const task = (async () => {
      try {
        const { data, error } = await supabase
          .from('loyalty_cards')
          .select(`${LOYALTY_CARD_SELECT}, loyalty_rewards(id, at_stamp, title, details), loyalty_card_shops!inner(shop_id)`)
          .eq('loyalty_card_shops.shop_id', shopId)
          .eq('enabled', true)
          .is('cancelled_at', null)
          // Cards paused by a plan downgrade take no new customers.
          .is('plan_inactive_at', null)
          .limit(10)
        if (error) throw error
        const rows = ((data ?? []) as unknown as (CafeLoyaltyCardRow & { loyalty_card_shops?: unknown })[])
          .map(({ loyalty_card_shops: _shops, ...row }) => row)
        const cards = cafeLoyaltyCards(rows)
        byCafe.value = { ...byCafe.value, [shopId]: cards }
        statusByCafe.value = { ...statusByCafe.value, [shopId]: 'ready' }
        return cards
      } catch {
        // Missing migrations or a network blip: the section simply stays hidden.
        statusByCafe.value = { ...statusByCafe.value, [shopId]: 'error' }
        return []
      } finally {
        inflight.delete(shopId)
      }
    })()
    inflight.set(shopId, task)
    return task
  }

  return { byCafe, cardsFor, statusFor, load }
}
