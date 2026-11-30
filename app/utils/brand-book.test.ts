import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  AA_TEXT,
  BRAND_COLORS,
  COLOR_USAGE,
  LOGO_ASSETS,
  normalizeHex,
  pairContrast,
} from './brand-book'

const root = join(import.meta.dir, '..', '..')
const css = [
  readFileSync(join(root, 'app/assets/css/tokens.css'), 'utf8'),
  readFileSync(join(root, 'app/assets/css/hallmark/tokens.css'), 'utf8'),
].join('\n')

function tokenValue(name: string): string | null {
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(css)
  return match ? match[1]!.trim() : null
}

describe('brand book colors', () => {
  test('every swatch matches the hex in the token files', () => {
    for (const color of BRAND_COLORS) {
      let value = tokenValue(color.cssVar)
      // --kd-shelf / --kd-stock are re-pointed at the hallmark paper tokens.
      const alias = value && /^var\((--[\w-]+)\)$/.exec(value)
      if (alias) value = tokenValue(alias[1]!)
      expect({ token: color.cssVar, hex: normalizeHex(value) }).toEqual({ token: color.cssVar, hex: color.hex })
    }
  })

  test('the do pairs pass AA and the dont pairs fail it', () => {
    for (const pair of COLOR_USAGE) {
      const ratio = pairContrast(pair)
      if (pair.verdict === 'do') expect(ratio).toBeGreaterThanOrEqual(AA_TEXT)
      else expect(ratio).toBeLessThan(AA_TEXT)
    }
  })

  test('normalizes computed hex values', () => {
    expect(normalizeHex(' #1f6f6b')).toBe('#1F6F6B')
    expect(normalizeHex('#fff')).toBe('#FFFFFF')
    expect(normalizeHex('color-mix(in srgb, #000 10%, transparent)')).toBeNull()
    expect(normalizeHex(undefined)).toBeNull()
  })
})

describe('brand book logos', () => {
  test('every logo variant exists in public/', () => {
    for (const logo of LOGO_ASSETS) {
      expect({ src: logo.src, exists: existsSync(join(root, 'public', logo.src)) }).toEqual({ src: logo.src, exists: true })
    }
  })
})
