import { describe, expect, it } from 'vitest'
import { blinkClosure } from './blink'

const every = 3.8
const duration = 0.15

function sample(from: number, to: number, step = 0.005): number[] {
  const values: number[] = []
  for (let t = from; t < to; t += step) values.push(blinkClosure(t, every, duration))
  return values
}

describe('blinkClosure', () => {
  it('stays between open and closed', () => {
    for (const value of sample(0, 60)) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }
  })

  it('closes the eyes fully at least once in every slot', () => {
    for (let slot = 0; slot < 20; slot++) {
      const values = sample(slot * every, (slot + 1) * every, 0.002)
      expect(Math.max(...values)).toBeGreaterThan(0.95)
    }
  })

  it('keeps the eyes open most of the time', () => {
    const values = sample(0, 120)
    const closed = values.filter((v) => v > 0.1).length
    expect(closed / values.length).toBeLessThan(0.1)
  })

  it('blinks at different moments from one slot to the next', () => {
    const firstClose = (slot: number) =>
      sample(slot * every, (slot + 1) * every, 0.01).findIndex((v) => v > 0.5)
    const moments = new Set([0, 1, 2, 3, 4, 5].map(firstClose))
    expect(moments.size).toBeGreaterThan(3)
  })

  it('is a plain function of time', () => {
    expect(blinkClosure(12.34, every, duration)).toBe(blinkClosure(12.34, every, duration))
  })
})
