import { describe, expect, it } from 'vitest'
import { nextRandom } from './random'

function sequence(seed: number, count: number): number[] {
  const values: number[] = []
  let current = seed
  for (let i = 0; i < count; i++) {
    const [value, next] = nextRandom(current)
    values.push(value)
    current = next
  }
  return values
}

describe('nextRandom', () => {
  it('gives the same sequence for the same seed', () => {
    expect(sequence(42, 20)).toEqual(sequence(42, 20))
  })

  it('gives different sequences for different seeds', () => {
    expect(sequence(1, 20)).not.toEqual(sequence(2, 20))
  })

  it('stays in [0, 1) and spreads values out', () => {
    const values = sequence(7, 5000)
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true)
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length
    expect(mean).toBeGreaterThan(0.45)
    expect(mean).toBeLessThan(0.55)
    expect(values.filter((v) => v < 0.1).length).toBeGreaterThan(350)
    expect(values.filter((v) => v >= 0.9).length).toBeGreaterThan(350)
  })
})
