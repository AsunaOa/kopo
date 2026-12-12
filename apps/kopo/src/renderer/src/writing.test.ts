import { describe, expect, it } from 'vitest'
import { pencilAt } from './writing'

describe('pencilAt', () => {
  it('writes three lines from left to right, then starts again', () => {
    const start = pencilAt(0)
    expect(start.written).toEqual([0, 0, 0])
    const middle = pencilAt(0.45)
    expect(middle.written[0]).toBeCloseTo(0.5)
    expect(middle.tip.x).toBeGreaterThan(start.tip.x)
    const second = pencilAt(1.2)
    expect(second.written[0]).toBe(1)
    expect(second.tip.y).toBeGreaterThan(start.tip.y)
    expect(pencilAt(3).written).toEqual([1, 1, 1])
    expect(pencilAt(3.2)).toEqual(pencilAt(0))
  })

  it('keeps the tip on the notepad', () => {
    for (let t = 0; t < 4; t += 0.05) {
      const { tip } = pencilAt(t)
      expect(tip.x).toBeGreaterThanOrEqual(1)
      expect(tip.x).toBeLessThanOrEqual(11)
      expect(tip.y).toBeGreaterThanOrEqual(1)
      expect(tip.y).toBeLessThanOrEqual(8)
    }
  })
})
