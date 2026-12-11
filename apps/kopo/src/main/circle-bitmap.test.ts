import { describe, expect, it } from 'vitest'
import { circleBitmap } from './circle-bitmap'

const color = { r: 200, g: 100, b: 50 }

function pixel(buffer: Buffer, size: number, x: number, y: number): number[] {
  const i = (y * size + x) * 4
  return [...buffer.subarray(i, i + 4)]
}

describe('circleBitmap', () => {
  it('has four bytes per pixel', () => {
    expect(circleBitmap(16, color).length).toBe(16 * 16 * 4)
  })

  it('fills the centre with the colour in BGRA order', () => {
    expect(pixel(circleBitmap(16, color), 16, 8, 8)).toEqual([50, 100, 200, 255])
  })

  it('leaves the corners transparent', () => {
    const bitmap = circleBitmap(16, color)
    expect(pixel(bitmap, 16, 0, 0)).toEqual([0, 0, 0, 0])
    expect(pixel(bitmap, 16, 15, 15)).toEqual([0, 0, 0, 0])
  })

  it('premultiplies partly covered edge pixels', () => {
    const bitmap = circleBitmap(32, color)
    const edge = [...Array(32).keys()]
      .map((x) => pixel(bitmap, 32, x, 16))
      .find(([, , , a]) => a !== undefined && a > 0 && a < 255)
    expect(edge).toBeDefined()
    const [b, g, r, a] = edge as number[]
    expect(r).toBeLessThanOrEqual(a as number)
    expect(b).toBeLessThan(r as number)
    expect(g).toBeLessThan(r as number)
  })
})
