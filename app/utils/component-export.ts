import { h, render, type Component } from 'vue'
import { Clock, Coffee, Plug, Unplug, Wifi, WifiOff } from 'lucide-vue-next'
import { badgeInkOn, normalizeBadgeColor } from '~/utils/admin-badges'
import { normalizeVibeTagColor } from '~/utils/admin-vibe-tags'
import { vibeStickerColors } from '~/utils/vibe-contrast'

/**
 * Draws KapéDoko marketing components onto a canvas so they can be copied as a
 * transparent PNG (Photoshop, Canva and Figma all paste clipboard images).
 * Sizes mirror VibeSticker.vue and CafeBadgeChip.vue at 1x CSS pixels.
 */

export const INK = '#1C1917'
export const STOCK = '#FAF8F5'
const FONT = '"Kumbh Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

export type ComponentKind = 'vibe' | 'badge' | 'bag' | 'stamp' | 'chips' | 'vibeset' | 'phone'
export type StampState = 'yes' | 'soft' | 'no'
export type Background = 'transparent' | 'paper'

export interface StampOptions {
  noun: string
  icon: Component
  word: string
  state: StampState
  tilt: number
}

export interface ChipItem {
  label: string
  icon: Component
  on: boolean
}

export interface VibeItem {
  label: string
  color: string
  icon: Component
}

export interface PhoneOptions {
  image: HTMLImageElement | null
  island: boolean
}
export type Amenity = boolean | null

export interface BagOptions {
  origin: string
  hours: string
  wifi: Amenity
  plug: Amenity
  /** Vibe chip printed on the bag, or empty for none. Uses the main color and icon. */
  vibeLabel: string
}

export interface ExportOptions {
  kind: ComponentKind
  label: string
  color: string
  icon: Component
  /** Export pixel ratio, e.g. 4 = four device pixels per CSS pixel. */
  scale: number
  /** Vibe sticker only. */
  selected: boolean
  /** Vibe sticker only, degrees. */
  tilt: number
  /** Cafe bag card only. */
  bag?: BagOptions
  stamp?: StampOptions
  chips?: ChipItem[]
  vibes?: VibeItem[]
  columns?: number
  phone?: PhoneOptions
  bg?: Background
}

type Rgb = [number, number, number]

function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** CSS color-mix(in srgb, a pct%, b) for opaque hex colors. */
export function mixHex(a: string, pct: number, b: string): string {
  const ra = toRgb(a)
  const rb = toRgb(b)
  const t = pct / 100
  const out = ra.map((c, i) => Math.round(c * t + rb[i]! * (1 - t)))
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/** Renders a lucide component to a standalone SVG string in the given color. */
function iconSvg(icon: Component, size: number, color: string, strokeWidth: number): string {
  const host = document.createElement('div')
  render(h(icon, { size, color, 'stroke-width': strokeWidth }), host)
  const svg = host.querySelector('svg')
  const markup = svg ? svg.outerHTML : ''
  render(null, host)
  return markup
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not draw the icon.'))
    img.src = src
  })
}

