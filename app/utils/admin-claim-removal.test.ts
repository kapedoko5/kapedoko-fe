import { describe, expect, test } from 'bun:test'
import {
  claimRemovalReasonState,
  removeClaimDoneCopy,
  removeClaimErrorCopy,
  removeClaimMessage,
} from './admin-claim-removal'

describe('claimRemovalReasonState', () => {
  test('empty and short reasons are invalid with a hint', () => {
    expect(claimRemovalReasonState('').valid).toBe(false)
    expect(claimRemovalReasonState(null).hint).toContain('3 more characters')
    expect(claimRemovalReasonState('ab').hint).toContain('1 more character needed')
  })
  test('trims before counting', () => {
    const s = claimRemovalReasonState('   ab   ')
    expect(s.valid).toBe(false)
    expect(s.trimmed).toBe('ab')
    expect(claimRemovalReasonState('  abc  ')).toMatchObject({ valid: true, trimmed: 'abc', length: 3 })
  })
  test('upper bound at 500', () => {
    expect(claimRemovalReasonState('a'.repeat(500)).valid).toBe(true)
    const over = claimRemovalReasonState('a'.repeat(501))
    expect(over.valid).toBe(false)
    expect(over.hint).toContain('1 character over')
  })
})

describe('copy', () => {
  test('message names the owner or falls back', () => {
    expect(removeClaimMessage('Ana')).toContain('Ana loses access')
    expect(removeClaimMessage('  ')).toContain('The owner loses access')
  })
  test('done copy', () => {
    expect(removeClaimDoneCopy('Beans')).toBe('Beans no longer has an owner.')
  })
  test('error copy', () => {
    expect(removeClaimErrorCopy(new Error('Not allowed'))).toBe('Not allowed')
    expect(removeClaimErrorCopy(new Error('  '))).toContain('Could not remove')
    expect(removeClaimErrorCopy('function admin_remove_shop_claim does not exist')).toContain('not applied')
    expect(removeClaimErrorCopy(undefined)).toContain('Could not remove')
  })
})
