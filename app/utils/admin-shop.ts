import { addressError, cafeNameError } from './identity'
import { isValidWeeklyHours } from './hours'
import { isValidPhone } from './phone'
import { logoFileError } from './logo'
import { menuPriceError } from './admin-vibe-tags'
import { markChainLabel, markLocalLabel } from './admin-shop-chain'
import type { ShopStatus, WeeklyHours } from '../types/shop'

export function shopStatusWord(status: ShopStatus): string {
  if (status === 'approved') return 'Approved'
  if (status === 'pending') return 'Pending'
  if (status === 'hidden') return 'Hidden'
  return 'Rejected'
}

export interface AdminCafeInput {
  name: string
  address: string
  lat: number | null
  lng: number | null
  phone: string
  hours: WeeklyHours | null
  logoFile: File | null
  price?: string
}

export function isValidLatitude(value: number | null | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90
}

export function isValidLongitude(value: number | null | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180
}

export function adminCafeErrors(input: AdminCafeInput): {
  name: string | null
  address: string | null
  pin: string | null
  phone: string | null
  hours: string | null
  logo: string | null
  price: string | null
} {
  const phone = input.phone.trim()
  return {
    name: cafeNameError(input.name),
    address: addressError(input.address),
    pin: isValidLatitude(input.lat) && isValidLongitude(input.lng) ? null : 'Pin the cafe on the map.',
    phone: !phone || isValidPhone(phone) ? null : 'Use a phone number like 0917 123 4567.',
    hours: isValidWeeklyHours(input.hours) ? null : 'Check the opening hours and try again.',
    logo: logoFileError(input.logoFile),
    price: menuPriceError(input.price ?? ''),
  }
}

export function adminCafeHasErrors(input: AdminCafeInput): boolean {
  return Object.values(adminCafeErrors(input)).some(Boolean)
}

const ADMIN_ASSET_KEY = /^(shop-logos|shop-photos|shop-posters|ad-banners|audit-photos|event-images|badge-icons|amenity-proofs|stamp-cards)\/[A-Za-z0-9][A-Za-z0-9/_.:-]*$/
const ADMIN_ASSET_KEY_LIMIT = 80

export function uniqueDeletableAdminObjectKeys(value: unknown, limit = ADMIN_ASSET_KEY_LIMIT): string[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  const seen = new Set<string>()
  const keys: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const key = item.trim().replace(/^\/+/, '')
    if (!key || !ADMIN_ASSET_KEY.test(key) || seen.has(key)) continue
    seen.add(key)
    keys.push(key)
    if (keys.length >= limit) break
  }
  return keys
}

export function parseDeletedAdminShop(data: unknown): { id: string; name: string; objectKeys: string[] } | null {
  const row = Array.isArray(data) ? data[0] : data
  const parsed = typeof row === 'string'
    ? (() => {
      try {
        return JSON.parse(row) as unknown
      }
      catch {
        return null
      }
    })()
    : row
  if (!parsed || typeof parsed !== 'object') return null
  const rec = parsed as Record<string, unknown>
  const id = typeof rec.id === 'string' ? rec.id : ''
  const name = typeof rec.name === 'string' ? rec.name : ''
  if (!id) return null
  return {
    id,
    name,
    objectKeys: uniqueDeletableAdminObjectKeys(rec.object_keys ?? rec.objectKeys),
  }
}

export function missingDeleteAdminShopCopy(message: string): string | null {
  if (!/schema cache|does not exist|delete_admin_shop/i.test(message)) return null
  return 'Apply db/20261026_delete_admin_shop.sql in the SQL editor, then try again.'
}

export function missingAdminCafeMediaSqlCopy(message: string): string | null {
  if (!/schema cache|does not exist|publish_admin_poster|end_admin_poster|p_gallery_object_keys|gallery_object_keys|shop_posters|live_shop_posters/i.test(message)) {
    return null
  }
  return 'Apply db/20261114_owner_cafe_media.sql and db/20261117_admin_cafe_media.sql in the SQL editor, then try again.'
}

export function missingMenuPriceSqlCopy(message: string): string | null {
  if (!/p_menu_price_php|menu_price_php|sync_budget_friendly_vibe/i.test(message)) {
    return null
  }
  return 'Apply db/20261124_menu_price_budget_vibe.sql in the SQL editor, then try again.'
}

export function adminCafePosterLede(): string {
  return 'One poster on this cafe’s page. Not a Home banner.'
}

export function adminCafePhotosLede(): string {
  return 'Up to 8 photos. Visitors see these on the cafe page.'
}

export function adminCafePosterEmptyCopy(): string {
  return 'No poster hanging yet. Choose a file and save to hang one.'
}

export function adminCafePosterCurrentCopy(): string {
  return 'Using the current poster. Choose a file only to replace it.'
}

export function adminTakeDownPosterTitle(name: string): string {
  return `Take down the poster at ${name}?`
}

export function adminTakeDownPosterMessage(): string {
  return 'It leaves that cafe’s page immediately. Featured photos stay.'
}

export function deleteCafeTitle(name: string): string {
  return `Delete ${name}?`
}

