import {
  downgradeErrorCopy,
  parseChooseResult,
  parseDowngradeStatus,
  type DowngradeCafe,
  type DowngradeStatus,
} from '~/utils/plan-downgrade'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message?: unknown }).message ?? '')
  return ''
}

/**
 * Owner downgrade status (grace, card choice) shared by the desk banner, the
 * plan page and /owner/plan/cards. Wraps my_downgrade_status() and
 * choose_downgrade_cards(). When the SQL is not live yet the status stays null
 * and nothing shows; the picker page reports the error.
 */
export function useDowngradeStatus() {
  const supabase = useSupabaseClient()
  const downgrade = useState<DowngradeStatus | null>('kd-owner-downgrade', () => null)
  const downgradeStatus = useState<LoadStatus>('kd-owner-downgrade-status', () => 'idle')
  const downgradeError = useState('kd-owner-downgrade-error', () => '')
  const choosing = useState('kd-owner-downgrade-choosing', () => false)

  /** `quiet`: background refresh; keeps the current data and status on failure. */
  const loadDowngrade = async (opts: { quiet?: boolean } = {}): Promise<DowngradeStatus | null> => {
    if (!opts.quiet) {
      downgradeStatus.value = 'loading'
      downgradeError.value = ''
    }
    try {
      const { data, error } = await supabase.rpc('my_downgrade_status')
      if (error) throw error
      downgrade.value = parseDowngradeStatus(data)
      downgradeStatus.value = 'ready'
      return downgrade.value
    } catch (err) {
      if (opts.quiet) return downgrade.value
      downgrade.value = null
      downgradeError.value = downgradeErrorCopy(errMessage(err), 'Could not load your stamp card choice. Try again.')
      downgradeStatus.value = 'error'
      return null
    }
  }

  const cafeFor = (shopId: string): DowngradeCafe | null =>
    downgrade.value?.cafes.find((cafe) => cafe.shopId === shopId) ?? null

  /** Save the cards to keep at one cafe. An empty list means "use the default". */
  const chooseCards = async (shopId: string, cardIds: string[]): Promise<{ cafe: DowngradeCafe | null; appliedNow: boolean }> => {
    choosing.value = true
    try {
      const { data, error } = await supabase.rpc('choose_downgrade_cards', {
        p_shop_id: shopId,
        p_card_ids: [...new Set(cardIds)],
      })
      if (error) throw error
      const result = parseChooseResult(data)
      if (result.cafe && downgrade.value) {
        const next = result.cafe
        const cafes = downgrade.value.cafes.map((cafe) => (cafe.shopId === next.shopId ? next : cafe))
        downgrade.value = { ...downgrade.value, cafes, needsChoice: cafes.some((cafe) => cafe.needsChoice) }
      }
      // A shared card can change other cafes too; refresh in the background.
      void loadDowngrade({ quiet: true })
      return result
    } catch (err) {
      throw new Error(downgradeErrorCopy(errMessage(err)))
    } finally {
      choosing.value = false
    }
  }

  return {
    downgrade,
    downgradeStatus,
    downgradeError,
    choosing,
    loadDowngrade,
    cafeFor,
    chooseCards,
  }
}
