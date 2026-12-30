import { describe, expect, it } from 'vitest'
import { cloudLeft, dotLift } from './thinking'

describe('thinking dots', () => {
  it('hop one after the other, then rest', () => {
    expect(dotLift(0)).toEqual([1, 0, 0])
    expect(dotLift(0.3)).toEqual([0, 1, 0])
    expect(dotLift(0.6)).toEqual([0, 0, 1])
    expect(dotLift(1)).toEqual([0, 0, 0])
    // The cycle repeats.
    expect(dotLift(1.24 + 0.3)).toEqual([0, 1, 0])
  })
})

describe('thought cloud', () => {
  it('sits beside the head, inside the canvas', () => {
    expect(cloudLeft(180, 100, 1, 45, 360)).toBeCloseTo(215.25)
    expect(cloudLeft(180, 100, -1, 45, 360)).toBeCloseTo(99.75)
    expect(cloudLeft(10, 100, -1, 45, 360)).toBe(0)
  })

  it('leaves a bubble in sight, and goes when there is no room beside it', () => {
    const bubble = { left: 140, right: 220, gap: 3 }
    expect(cloudLeft(180, 100, 1, 45, 360, bubble)).toBe(223)
    expect(cloudLeft(180, 100, -1, 45, 360, bubble)).toBe(92)
    const wide = { left: 50, right: 330, gap: 3 }
    expect(cloudLeft(180, 100, 1, 45, 360, wide)).toBeUndefined()
  })
})
