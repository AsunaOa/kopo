import { describe, expect, it } from 'vitest'
import { digitPixels, digitRows } from './pixel-digits.js'

describe('digitPixels', () => {
  it('lays digits four pixels wide with a gap, the colon one wide', () => {
    expect(digitPixels('25:00').width).toBe(4 * 4 + 1 + 4)
    expect(digitPixels('11').width).toBe(digitPixels('00').width)
    expect(digitPixels('').width).toBe(0)
  })

  it('stays inside the rows and skips other characters', () => {
    const { pixels } = digitPixels('1:02:03')
    expect(pixels.every(([, y]) => y >= 0 && y < digitRows)).toBe(true)
    expect(digitPixels('a1').pixels).toEqual(digitPixels('1').pixels)
  })
})
