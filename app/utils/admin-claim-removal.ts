/**
 * Copy and validation for the admin "Remove claim" action.
 *
 * @example
 * claimRemovalReasonState('  no  ') // { valid: false, trimmed: 'no', hint: '1 more character needed' ... }
 */

export const CLAIM_REMOVAL_REASON_MIN = 3
export const CLAIM_REMOVAL_REASON_MAX = 500

export type ClaimRemovalReasonState = {
  valid: boolean
  trimmed: string
  length: number
  hint: string
}

export function claimRemovalReasonState(raw: string | null | undefined): ClaimRemovalReasonState {
  const trimmed = (raw ?? '').trim()
  const length = trimmed.length
  if (length < CLAIM_REMOVAL_REASON_MIN) {
    const need = CLAIM_REMOVAL_REASON_MIN - length
    return {
      valid: false,
      trimmed,
      length,
      hint: `${need} more character${need === 1 ? '' : 's'} needed. ${length}/${CLAIM_REMOVAL_REASON_MAX}`,
    }
  }
  if (length > CLAIM_REMOVAL_REASON_MAX) {
    const over = length - CLAIM_REMOVAL_REASON_MAX
    return {
      valid: false,
      trimmed,
      length,
      hint: `${over} character${over === 1 ? '' : 's'} over the limit. ${length}/${CLAIM_REMOVAL_REASON_MAX}`,
    }
  }
  return { valid: true, trimmed, length, hint: `${length}/${CLAIM_REMOVAL_REASON_MAX}` }
}

export function removeClaimLabel(): string {
  return 'Remove claim'
}

export function removeClaimBusyLabel(): string {
  return 'Removing…'
}

export function removeClaimTitle(cafeName: string): string {
  return `Remove the claim on ${cafeName}?`
}

export function removeClaimMessage(ownerName?: string | null): string {
  const who = (ownerName ?? '').trim() || 'The owner'
  return `${who} loses access to hours, contact, and the logo, and is notified with your reason. The cafe stays published and shows as unclaimed.`
}

export function removeClaimDoneCopy(cafeName: string): string {
  return `${cafeName} no longer has an owner.`
}

export function removeClaimErrorCopy(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const message = raw.trim()
  if (!message) return 'Could not remove this claim. Try again.'
  if (/admin_remove_shop_claim|schema cache|does not exist/i.test(message)) {
    return 'The remove-claim SQL is not applied yet. Apply it in the SQL editor, then try again.'
  }
  return message
}
