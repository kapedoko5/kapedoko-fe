// Admin copy for the big chain / local cafe flag (shops.is_chain).

export type CafeKindChoice = 'local' | 'chain'

export function cafeKindChoice(isChain: boolean | null | undefined): CafeKindChoice {
  return isChain === true ? 'chain' : 'local'
}

export function markChainLabel(): string {
  return 'Mark as big chain'
}

export function markLocalLabel(): string {
  return 'Mark as local'
}

export function cafeTypeLede(): string {
  return 'Local cafes get a green map pin.'
}

export function cafeTypeOptionLabel(choice: CafeKindChoice): string {
  return choice === 'chain' ? 'Big chain' : 'Local cafe (default)'
}

/** Short stamp for the admin list. */
export function cafeTypeStamp(isChain: boolean | null | undefined): 'Local' | 'Chain' {
  return isChain === true ? 'Chain' : 'Local'
}

export function shopChainDoneTitle(isChain: boolean): string {
  return isChain ? 'Marked as big chain' : 'Marked as local'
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
