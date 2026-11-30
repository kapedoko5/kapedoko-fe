// Brand book data for /utils/brand-book. Every value mirrors a token in
// app/assets/css/tokens.css or app/assets/css/hallmark/tokens.css (brand-book.test.ts
// checks the hex values against those files). The page paints swatches from the CSS
// variables and only uses these hex strings for labels and copy-to-clipboard.

import { contrastRatio } from './vibe-contrast'

export type BrandColorGroup = 'primary' | 'accent' | 'neutral' | 'semantic' | 'legacy'

export interface BrandColor {
  name: string
  /** The CSS variable the swatch paints from. */
  cssVar: string
  /** Aliases that resolve to the same value. */
  aliases?: string[]
  hex: string
  group: BrandColorGroup
  role: string
  /** Readable text color on this fill (ink or white / stock). */
  onColor: 'ink' | 'stock'
}

export const BRAND_COLORS: BrandColor[] = [
  {
    name: 'Teal',
    cssVar: '--kd-primary',
    aliases: ['--color-focus', '--color-success', '--kd-success', 'hsl(var(--primary))'],
    hex: '#1F6F6B',
    group: 'primary',
    role: 'Brand chrome: wordmark, links, focus rings, active tab labels, partner badges.',
    onColor: 'stock',
  },
  {
    name: 'Orange',
    cssVar: '--kd-accent',
    aliases: ['--color-accent', 'hsl(var(--secondary))'],
    hex: '#D9793B',
    group: 'accent',
    role: 'Action fills, active filter chips, the tab mark, amenity icons, stickers. Ink text on top.',
    onColor: 'ink',
  },
  {
    name: 'Ink',
    cssVar: '--kd-ink',
    aliases: ['--color-ink', '--color-accent-ink', '--kd-open'],
    hex: '#1C1917',
    group: 'neutral',
    role: 'All reading text, cafe names, hairline borders (as a mix), sticker outlines.',
    onColor: 'stock',
  },
  {
    name: 'Shelf',
    cssVar: '--kd-shelf',
    aliases: ['--color-paper'],
    hex: '#F2F2F2',
    group: 'neutral',
    role: 'The page field: shelf, header, filters, the tab bar, the web landing.',
    onColor: 'ink',
  },
  {
    name: 'Matte stock',
    cssVar: '--kd-stock',
    aliases: ['--color-paper-2'],
    hex: '#FAF8F5',
    group: 'neutral',
    role: 'Bag-label faces, cards, demo bags, proof sheet. Never the page field.',
    onColor: 'ink',
  },
  {
    name: 'White',
    cssVar: '--kd-white',
    hex: '#FFFFFF',
    group: 'neutral',
    role: 'Map pin strokes and labels, skeleton shimmer, text on teal.',
    onColor: 'ink',
  },
  {
    name: 'Gray',
    cssVar: '--kd-gray',
    hex: '#D9D3C8',
    group: 'neutral',
    role: 'Warm gray for quiet fills and dividers in the app.',
    onColor: 'ink',
  },
  {
    name: 'Placeholder',
    cssVar: '--kd-placeholder',
    hex: '#D9D9D9',
    group: 'neutral',
    role: 'Empty image and logo slots. A screen fill, not a brand swatch.',
    onColor: 'ink',
  },
  {
    name: 'Brick',
    cssVar: '--kd-destructive',
    aliases: ['--color-error', 'hsl(var(--destructive))'],
    hex: '#8C3A2F',
    group: 'semantic',
    role: 'Closed line under a cafe name, errors, destructive actions.',
    onColor: 'stock',
  },
  {
    name: 'Success',
    cssVar: '--kd-success',
    aliases: ['--color-success'],
    hex: '#1F6F6B',
    group: 'semantic',
    role: 'Same value as Teal. Confirmations and verified states.',
    onColor: 'stock',
  },
  {
    name: 'Coffee brown',
    cssVar: '--kd-band',
    aliases: ['--kd-rule', '--kd-closed'],
    hex: '#6F4E37',
    group: 'legacy',
    role: 'Older brown kept for CafeCard small-text call sites until they migrate.',
    onColor: 'stock',
  },
  {
    name: 'Cream',
    cssVar: '--kd-secondary',
    hex: '#EFE4D6',
    group: 'legacy',
    role: 'Older cream fill. Not the same as the shadcn --secondary (orange).',
    onColor: 'ink',
  },
  {
    name: 'Enamel',
    cssVar: '--kd-enamel',
    hex: '#F6F1E8',
    group: 'legacy',
    role: 'Older warm field (still the shadcn --background). Not for page fields or labels.',
    onColor: 'ink',
  },
  {
    name: 'Chrome',
    cssVar: '--kd-chrome',
    hex: '#EFEAE2',
    group: 'legacy',
    role: 'Older warm chrome fill.',
    onColor: 'ink',
  },
]

