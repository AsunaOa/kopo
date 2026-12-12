import { describe, expect, it } from 'vitest'
import { logoBitmap, logoCells, logoColors } from './logo'

// [r, g, b, a] of a pixel, colours un-premultiplied.
function pixel(bitmap: Buffer, size: number, x: number, y: number): number[] {
  const i = (y * size + x) * 4
  const a = bitmap[i + 3] ?? 0
  const un = (v: number | undefined) => (a === 0 ? 0 : Math.round(((v ?? 0) * 255) / a))
  return [un(bitmap[i + 2]), un(bitmap[i + 1]), un(bitmap[i]), a]
}

describe('logo', () => {
  it('has rows of the same width and only known cells', () => {
    for (const row of logoCells) {
      expect(row).toHaveLength(logoCells[0].length)
      expect(row).toMatch(/^[.BDC]+$/)
    }
  })

  it('makes a square BGRA bitmap', () => {
    for (const size of [16, 20, 24, 32, 64, 256]) {
      expect(logoBitmap(size)).toHaveLength(size * size * 4)
    }
  })

  it('leaves the corners transparent', () => {
    const size = 36
    const bitmap = logoBitmap(size)
    for (const [x, y] of [
      [0, 0],
      [size - 1, 0],
      [0, size - 1],
      [size - 1, size - 1],
    ] as const) {
      expect(pixel(bitmap, size, x, y)[3]).toBe(0)
    }
  })

  it('draws whole cells crisply at a multiple of the grid', () => {
    // 36 px: 2 px per cell. The face starts 2 cells down (18 wide, 14 high).
    const size = 36
    const bitmap = logoBitmap(size)
    const cell = (column: number, row: number) => pixel(bitmap, size, column * 2, (row + 2) * 2)
    expect(cell(0, 4)).toEqual([...logoColors['B']!, 255])
    expect(cell(4, 5)).toEqual([...logoColors['D']!, 255])
    expect(cell(1, 9)).toEqual([...logoColors['C']!, 255])
    expect(cell(0, 0)[3]).toBe(0)
  })

  it('keeps premultiplied colours within alpha', () => {
    const bitmap = logoBitmap(16)
    for (let i = 0; i < bitmap.length; i += 4) {
      const a = bitmap[i + 3] ?? 0
      expect(Math.max(bitmap[i] ?? 0, bitmap[i + 1] ?? 0, bitmap[i + 2] ?? 0)).toBeLessThanOrEqual(
        a,
      )
    }
  })
})
