// Admin copy for the big chain / local cafe flag (shops.is_chain).
// "Big chain (national)" keeps it apart from the Chain plan (3+ cafes on one account).

export type CafeKindChoice = 'local' | 'chain'

export function cafeKindChoice(isChain: boolean | null | undefined): CafeKindChoice {
  return isChain === true ? 'chain' : 'local'
}

export function markChainLabel(): string {
  return 'Mark as big chain (national)'
}

export function markLocalLabel(): string {
  return 'Mark as local'
}

export function cafeTypeLede(): string {
  return 'Local cafes get a green map pin.'
}

export function cafeTypeOptionLabel(choice: CafeKindChoice): string {
  return choice === 'chain' ? 'Big chain (national)' : 'Local cafe (default)'
}

/** Short stamp for the admin list. */
export function cafeTypeStamp(isChain: boolean | null | undefined): 'Local' | 'Big chain (national)' {
  return isChain === true ? 'Big chain (national)' : 'Local'
}

export function shopChainDoneTitle(isChain: boolean): string {
  return isChain ? 'Marked as big chain (national)' : 'Marked as local'
}

export function shopChainDoneCopy(name: string, isChain: boolean): string {
  return isChain
    ? `${name} now shows a big chain pin on Map.`
    : `${name} now shows a local pin on Map.`
}

export function shopChainErrorFallback(): string {
  return 'Could not change the cafe type. Try again.'
}

export function missingShopChainSqlCopy(message: string): string | null {
  if (!/admin_set_shop_chain|is_chain/i.test(message)) return null
  return 'Apply db/20261210_shop_is_chain.sql in the SQL editor, then try again.'
}

/** admin_set_shop_chain accepts 1-200 ids per call. */
export const SHOP_CHAIN_BATCH_SIZE = 200

/** Split ids into de-duplicated batches the RPC will accept. */
export function chunkShopIds(ids: readonly string[], size = SHOP_CHAIN_BATCH_SIZE): string[][] {
  const unique = [...new Set(ids)]
  const step = Math.max(1, Math.floor(size))
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += step) batches.push(unique.slice(i, i + step))
  return batches
}

function cafeCount(count: number): string {
  return count === 1 ? '1 cafe' : `${count} cafes`
}

export function bulkSelectAllLabel(count: number): string {
  return `Select all ${cafeCount(count)}`
}

export function bulkTickedCountLabel(count: number): string {
  return count === 0 ? 'No cafes selected' : `${cafeCount(count)} selected`
}

export function bulkMarkLabel(isChain: boolean): string {
  return isChain ? 'Mark selected as big chain (national)' : 'Mark selected as local'
}

export function bulkChainConfirmTitle(count: number, isChain: boolean): string {
  return `Mark ${cafeCount(count)} as ${isChain ? 'big chain (national)' : 'local'}?`
}

export function bulkChainConfirmMessage(count: number): string {
  return count === 1
    ? 'Its map pin changes right away.'
    : 'Their map pins change right away.'
}

export function bulkChainDoneTitle(isChain: boolean): string {
  return isChain ? 'Marked as big chain (national)' : 'Marked as local'
}

export function bulkChainDoneCopy(count: number, isChain: boolean): string {
  return `${cafeCount(count)} now ${count === 1 ? 'shows a' : 'show'} ${isChain ? 'big chain' : 'local'} pin${count === 1 ? '' : 's'} on Map.`
}

export function bulkChainNothingCopy(isChain: boolean): string {
  return `Every selected cafe is already ${isChain ? 'a big chain (national)' : 'local'}.`
}

/** Appended to the error when some batches saved before a later one failed. */
export function bulkChainPartialCopy(message: string, saved: number, total: number): string {
  if (saved <= 0) return message
  return `${message} ${saved} of ${total} saved before it stopped; the rest were put back.`
}