export function deleteCafeMessage(): string {
  return 'This removes the listing from Home, Map, and the admin desk. Reviews, visits, and unused photos go with it. It cannot be undone.'
}

export function deleteCafeAction(): string {
  return 'Delete cafe'
}

export function deleteCafeBusyLabel(): string {
  return 'Deleting…'
}

export function deleteCafeDoneCopy(name: string): string {
  return `${name} was deleted.`
}

export type CafeDeskAction =
  | 'edit'
  | 'publish'
  | 'unpublish'
  | 'approve'
  | 'reject'
  | 'mark-chain'
  | 'mark-local'
  | 'delete'

/** Actions that open the confirm dialog. Edit navigates; the type flips save at once. */
export type CafeDeskConfirmAction = Exclude<CafeDeskAction, 'edit' | 'mark-chain' | 'mark-local'>

export function cafeDeskActions(status: ShopStatus, isChain?: boolean | null): CafeDeskAction[] {
  const actions: CafeDeskAction[] = ['edit']
  if (status === 'pending') actions.push('approve', 'reject')
  if (status === 'hidden') actions.push('publish')
  if (status === 'approved') actions.push('unpublish')
  actions.push(isChain === true ? 'mark-local' : 'mark-chain')
  actions.push('delete')
  return actions
}

export function cafeDeskActionLabel(action: CafeDeskAction): string {
  if (action === 'edit') return 'Edit'
  if (action === 'mark-chain') return markChainLabel()
  if (action === 'mark-local') return markLocalLabel()
  if (action === 'publish') return 'Publish'
  if (action === 'unpublish') return 'Unpublish'
  if (action === 'approve') return 'Approve'
  if (action === 'reject') return 'Reject'
  return 'Delete'
}

export function cafeDeskActionTone(action: CafeDeskAction): 'default' | 'danger' {
  return action === 'delete' || action === 'reject' || action === 'unpublish' ? 'danger' : 'default'
}

export function cafeDeskConfirmTitle(action: CafeDeskConfirmAction, name: string): string {
  if (action === 'publish') return `Publish ${name}?`
  if (action === 'unpublish') return `Unpublish ${name}?`
  if (action === 'approve') return `Approve ${name}?`
  if (action === 'reject') return `Reject ${name}?`
  return deleteCafeTitle(name)
}

export function cafeDeskConfirmMessage(action: CafeDeskConfirmAction): string {
  if (action === 'publish' || action === 'approve') return 'It goes live on Home and Map.'
  if (action === 'unpublish') return 'It leaves Home and Map until you publish it again.'
  if (action === 'reject') return 'It stays off Home and Map. Say why.'
  return deleteCafeMessage()
}

export function cafeDeskConfirmAction(action: CafeDeskConfirmAction): string {
  if (action === 'publish') return 'Publish'
  if (action === 'unpublish') return 'Unpublish'
  if (action === 'approve') return 'Approve'
  if (action === 'reject') return 'Reject cafe'
  return deleteCafeAction()
}

export function cafeDeskBusyLabel(action: CafeDeskConfirmAction): string {
  if (action === 'publish') return 'Publishing…'
  if (action === 'unpublish') return 'Unpublishing…'
  if (action === 'approve') return 'Approving…'
  if (action === 'reject') return 'Rejecting…'
  return deleteCafeBusyLabel()
}

export function cafeDeskDoneCopy(action: CafeDeskConfirmAction, name: string): string {
  if (action === 'publish' || action === 'approve') return `${name} is on Home and Map.`
  if (action === 'unpublish') return `${name} left Home and Map.`
  if (action === 'reject') return `${name} stays off Home and Map.`
  return deleteCafeDoneCopy(name)
}

function bulkCafeCount(count: number): string {
  return count === 1 ? '1 cafe' : `${count} cafes`
}

/** Only hidden cafes can be published; others in the ticked set are skipped. */
export function bulkPublishTargets<T extends { status: ShopStatus }>(shops: T[]): T[] {
  return shops.filter((shop) => shop.status === 'hidden')
}

export function bulkPublishLabel(count: number): string {
  return count > 0 ? `Publish ${count} selected` : 'Publish selected'
}

export function bulkPublishNothingCopy(): string {
  return 'None of the selected cafes are hidden, so there is nothing to publish.'
}

export function bulkPublishConfirmTitle(count: number): string {
  return `Publish ${bulkCafeCount(count)}?`
}

export function bulkPublishConfirmMessage(count: number, skipped: number): string {
  const live = count === 1 ? 'It goes' : 'They go'
  const base = `${live} live on Home and Map.`
  if (skipped <= 0) return base
  return `${base} ${bulkCafeCount(skipped)} ${skipped === 1 ? 'is' : 'are'} not hidden and will be skipped.`
}

export function bulkPublishDoneCopy(count: number): string {
  return count === 1 ? '1 cafe is on Home and Map.' : `${count} cafes are on Home and Map.`
}

export function cafeDeskConfirmVariant(action: CafeDeskConfirmAction): 'default' | 'destructive' {
  return action === 'delete' || action === 'reject' || action === 'unpublish' ? 'destructive' : 'default'
}