export const BRAND_COLOR_GROUPS: { id: BrandColorGroup, title: string, note: string }[] = [
  { id: 'primary', title: 'Primary', note: 'Teal is the brand. It owns chrome and links, not button fills.' },
  { id: 'accent', title: 'Accent', note: 'Orange is for doing things: fills, marks, highlights.' },
  { id: 'neutral', title: 'Ink and paper', note: 'Ink reads. Shelf is the field. Stock is the label face.' },
  { id: 'semantic', title: 'Semantic', note: 'States reuse the brand set. There is no separate warning yellow.' },
  { id: 'legacy', title: 'Legacy tokens', note: 'Still defined in tokens.css and used in older screens. Do not use in new marketing work.' },
]

/** Mixes derived from ink, as defined in hallmark/tokens.css and tokens.css. */
export interface DerivedColor {
  name: string
  cssVar: string
  recipe: string
  role: string
}

export const DERIVED_COLORS: DerivedColor[] = [
  { name: 'Ink 2', cssVar: '--color-ink-2', recipe: 'ink 72% on shelf', role: 'Secondary reading: notes, captions.' },
  { name: 'Muted', cssVar: '--color-muted', recipe: 'ink 58% on shelf', role: 'Quiet labels and scrollbars.' },
  { name: 'Rule', cssVar: '--color-rule', recipe: 'ink 28%, transparent', role: 'Visible hairlines.' },
  { name: 'Rule 2', cssVar: '--color-rule-2', recipe: 'ink 12%, transparent', role: 'Section dividers and the header hairline.' },
  { name: 'Ink 10', cssVar: '--kd-ink-10', recipe: 'ink 10%, transparent', role: 'Faint fills in the app.' },
  { name: 'Shadow', cssVar: '--kd-shadow', recipe: 'black 10%, transparent', role: 'Map pins only. Print surfaces stay flat.' },
]

export interface TypeStep {
  name: string
  token: string
  value: string
  weight: 400 | 700
  lineHeight: number
  tracking?: string
  use: string
  sample: string
}

/** Landing scale (hallmark/tokens.css) plus the in-app sizes from DESIGN.md. */
export const TYPE_SCALE: TypeStep[] = [
  { name: 'Display', token: '--text-display', value: 'clamp(2rem, 7vw, 4.15rem)', weight: 700, lineHeight: 1.02, tracking: '-0.035em', use: 'One offer per page on web.', sample: 'Filter your next brew.' },
  { name: 'Section', token: '--text-section', value: 'clamp(1.75rem, 3vw, 2.75rem)', weight: 700, lineHeight: 1.06, tracking: '-0.035em', use: 'Section heads on the landing.', sample: 'Plug in. Stay a while.' },
  { name: 'Title XL', token: '--text-xl', value: '1.5625rem', weight: 700, lineHeight: 1.1, tracking: '-0.035em', use: 'Card titles, step names.', sample: 'Stamp your must-haves' },
  { name: 'Cafe name', token: '1.325rem', value: '1.325rem', weight: 700, lineHeight: 1.05, tracking: '-0.03em', use: 'The name on every bag label in the app.', sample: 'Kapihan sa Kanto' },
  { name: 'Large', token: '--text-lg', value: '1.25rem', weight: 700, lineHeight: 1.2, use: 'Count stamps and numbered steps.', sample: '6 → 2' },
  { name: 'Lead', token: '--text-lead', value: '1.05rem', weight: 400, lineHeight: 1.4, use: 'The sentence under a headline.', sample: 'Find the seat before you buy the drink.' },
  { name: 'Title', token: '--text-title', value: '1.05rem', weight: 700, lineHeight: 1.2, use: 'Buttons and print links.', sample: 'Open the app' },
  { name: 'Body', token: '--text-md', value: '1rem', weight: 400, lineHeight: 1.55, use: 'Reading copy on web.', sample: 'Every cafe prints Hours, WiFi, and Outlets in words, plus its vibe.' },
  { name: 'Small', token: '--text-sm', value: '0.875rem', weight: 700, lineHeight: 1.15, use: 'Sticker words, notes.', sample: 'Quiet corner' },
  { name: 'Caption', token: '--text-xs', value: '0.8125rem', weight: 400, lineHeight: 1.3, use: 'Dates, fine print.', sample: 'Sample bags. Not listed shops.' },
  { name: 'Label', token: '0.75rem', value: '0.75rem', weight: 400, lineHeight: 1.3, use: 'Origin lines, filter chips in the app.', sample: 'Sample · Quezon City' },
]

