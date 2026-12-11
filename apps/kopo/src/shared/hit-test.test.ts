import { describe, expect, it } from 'vitest'
import { hitTest, isInsideRegion, type HitRegion } from './hit-test'

const circle: HitRegion = { kind: 'circle', x: 100, y: 100, radius: 10 }
const rect: HitRegion = { kind: 'rect', x: 0, y: 0, width: 20, height: 10 }

describe('isInsideRegion', () => {
  it('handles circles, edge included', () => {
    expect(isInsideRegion(circle, 100, 100)).toBe(true)
    expect(isInsideRegion(circle, 110, 100)).toBe(true)
    expect(isInsideRegion(circle, 108, 108)).toBe(false)
    expect(isInsideRegion(circle, 89, 100)).toBe(false)
  })

  it('handles rectangles, edges included', () => {
    expect(isInsideRegion(rect, 0, 0)).toBe(true)
    expect(isInsideRegion(rect, 20, 10)).toBe(true)
    expect(isInsideRegion(rect, 21, 5)).toBe(false)
    expect(isInsideRegion(rect, 5, -1)).toBe(false)
  })
})

describe('hitTest', () => {
  it('is false with no regions', () => {
    expect(hitTest([], 0, 0)).toBe(false)
  })

  it('is true when any region contains the point', () => {
    expect(hitTest([rect, circle], 100, 95)).toBe(true)
    expect(hitTest([rect, circle], 5, 5)).toBe(true)
    expect(hitTest([rect, circle], 50, 50)).toBe(false)
  })
})
