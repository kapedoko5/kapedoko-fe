/**
 * Turns a QR module matrix (from the `qrcode` package's `create()`) into one SVG
 * path, merging horizontal runs so the path stays short. Pure, for bun:test.
 */

export type QrMatrix = {
  size: number
  /** Row-major, truthy = dark module. */
  data: ArrayLike<number | boolean>
}

/** Quiet zone in modules on every side (the QR spec asks for 4). */
export const LOYALTY_QR_MARGIN = 4

export function qrPathFromMatrix(matrix: QrMatrix, margin = LOYALTY_QR_MARGIN): string {
  const size = Math.max(0, Math.floor(matrix.size) || 0)
  const parts: string[] = []
  for (let row = 0; row < size; row += 1) {
    let col = 0
    while (col < size) {
      if (!matrix.data[row * size + col]) {
        col += 1
        continue
      }
      const start = col
      while (col < size && matrix.data[row * size + col]) col += 1
      parts.push(`M${start + margin} ${row + margin}h${col - start}v1h-${col - start}z`)
    }
  }
  return parts.join('')
}

/** viewBox edge length including the quiet zone. */
export function qrViewSize(size: number, margin = LOYALTY_QR_MARGIN): number {
  return Math.max(0, Math.floor(size) || 0) + margin * 2
}
