import type { LoyaltyCardDraft, LoyaltyRewardLike } from '../types/loyalty'
import { CAFE_THEME_HEX_RE, CAFE_THEME_STOCK_HEX, cafeThemeContrast, parseCafeThemeHex } from './cafe-theme'
import { LOYALTY_CARD_RATIO } from './loyalty-cards'

/**
 * Presentation helpers shared by LoyaltyCardFace / LoyaltyCardBack / LoyaltyCardPreview
 * (owner builder now, wallet and counter later).
 */

/** Flat ink used for a face without an owner image and for the dark scrim. */
export const LOYALTY_FACE_INK_HEX = '#1C1917'
/** Dark scrim strength over an owner image (flat, not a gradient, so contrast is computable). */
export const LOYALTY_SCRIM_ALPHA = 0.45

export type LoyaltyCardReward = LoyaltyRewardLike & {
  details?: string | null
}

/** What the front of a card shows. */
export type LoyaltyFaceView = {
  name: string
  eventLabel?: string | null
  /** Storage key; resolved with publicObjectUrl + r2PublicBaseUrl. */
  backgroundKey?: string | null
  /** Already-resolved image URL (e.g. a local blob in the builder). Wins over backgroundKey. */
  backgroundSrc?: string | null
  textHex: string
  accentHex: string
  scrim: boolean
  stamps: number
  totalStamps: number
  /** "Kape Uno" or "Kape Uno + 2 more". */
  cafeName?: string | null
  cafeLogoKey?: string | null
  cafeLogoSrc?: string | null
}

/** What the back of a card shows. */
export type LoyaltyBackView = {
  name: string
  accentHex: string
  stamps: number
  totalStamps: number
  rewards: readonly LoyaltyCardReward[]
  startsAt: string
  endsAt: string
  terms?: string | null
  /** Every participating cafe, for the "Good at" line. */
  cafeNames?: readonly string[]
  repeatable?: boolean
}

export type LoyaltyCardView = LoyaltyFaceView & LoyaltyBackView

/** Solid face when there is no owner image: ink or stock, whichever reads better with the text. */
export function loyaltyFaceFillHex(textHex: string): string {
  const text = parseCafeThemeHex(textHex)
  if (!text) return LOYALTY_FACE_INK_HEX
  return cafeThemeContrast(text, LOYALTY_FACE_INK_HEX) >= cafeThemeContrast(text, CAFE_THEME_STOCK_HEX)
    ? LOYALTY_FACE_INK_HEX
    : CAFE_THEME_STOCK_HEX
}

/** `overlay` laid over `base` at `alpha` (0..1), as #RRGGBB. */
export function blendHex(base: string, overlay: string, alpha: number): string {
  const a = parseCafeThemeHex(base)
  const b = parseCafeThemeHex(overlay)
  if (!a || !b) return parseCafeThemeHex(base) ?? LOYALTY_FACE_INK_HEX
  const t = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0))
  const channel = (hex: string, index: number) => Number.parseInt(hex.slice(index, index + 2), 16)
  const mix = (index: number) => Math.round(channel(a, index) * (1 - t) + channel(b, index) * t)
  return `#${[1, 3, 5].map((index) => mix(index).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

/** Average RGB (0..255) as #RRGGBB. */
export function rgbToHex(r: number, g: number, b: number): string {
  const part = (value: number) => Math.round(Math.min(255, Math.max(0, Number.isFinite(value) ? value : 0)))
    .toString(16)
    .padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase()
}

/**
 * The color the card text actually sits on, for the contrast warning.
 * `imageHex` is the image's average color (null when unknown or no image).
 */
export function loyaltyFaceBackdropHex(input: {
  textHex: string
  hasImage: boolean
  imageHex: string | null
  scrim: boolean
}): string | null {
  if (!input.hasImage) return loyaltyFaceFillHex(input.textHex)
  if (!input.imageHex || !CAFE_THEME_HEX_RE.test(input.imageHex)) return null
  return input.scrim ? blendHex(input.imageHex, LOYALTY_FACE_INK_HEX, LOYALTY_SCRIM_ALPHA) : input.imageHex.toUpperCase()
}

/** Ink or white for a check mark on a filled stamp. */
export function loyaltyStampMarkHex(accentHex: string): string {
  const accent = parseCafeThemeHex(accentHex)
  if (!accent) return '#FFFFFF'
  return cafeThemeContrast(accent, LOYALTY_FACE_INK_HEX) >= cafeThemeContrast(accent, '#FFFFFF')
    ? LOYALTY_FACE_INK_HEX
    : '#FFFFFF'
}

/** "Kape Uno", "Kape Uno + 2 more", or null. */
export function loyaltyCafeLine(names: readonly string[]): string | null {
  const clean = names.map((name) => name.trim()).filter(Boolean)
  if (!clean.length) return null
  if (clean.length === 1) return clean[0]!
  return `${clean[0]} + ${clean.length - 1} more`
}

/**
 * Part of an image (in % of its width / height) that a 1.586:1 face shows with
 * `object-fit: cover` centred. Drives the builder's crop guide.
 */
export function loyaltyCoverCrop(
  width: number,
  height: number,
  ratio = LOYALTY_CARD_RATIO,
): { left: number; top: number; width: number; height: number } {
  if (!(width > 0) || !(height > 0) || !(ratio > 0)) return { left: 0, top: 0, width: 100, height: 100 }
  const imageRatio = width / height
  if (imageRatio > ratio) {
    const share = (ratio / imageRatio) * 100
    return { left: round2((100 - share) / 2), top: 0, width: round2(share), height: 100 }
  }
  const share = (imageRatio / ratio) * 100
  return { left: 0, top: round2((100 - share) / 2), width: 100, height: round2(share) }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** Builder preview of a draft: shows a sample of stamps so the grid reads. */
export function loyaltyViewFromDraft(
  draft: LoyaltyCardDraft,
  extras: {
    backgroundSrc?: string | null
    cafeNames?: readonly string[]
    cafeLogoKey?: string | null
    stamps?: number
  } = {},
): LoyaltyCardView {
  const total = Number.isInteger(draft.totalStamps) && draft.totalStamps > 0 ? Math.min(draft.totalStamps, 30) : 0
  const stamps = Math.min(total, Math.max(0, extras.stamps ?? Math.floor(total * 0.4)))
  const cafeNames = extras.cafeNames ?? []
  return {
    name: draft.name.trim() || 'Your stamp card',
    eventLabel: draft.eventLabel.trim() || null,
    backgroundKey: draft.backgroundKey,
    backgroundSrc: extras.backgroundSrc ?? null,
    textHex: parseCafeThemeHex(draft.textHex) ?? '#FFFFFF',
    accentHex: parseCafeThemeHex(draft.accentHex) ?? '#D9793B',
    scrim: draft.scrim,
    stamps,
    totalStamps: total,
    cafeName: loyaltyCafeLine(cafeNames),
    cafeLogoKey: extras.cafeLogoKey ?? null,
    rewards: draft.rewards
      .filter((reward) => Number.isInteger(reward.atStamp) && reward.atStamp >= 1 && reward.atStamp <= total)
      .map((reward) => ({
        at_stamp: reward.atStamp,
        title: reward.title.trim() || 'Reward',
        details: reward.details.trim() || null,
      }))
      .sort((a, b) => a.at_stamp - b.at_stamp),
    startsAt: draft.startsAt,
    endsAt: draft.endsAt,
    terms: draft.terms.trim() || null,
    cafeNames,
    repeatable: draft.repeatable,
  }
}
