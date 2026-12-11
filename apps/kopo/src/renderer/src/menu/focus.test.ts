import { describe, expect, it } from 'vitest'
import { layoutArc } from '../../../shared/arc-layout'
import type { Vec } from '../../../shared/geometry'
import { moveFocus } from './focus'

const anchor = { x: 180, y: 250 }

function arc(count: number, bounds = { x: 0, y: 0, width: 360, height: 300 }): Vec[] {
  return layoutArc({
    count,
    radius: 90,
    startAngle: -Math.PI,
    endAngle: 0,
    anchor,
    bounds,
    itemRadius: 18,
    gap: 6,
  })
}

describe('moveFocus', () => {
  it('has nothing to focus without icons', () => {
    expect(moveFocus([], undefined, 'right')).toBeUndefined()
    expect(moveFocus([], 2, 'left')).toBeUndefined()
  })

  it('starts on the first icon', () => {
    expect(moveFocus(arc(7), undefined, 'up')).toBe(0)
    expect(moveFocus(arc(7), 9, 'left')).toBe(0)
  })

  it('goes through the icons in order with Left and Right, wrapping around', () => {
    const places = arc(7)
    expect(moveFocus(places, 0, 'right')).toBe(1)
    expect(moveFocus(places, 6, 'right')).toBe(0)
    expect(moveFocus(places, 0, 'left')).toBe(6)
    expect(moveFocus(places, 3, 'left')).toBe(2)
  })

  it('climbs towards the top of the arc with Up, and stops there', () => {
    const places = arc(7)
    expect(moveFocus(places, 0, 'up')).toBe(1)
    expect(moveFocus(places, 6, 'up')).toBe(5)
    expect(moveFocus(places, 3, 'up')).toBe(3)
  })

  it('goes down the sides with Down, and stops at the ends', () => {
    const places = arc(7)
    expect(moveFocus(places, 1, 'down')).toBe(0)
    expect(moveFocus(places, 5, 'down')).toBe(6)
    expect(moveFocus(places, 0, 'down')).toBe(0)
  })

  it('follows a turned arc near the left wall', () => {
    // Room only to the right of Kopo: the arc fans from the top to the right.
    const places = arc(7, { x: 140, y: 0, width: 220, height: 300 })
    const top = places.reduce(
      (best, place, i) => (place.y < (places[best]?.y ?? Infinity) ? i : best),
      0,
    )
    const last = places.length - 1
    // Below the top icon, Up moves towards it and Down away from it.
    expect(top).toBeLessThan(last)
    expect(moveFocus(places, top + 1, 'up')).toBe(top)
    expect(moveFocus(places, top, 'down')).toBe(top + 1)
    expect(moveFocus(places, last, 'up')).toBe(last - 1)
  })

  it('keeps the focus on a lone icon', () => {
    const places = arc(1)
    for (const key of ['left', 'right', 'up', 'down'] as const) {
      expect(moveFocus(places, 0, key)).toBe(0)
    }
  })
})