async function drawIcon(
  ctx: CanvasRenderingContext2D,
  icon: Component,
  cx: number,
  cy: number,
  size: number,
  color: string,
  strokeWidth: number,
  scale: number,
) {
  const markup = iconSvg(icon, Math.round(size * scale), color, strokeWidth)
  if (!markup) return
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`)
  ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size)
}

async function ensureFont() {
  try {
    await Promise.all([
      document.fonts.load(`700 14px ${FONT}`),
      document.fonts.load(`700 11px ${FONT}`),
      document.fonts.load(`400 12px ${FONT}`),
      document.fonts.load(`600 15px ${FONT}`),
    ])
  } catch {
    /* falls back to the system font */
  }
}

function newCanvas(width: number, height: number, scale: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  return { canvas, ctx }
}

async function drawBadge(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const fill = normalizeBadgeColor(opts.color)
  const ink = badgeInkOn(fill)
  const probe = document.createElement('canvas').getContext('2d')!
  probe.font = `700 11px ${FONT}`
  const textW = Math.ceil(probe.measureText(opts.label).width)
  const w = 6 + 14 + 5 + textW + 8
  const h = 22
  const pad = 2
  const { canvas, ctx } = newCanvas(w + pad * 2, h + pad * 2, opts.scale)
  ctx.translate(pad, pad)
  roundRect(ctx, 0, 0, w, h, 16)
  ctx.fillStyle = fill
  ctx.fill()
  await drawIcon(ctx, opts.icon, 6 + 7, h / 2, 14, ink, 2.25, opts.scale)
  ctx.font = `700 11px ${FONT}`
  ctx.fillStyle = ink
  ctx.textBaseline = 'middle'
  ctx.fillText(opts.label, 6 + 14 + 5, h / 2 + 0.5)
  return canvas
}

async function drawVibe(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const vibe = normalizeVibeTagColor(opts.color)
  const { fill, on } = vibeStickerColors(vibe)
  const probe = document.createElement('canvas').getContext('2d')!
  probe.font = `700 14px ${FONT}`
  const textW = Math.ceil(probe.measureText(opts.label).width)
  const w = 12 + 40 + 10 + textW + 16
  const h = 64
  const margin = 12 // room for the check chip and the tilt
  const rad = Math.abs(opts.tilt) * (Math.PI / 180)
  const boxW = w + margin * 2
  const boxH = h + margin * 2
  const outW = Math.ceil(boxW * Math.cos(rad) + boxH * Math.sin(rad))
  const outH = Math.ceil(boxW * Math.sin(rad) + boxH * Math.cos(rad))
  const { canvas, ctx } = newCanvas(outW, outH, opts.scale)

  ctx.translate(outW / 2, outH / 2)
  ctx.rotate(opts.tilt * (Math.PI / 180))
  ctx.translate(-w / 2, -h / 2)

  const border = opts.selected ? mixHex(fill, 65, INK) : mixHex(vibe, 70, INK)
  const body = opts.selected ? fill : mixHex(vibe, 12, STOCK)

  // Thicker bottom edge, like the real sticker: outer shape in border color, inner in body.
  roundRect(ctx, 0, 0, w, h, 16)
  ctx.fillStyle = border
  ctx.fill()
  roundRect(ctx, 1.5, 1.5, w - 3, h - 1.5 - 3.5, 14.5)
  ctx.fillStyle = body
  ctx.fill()

  const cy = (h - 3.5 + 1.5) / 2
  const bubbleBg = opts.selected ? mixHex(on, 16, fill) : fill
  roundRect(ctx, 12, cy - 20, 40, 40, 12)
  ctx.fillStyle = bubbleBg
  ctx.fill()
  await drawIcon(ctx, opts.icon, 12 + 20, cy, 20, on, 2.25, opts.scale)

  ctx.font = `700 14px ${FONT}`
  ctx.fillStyle = opts.selected ? on : INK
  ctx.textBaseline = 'middle'
  ctx.fillText(opts.label, 12 + 40 + 10, cy + 0.5)

  if (opts.selected) {
    // Check chip, top-right.
    const chipX = w - 22 + 6
    const chipY = -8
    roundRect(ctx, chipX, chipY, 22, 22, 8)
    ctx.fillStyle = INK
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = STOCK
    ctx.stroke()
    ctx.beginPath()
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = STOCK
    ctx.moveTo(chipX + 6, chipY + 11.5)
    ctx.lineTo(chipX + 9.5, chipY + 15)
    ctx.lineTo(chipX + 16, chipY + 7.5)
    ctx.stroke()
  }
  return canvas
}


const AMENITY_ACCENT = '#D9793B'
const DESTRUCTIVE = '#8C3A2F'
const amenityWord = (v: Amenity) => (v === true ? 'Yes' : v === false ? 'No' : 'Unknown')

const amenityState = (v: Amenity): StampState => (v === true ? 'yes' : v === false ? 'no' : 'soft')

function stampSize(ctx: CanvasRenderingContext2D, noun: string, word: string) {
  ctx.font = `700 12px ${FONT}`
  const nounW = ctx.measureText(noun).width
  ctx.font = `700 15.2px ${FONT}`
  const wordW = ctx.measureText(word).width
  return { w: Math.ceil(Math.max(92, 20 + Math.max(15 + 5 + nounW, wordW))), h: 8 + 14.4 + 1 + 16.7 + 7 }
}

async function drawStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  noun: string,
  icon: Component,
  word: string,
  state: StampState,
  tiltDeg: number,
  scale: number,
): Promise<number> {
  const { w, h } = stampSize(ctx, noun, word)
  ctx.save()
  ctx.translate(x + w * 0.3, y + h * 0.8)
  ctx.rotate(tiltDeg * (Math.PI / 180))
  ctx.translate(-w * 0.3, -h * 0.8)
  const no = state === 'no'
  const soft = state === 'soft'
  const border = no ? mixHex(DESTRUCTIVE, 40, STOCK) : mixHex(INK, 34, STOCK)
  const bg = no ? mixHex(DESTRUCTIVE, 10, STOCK) : soft ? STOCK : mixHex(AMENITY_ACCENT, 16, STOCK)
  roundRect(ctx, 0.5, 0.5, w - 1, h - 1, 8)
  ctx.fillStyle = bg
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = border
  ctx.setLineDash(soft ? [4, 3] : [])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.textBaseline = 'middle'
  await drawIcon(ctx, icon, 10 + 7.5, 8 + 7.2, 15, AMENITY_ACCENT, 2.25, scale)
  ctx.font = `700 12px ${FONT}`
  ctx.fillStyle = INK
  ctx.fillText(noun, 10 + 15 + 5, 8 + 7.7)
  ctx.font = `${soft ? 600 : 700} 15.2px ${FONT}`
  ctx.fillStyle = soft ? mixHex(INK, 72, STOCK) : INK
  ctx.fillText(word, 10, 8 + 14.4 + 1 + 8.5)
  ctx.restore()
  return w
}

async function drawStampOnly(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const st = opts.stamp!
  const probe = document.createElement('canvas').getContext('2d')!
  const { w, h } = stampSize(probe, st.noun, st.word)
  const m = 12
  const { canvas, ctx } = newCanvas(w + m * 2, h + m * 2, opts.scale)
  await drawStamp(ctx, m, m, st.noun, st.icon, st.word, st.state, st.tilt, opts.scale)
  return canvas
}

async function drawChips(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const chips = opts.chips ?? []
  const probe = document.createElement('canvas').getContext('2d')!
  const gap = 8
  const maxRow = 560
  const m = 10
  const sized = chips.map((chip) => {
    probe.font = `${chip.on ? 700 : 400} 16px ${FONT}`
    return { chip, w: Math.ceil(16 + 16 + 6 + probe.measureText(chip.label).width + 16) }
  })
  const rows: typeof sized[] = [[]]
  let rowW = 0
  for (const item of sized) {
    if (rows.at(-1)!.length && rowW + gap + item.w > maxRow) {
      rows.push([])
      rowW = 0
    }
    rowW += (rows.at(-1)!.length ? gap : 0) + item.w
    rows.at(-1)!.push(item)
  }
  const widest = Math.max(1, ...rows.map((r) => r.reduce((a, c, i) => a + c.w + (i ? gap : 0), 0)))
  const { canvas, ctx } = newCanvas(widest + m * 2, rows.length * 44 + (rows.length - 1) * gap + m * 2, opts.scale)
  let y = m
  for (const row of rows) {
    let x = m
    for (const { chip, w } of row) {
      ctx.save()
      ctx.translate(x + w / 2, y + 22)
      if (chip.on) ctx.rotate(-2 * (Math.PI / 180))
      ctx.translate(-w / 2, -22)
      roundRect(ctx, 0.5, 0.5, w - 1, 43, 16)
      if (chip.on) {
        ctx.fillStyle = AMENITY_ACCENT
        ctx.fill()
      }
      ctx.lineWidth = 1
      ctx.strokeStyle = chip.on ? AMENITY_ACCENT : 'rgba(28, 25, 23, 0.22)'
      ctx.stroke()
      await drawIcon(ctx, chip.icon, 16 + 8, 22, 16, chip.on ? INK : AMENITY_ACCENT, 2.25, opts.scale)
      ctx.font = `${chip.on ? 700 : 400} 16px ${FONT}`
      ctx.fillStyle = INK
      ctx.textBaseline = 'middle'
      ctx.fillText(chip.label, 16 + 16 + 6, 22.5)
      ctx.restore()
      x += w + gap
    }
    y += 44 + gap
  }
  return canvas
}

// Same tilt cycle as VibeSticker.vue.
const TILTS = [-1.6, 1.2, -0.6, 1.8, -1.1, 0.8]

async function drawVibeSet(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const items = opts.vibes ?? []
  const cols = Math.max(1, Math.min(opts.columns ?? 3, items.length || 1))
  const cells = await Promise.all(items.map((v, i) => drawVibe({
    ...opts,
    kind: 'vibe',
    label: v.label,
    color: v.color,
    icon: v.icon,
    tilt: TILTS[i % TILTS.length]!,
  })))
  const rowCount = Math.ceil(cells.length / cols)
  const colW = Array.from({ length: cols }, () => 0)
  const rowH = Array.from({ length: rowCount }, () => 0)
  cells.forEach((c, i) => {
    colW[i % cols] = Math.max(colW[i % cols]!, c.width)
    rowH[Math.floor(i / cols)] = Math.max(rowH[Math.floor(i / cols)]!, c.height)
  })
  const out = document.createElement('canvas')
  out.width = Math.max(1, colW.reduce((a, b) => a + b, 0))
  out.height = Math.max(1, rowH.reduce((a, b) => a + b, 0))
  const ctx = out.getContext('2d')!
  cells.forEach((c, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = colW.slice(0, col).reduce((a, b) => a + b, 0) + (colW[col]! - c.width) / 2
    const y = rowH.slice(0, row).reduce((a, b) => a + b, 0) + (rowH[row]! - c.height) / 2
    ctx.drawImage(c, Math.round(x), Math.round(y))
  })
  return out
}

async function drawPhone(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const ph = opts.phone!
  const W = 300
  const H = 617
  const m = 4
  const { canvas, ctx } = newCanvas(W + m * 2, H + m * 2, opts.scale)
  ctx.translate(m, m)
  roundRect(ctx, 0, 0, W, H, 40)
  ctx.fillStyle = INK
  ctx.fill()

  const sx = 10
  const sy = 10
  const sw = W - 20
  const sh = H - 20
  ctx.save()
  roundRect(ctx, sx, sy, sw, sh, 30)
  ctx.clip()
  ctx.fillStyle = STOCK
  ctx.fillRect(sx, sy, sw, sh)
  if (ph.image && ph.image.naturalWidth) {
    const k = Math.max(sw / ph.image.naturalWidth, sh / ph.image.naturalHeight)
    const dw = ph.image.naturalWidth * k
    const dh = ph.image.naturalHeight * k
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(ph.image, sx + (sw - dw) / 2, sy + (sh - dh) / 2, dw, dh)
  } else {
    ctx.font = `700 14px ${FONT}`
    ctx.fillStyle = mixHex(INK, 60, STOCK)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Upload a screenshot', W / 2, H / 2)
    ctx.textAlign = 'left'
  }
  ctx.restore()

  if (ph.island) {
    roundRect(ctx, W / 2 - 36, sy + 8, 72, 16, 10)
    ctx.fillStyle = INK
    ctx.fill()
  }
  return canvas
}

async function drawBag(opts: ExportOptions): Promise<HTMLCanvasElement> {
  const bag = opts.bag!
  const W = 320
  const vibe = normalizeVibeTagColor(opts.color)
  const hasVibe = bag.vibeLabel.trim().length > 0
  const H = 16 + 40 + 8 + 10 + 1 + 8 + 16 + 8 + 4 + 47 + 6 + (hasVibe ? 8 + 28 : 0) + 12
  const m = 8 // room for stamp tilt
  const { canvas, ctx } = newCanvas(W + m * 2, H + m * 2, opts.scale)
  ctx.translate(m, m)

  roundRect(ctx, 0.5, 0.5, W - 1, H - 1, 16)
  ctx.fillStyle = STOCK
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = mixHex(INK, 34, STOCK)
  ctx.stroke()

  // Mast: logo + name + origin.
  roundRect(ctx, 16.5, 16.5, 39, 39, 10)
  ctx.stroke()
  await drawIcon(ctx, Coffee, 16 + 20, 16 + 20, 18, AMENITY_ACCENT, 2.25, opts.scale)
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = INK
  ctx.font = `700 21.2px ${FONT}`
  ctx.fillText(opts.label, 66, 16 + 22, W - 66 - 16)
  ctx.font = `400 12px ${FONT}`
  ctx.fillText(bag.origin, 66, 16 + 40, W - 66 - 16)

  // Divider.
  let y = 16 + 40 + 8 + 10
  ctx.beginPath()
  ctx.moveTo(16, y + 0.5)
  ctx.lineTo(W - 16, y + 0.5)
  ctx.strokeStyle = mixHex('#6F4E37', 30, STOCK)
  ctx.stroke()
  y += 1 + 8

  // Hours.
  await drawIcon(ctx, Clock, 16 + 7.5, y + 8, 15, AMENITY_ACCENT, 2.25, opts.scale)
  ctx.textBaseline = 'middle'
  ctx.font = `400 12.6px ${FONT}`
  ctx.fillStyle = INK
  ctx.fillText('Hours', 16 + 21, y + 8)
  const hoursX = 16 + 21 + ctx.measureText('Hours').width + 6
  ctx.font = `700 12.6px ${FONT}`
  ctx.fillText(bag.hours, hoursX, y + 8, W - hoursX - 16)
  y += 16 + 8 + 4

  // Amenity stamps.
  const wifiW = await drawStamp(ctx, 16, y, 'WiFi', bag.wifi === false ? WifiOff : Wifi, amenityWord(bag.wifi), amenityState(bag.wifi), -1.4, opts.scale)
  await drawStamp(ctx, 16 + wifiW + 10, y, 'Outlets', bag.plug === false ? Unplug : Plug, amenityWord(bag.plug), amenityState(bag.plug), 1.6, opts.scale)
  y += 47 + 6

  if (hasVibe) {
    y += 8
    ctx.font = `700 11.5px ${FONT}`
    const label = bag.vibeLabel.trim()
    const tw = ctx.measureText(label).width
    const w = 10 + 13 + 5 + tw + 10
    ctx.save()
    ctx.translate(16 + w / 2, y + 14)
    ctx.rotate(-1.4 * (Math.PI / 180))
    ctx.translate(-w / 2, -14)
    roundRect(ctx, 0.5, 0.5, w - 1, 27, 8)
    ctx.fillStyle = mixHex(vibe, 22, STOCK)
    ctx.fill()
    ctx.strokeStyle = vibe
    ctx.stroke()
    await drawIcon(ctx, opts.icon, 10 + 6.5, 14, 13, vibe, 2.25, opts.scale)
    ctx.font = `700 11.5px ${FONT}`
    ctx.textBaseline = 'middle'
    ctx.fillStyle = INK
    ctx.fillText(label, 10 + 13 + 5, 14.5)
    ctx.restore()
  }
  return canvas
}

export async function renderComponentCanvas(opts: ExportOptions): Promise<HTMLCanvasElement> {
  await ensureFont()
  const fallback = { vibe: 'Your vibe', badge: 'Badge name', bag: 'Cafe name', stamp: '', chips: '', vibeset: '', phone: '' }[opts.kind]
  const next = { ...opts, label: opts.label.trim() || fallback }
  let out: HTMLCanvasElement
  if (next.kind === 'bag' && next.bag) out = await drawBag(next)
  else if (next.kind === 'stamp' && next.stamp) out = await drawStampOnly(next)
  else if (next.kind === 'chips') out = await drawChips(next)
  else if (next.kind === 'vibeset') out = await drawVibeSet(next)
  else if (next.kind === 'phone' && next.phone) out = await drawPhone(next)
  else out = next.kind === 'badge' ? await drawBadge(next) : await drawVibe(next)
  if (opts.bg !== 'paper') return out
  const flat = document.createElement('canvas')
  flat.width = out.width
  flat.height = out.height
  const ctx = flat.getContext('2d')!
  ctx.fillStyle = STOCK
  ctx.fillRect(0, 0, flat.width, flat.height)
  ctx.drawImage(out, 0, 0)
  return flat
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image.'))), 'image/png')
  })
}

export function exportFileName(kind: ComponentKind, label: string, scale: number): string {
  const slug = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || kind
  return `kapedoko-${kind}-${slug}@${scale}x.png`
}

let crcTable: Uint32Array | null = null
function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** Minimal zip writer (stored, no compression). PNGs are already compressed. */
export function buildZip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = enc.encode(file.name)
    const crc = crc32(file.data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true)
    local.setUint32(14, crc, true)
    local.setUint32(18, file.data.length, true)
    local.setUint32(22, file.data.length, true)
    local.setUint16(26, name.length, true)
    parts.push(new Uint8Array(local.buffer), name, file.data)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(4, 20, true)
    cd.setUint16(6, 20, true)
    cd.setUint16(8, 0x0800, true)
    cd.setUint32(16, crc, true)
    cd.setUint32(20, file.data.length, true)
    cd.setUint32(24, file.data.length, true)
    cd.setUint16(28, name.length, true)
    cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), name)
    offset += 30 + name.length + file.data.length
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' })
}