export const SPACE_SCALE = [
  { token: '--space-3xs', px: 2 },
  { token: '--space-2xs', px: 4 },
  { token: '--space-xs', px: 8 },
  { token: '--space-sm', px: 12 },
  { token: '--space-md', px: 16 },
  { token: '--space-lg', px: 24 },
  { token: '--space-xl', px: 40 },
  { token: '--space-2xl', px: 64 },
  { token: '--space-3xl', px: 96 },
] as const

export const RADII = [
  { name: 'Label', token: '--radius-card', value: '16px', use: 'Bags, chips, buttons, panels. Also --radius-pill: there are no true pills.' },
  { name: 'Sticker', token: '12px', value: '12px', use: 'Die-cut stickers on the landing.' },
  { name: 'Logo slot', token: '--radius-logo', value: '8px', use: 'Cafe logo slots, count stamps, vibe tags.' },
  { name: 'Square', token: '0', value: '0', use: 'Search underline, tab bar, header.' },
] as const

export const BORDERS = [
  { name: 'Section hairline', css: '1px solid var(--color-rule-2)', note: 'ink 12%' },
  { name: 'Chip', css: '1px solid color-mix(in srgb, var(--color-ink) 22%, transparent)', note: 'ink 22%' },
  { name: 'Bag label', css: '1px solid color-mix(in srgb, var(--color-ink) 34%, transparent)', note: 'ink 34%' },
  { name: 'Sticker', css: '1.5px solid var(--color-ink)', note: 'solid ink' },
  { name: 'Stamp panel', css: '2px solid var(--color-ink)', note: 'solid ink' },
] as const

export const ELEVATION = [
  { name: 'Rest', css: 'none', note: '--shadow-card is none. Depth comes from the border and the flat face.' },
  { name: 'Hover', css: 'inset 0 0 0 1px color-mix(in srgb, var(--color-ink) 18%, transparent)', note: 'A press ring, fine pointers only.' },
  { name: 'Press', css: 'inset 0 3px 0 color-mix(in srgb, var(--color-ink) 22%, transparent)', note: 'A stamp press. Buttons also scale to 0.98.' },
  { name: 'Map pin', css: '0 3px 5px var(--kd-shadow)', note: 'Drop shadow, map markers only (as a filter).' },
] as const

export interface VoicePair {
  do: string
  dont: string
  why: string
}

/** Do lines are shipped landing copy. Don't lines are drafts the landing replaced or dropped. */
export const VOICE_PAIRS: VoicePair[] = [
  { do: 'Filter your next brew.', dont: 'Find a cafe you can actually work from', why: 'Short, active, a little playful. Ends with a period.' },
  { do: 'Plug in. Stay a while.', dont: 'Choose a cafe you can work from', why: 'Say what the visitor gets, not what the product does.' },
  { do: 'Three stamps to a good seat.', dont: 'Scan nearby shops', why: 'Use our own words: shelf, bag, stamp, seat.' },
  { do: 'No account needed to browse.', dont: 'Help us improve KapéDoko?', why: 'Lead with what is free and easy. Do not ask for favors up front.' },
  { do: 'WiFi and outlets stay unconfirmed until enough reviews say so.', dont: 'Thousands of verified cafes!', why: 'Never invent counts or testimonials. Show numbers only from a live source.' },
]

export const VOICE_TRAITS = [
  { name: 'Practical', body: 'Hours, WiFi, Outlets, in words. The facts a laptop person checks first.' },
  { name: 'Warm', body: 'Coffee-shop talk: a good seat, a 3pm refill, a quiet corner.' },
  { name: 'Honest', body: 'Unconfirmed until reviewed. Sample cafes say “Sample”. Closed prints Closed.' },
] as const

