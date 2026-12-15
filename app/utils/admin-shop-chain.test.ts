import { describe, expect, test } from 'bun:test'
import {
  bulkChainConfirmMessage,
  bulkChainConfirmTitle,
  bulkChainDoneCopy,
  bulkChainPartialCopy,
  bulkSelectAllLabel,
  bulkTickedCountLabel,
  chunkShopIds,
  cafeKindChoice,
  cafeTypeLede,
  cafeTypeOptionLabel,
  cafeTypeStamp,
  markChainLabel,
  markLocalLabel,
  missingShopChainSqlCopy,
  shopChainDoneCopy,
  shopChainDoneTitle,
} from './admin-shop-chain'
import { cafeDeskActionLabel, cafeDeskActions, cafeDeskActionTone } from './admin-shop'

describe('admin cafe type copy', () => {
  test('local is the default choice', () => {
    expect(cafeKindChoice(undefined)).toBe('local')
    expect(cafeKindChoice(null)).toBe('local')
    expect(cafeKindChoice(false)).toBe('local')
    expect(cafeKindChoice(true)).toBe('chain')
    expect(cafeTypeOptionLabel('local')).toBe('Local cafe (default)')
    expect(cafeTypeOptionLabel('chain')).toBe('Big chain (national)')
    expect(cafeTypeLede()).toBe('Local cafes get a green map pin.')
    expect(cafeTypeStamp(null)).toBe('Local')
    expect(cafeTypeStamp(true)).toBe('Big chain (national)')
  })

  test('labels and success copy', () => {
    expect(markChainLabel()).toBe('Mark as big chain (national)')
    expect(markLocalLabel()).toBe('Mark as local')
    expect(shopChainDoneTitle(true)).toBe('Marked as big chain (national)')
    expect(shopChainDoneTitle(false)).toBe('Marked as local')
    expect(shopChainDoneCopy('Tasa & Tala', false)).toBe('Tasa & Tala now shows a local pin on Map.')
    expect(shopChainDoneCopy('Starbucks Marikina', true)).toBe('Starbucks Marikina now shows a big chain pin on Map.')
  })

  test('points at the migration when the RPC or column is missing', () => {
    expect(missingShopChainSqlCopy('Could not find the function public.admin_set_shop_chain(p_is_chain, p_shop_ids) in the schema cache'))
      .toBe('Apply db/20261210_shop_is_chain.sql in the SQL editor, then try again.')
    expect(missingShopChainSqlCopy('column shops.is_chain does not exist')).toMatch(/20261210_shop_is_chain/)
    expect(missingShopChainSqlCopy('Admin only')).toBeNull()
    expect(missingShopChainSqlCopy('')).toBeNull()
  })
})

describe('cafe desk type actions', () => {
  test('shows whichever flip applies', () => {
    expect(cafeDeskActions('approved', false)).toContain('mark-chain')
    expect(cafeDeskActions('approved', false)).not.toContain('mark-local')
    expect(cafeDeskActions('approved', null)).toContain('mark-chain')
    expect(cafeDeskActions('approved', true)).toContain('mark-local')
    expect(cafeDeskActions('approved', true)).not.toContain('mark-chain')
    expect(cafeDeskActions('hidden', true)).toEqual(['edit', 'publish', 'mark-local', 'delete'])
  })

  test('labels flips and keeps them out of the danger tone', () => {
    expect(cafeDeskActionLabel('mark-chain')).toBe('Mark as big chain (national)')
    expect(cafeDeskActionLabel('mark-local')).toBe('Mark as local')
    expect(cafeDeskActionTone('mark-chain')).toBe('default')
    expect(cafeDeskActionTone('mark-local')).toBe('default')
  })
})

describe('bulk cafe type helpers', () => {
  test('chunks into batches of 200 and de-duplicates', () => {
    const ids = Array.from({ length: 450 }, (_, i) => `id-${i}`)
    const batches = chunkShopIds([...ids, 'id-0'])
    expect(batches.map((b) => b.length)).toEqual([200, 200, 50])
    expect(chunkShopIds([])).toEqual([])
    expect(chunkShopIds(['a', 'b', 'c'], 2)).toEqual([['a', 'b'], ['c']])
  })

  test('copy states the count and resulting kind', () => {
    expect(bulkSelectAllLabel(87)).toBe('Select all 87 cafes')
    expect(bulkSelectAllLabel(1)).toBe('Select all 1 cafe')
    expect(bulkTickedCountLabel(0)).toBe('No cafes selected')
    expect(bulkChainConfirmTitle(87, true)).toBe('Mark 87 cafes as big chain (national)?')
    expect(bulkChainConfirmTitle(1, false)).toBe('Mark 1 cafe as local?')
    expect(bulkChainConfirmMessage(87)).toBe('Their map pins change right away.')
    expect(bulkChainDoneCopy(3, false)).toBe('3 cafes now show local pins on Map.')
    expect(bulkChainDoneCopy(1, true)).toBe('1 cafe now shows a big chain pin on Map.')
  })

  test('partial failure copy only mentions saved batches when some saved', () => {
    expect(bulkChainPartialCopy('Boom.', 0, 300)).toBe('Boom.')
    expect(bulkChainPartialCopy('Boom.', 200, 300)).toContain('200 of 300 saved')
  })
})
