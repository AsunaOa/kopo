import { describe, expect, it } from 'vitest'
import { layoutChildren } from './children'

const bounds = { x: 0, y: 0, width: 400, height: 300 }
const base = { parentRadius: 22, childRadius: 15, gap: 6, bounds }

describe('layoutChildren', () => {
  it('puts two bubbles side by side above a group that is above Kopo', () => {
    const [left, right] = layoutChildren({
      ...base,
      anchor: { x: 200, y: 250 },
      parent: { x: 200, y: 180 },
      count: 2,
    })
    expect(left?.y).toBeCloseTo(180 - 22 - 6 - 15)
    expect(right?.y).toBeCloseTo(left?.y ?? 0)
    expect(left?.x).toBeCloseTo(200 - 18)
    expect(right?.x).toBeCloseTo(200 + 18)
  })

  it('goes outward from Kopo for a group on the side, keeping the first one on top', () => {
    const [first, second] = layoutChildren({
      ...base,
      anchor: { x: 200, y: 250 },
      parent: { x: 130, y: 250 },
      count: 2,
    })
    expect(first?.x).toBeCloseTo(130 - 43)
    expect(first?.y).toBeLessThan(second?.y ?? 0)
  })

  it('stays inside the bounds', () => {
    const places = layoutChildren({
      ...base,
      anchor: { x: 30, y: 60 },
      parent: { x: 20, y: 20 },
      count: 3,
    })
    for (const place of places) {
      expect(place.x).toBeGreaterThanOrEqual(15)
      expect(place.y).toBeGreaterThanOrEqual(15)
    }
  })
})