export const HEADLINES = [
  'Filter your next brew.',
  'Plug in. Stay a while.',
  "What's your vibe?",
  'Three stamps to a good seat.',
  'Checked by people who actually sat there.',
  'Your next good seat is one tap away.',
] as const

export interface ContrastPair {
  label: string
  fg: string
  bg: string
  fgVar: string
  bgVar: string
  verdict: 'do' | 'dont'
  note: string
}

const hex = (name: string) => BRAND_COLORS.find((color) => color.name === name)!.hex

export const COLOR_USAGE: ContrastPair[] = [
  { label: 'Ink on orange', fg: hex('Ink'), bg: hex('Orange'), fgVar: '--kd-ink', bgVar: '--kd-accent', verdict: 'do', note: 'Buttons, active chips, stamps.' },
  { label: 'Ink on stock', fg: hex('Ink'), bg: hex('Matte stock'), fgVar: '--kd-ink', bgVar: '--kd-stock', verdict: 'do', note: 'All reading text.' },
  { label: 'Teal on shelf', fg: hex('Teal'), bg: hex('Shelf'), fgVar: '--kd-primary', bgVar: '--kd-shelf', verdict: 'do', note: 'Links and brand chrome.' },
  { label: 'Stock on teal', fg: hex('Matte stock'), bg: hex('Teal'), fgVar: '--kd-stock', bgVar: '--kd-primary', verdict: 'do', note: 'Teal stickers and partner badges.' },
  { label: 'Orange on stock', fg: hex('Orange'), bg: hex('Matte stock'), fgVar: '--kd-accent', bgVar: '--kd-stock', verdict: 'dont', note: 'Fails AA for text. Use orange for fills and icons.' },
  { label: 'Stock on orange', fg: hex('Matte stock'), bg: hex('Orange'), fgVar: '--kd-stock', bgVar: '--kd-accent', verdict: 'dont', note: 'Fails AA. Put ink on orange instead.' },
]

export const AA_TEXT = 4.5

export function pairContrast(pair: Pick<ContrastPair, 'fg' | 'bg'>): number {
  return Math.round(contrastRatio(pair.fg, pair.bg) * 10) / 10
}

/** Normalizes a computed custom property ("#1f6f6b", " #FFF") to "#1F6F6B", or null if it is not a plain hex. */
export function normalizeHex(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim()
  const short = /^#([0-9a-f]{3})$/i.exec(raw)
  if (short) return `#${short[1]!.split('').map((c) => c + c).join('')}`.toUpperCase()
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw.toUpperCase() : null
}

export interface LogoAsset {
  id: string
  name: string
  src: string
  width: number
  height: number
  /** Background the asset is drawn for. */
  surface: 'light' | 'dark'
  use: string
}

export const LOGO_ASSETS: LogoAsset[] = [
  { id: 'wordmark', name: 'Horizontal wordmark, teal', src: '/assets/kapedoko-horizontal-text_dark.png', width: 501, height: 114, surface: 'light', use: 'Default. Landing header, Home chrome.' },
  { id: 'wordmark-white', name: 'Horizontal wordmark, white', src: '/assets/kapedoko-horizontal-text_light.png', width: 501, height: 114, surface: 'dark', use: 'On teal or ink fills.' },
  { id: 'stacked', name: 'Stacked wordmark, teal', src: '/assets/kapedoko-text_dark.png', width: 238, height: 164, surface: 'light', use: 'Stacked lockup for square formats. Not used in the app yet.' },
  { id: 'stacked-white', name: 'Stacked wordmark, white', src: '/assets/kapedoko-text_light.png', width: 238, height: 164, surface: 'dark', use: 'Stacked lockup on teal or ink. Not used in the app yet.' },
  { id: 'pin', name: 'Bean pin, teal', src: '/assets/kapedoko-logo_dark.png', width: 155, height: 202, surface: 'light', use: 'The mark alone. Same art as the selected map pin (bean-pin.png).' },
  { id: 'pin-white', name: 'Bean pin, white', src: '/assets/kapedoko-logo_light.png', width: 155, height: 202, surface: 'dark', use: 'The mark alone, on teal or ink.' },
  { id: 'favicon', name: 'Favicon (SVG)', src: '/favicon.svg', width: 64, height: 64, surface: 'light', use: 'Browser tab, mask icon. Bean pin on matte stock.' },
]
