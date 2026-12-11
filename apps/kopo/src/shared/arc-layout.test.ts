import { describe, expect, it } from 'vitest'
import { arcBounds, layoutArc, type ArcItem, type ArcLayoutInput } from './arc-layout'
import { companionSize, kopoSize } from './companion'
import type { Rect, Vec } from './geometry'

const workArea: Rect = { x: 0, y: 0, width: 1920, height: 1040 }
const floor = workArea.y + workArea.height
// Kopo's walls are half its width from the sides of the work area.
const leftWall = workArea.x + kopoSize.width / 2
const rightWall = workArea.x + workArea.width - kopoSize.width / 2

const arc = {
  radius: 100,
  startAngle: -Math.PI,
  endAngle: 0,
  itemRadius: 18,
  gap: 6,
}

// The arc around Kopo standing at `feet` (screen), in its companion window:
// the window's bottom centre is Kopo's feet, the anchor is its body centre.
function aroundKopo(count: number, feet: Vec): ArcLayoutInput {
  const window: Rect = {
    x: feet.x - companionSize.width / 2,
    y: feet.y - companionSize.height,
    ...companionSize,
  }
  return {
    ...arc,
    count,
    anchor: { x: companionSize.width / 2, y: companionSize.height - kopoSize.height / 2 },
    bounds: arcBounds(window, workArea),
  }
}

// Icons inside bounds, never overlapping, never closer to the anchor than the radius.
function expectValid(items: ArcItem[], input: ArcLayoutInput): void {
  const { bounds, itemRadius, anchor } = input
  const tolerance = 1e-6
  expect(items).toHaveLength(input.count)
  for (const item of items) {
    expect(item.x - itemRadius).toBeGreaterThanOrEqual(bounds.x - tolerance)
    expect(item.x + itemRadius).toBeLessThanOrEqual(bounds.x + bounds.width + tolerance)
    expect(item.y - itemRadius).toBeGreaterThanOrEqual(bounds.y - tolerance)
    expect(item.y + itemRadius).toBeLessThanOrEqual(bounds.y + bounds.height + tolerance)
    const distance = Math.hypot(item.x - anchor.x, item.y - anchor.y)
    expect(distance).toBeGreaterThanOrEqual(input.radius - tolerance)
    expect(Math.atan2(item.y - anchor.y, item.x - anchor.x)).toBeCloseTo(item.angle, 9)
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const distance = Math.hypot(
        nth(items, i).x - nth(items, j).x,
        nth(items, i).y - nth(items, j).y,
      )
      expect(distance).toBeGreaterThanOrEqual(2 * itemRadius + (input.gap ?? 0) - tolerance)
    }
  }
}

// Indexed access that fails the test instead of returning undefined.
function nth<T>(list: readonly T[], index: number): T {
  const value = list[index]
  if (value === undefined) throw new Error(`no item at ${index}`)
  return value
}

// Mean direction of the icons from the anchor, as a unit vector.
function meanDirection(items: ArcItem[]): Vec {
  const x = items.reduce((sum, item) => sum + Math.cos(item.angle), 0)
  const y = items.reduce((sum, item) => sum + Math.sin(item.angle), 0)
  const length = Math.hypot(x, y)
  return { x: x / length, y: y / length }
}

const counts = [1, 2, 3, 4, 5, 6, 7, 8]
const middle = { x: workArea.width / 2, y: floor }

describe('layoutArc in open space', () => {
  it('returns nothing for no icons', () => {
    expect(layoutArc(aroundKopo(0, middle))).toEqual([])
  })

  it('puts a single icon straight above the anchor', () => {
    const input = aroundKopo(1, middle)
    const item = nth(layoutArc(input), 0)
    expect(item.x).toBeCloseTo(input.anchor.x, 9)
    expect(item.y).toBeCloseTo(input.anchor.y - arc.radius, 9)
    expect(item.angle).toBeCloseTo(-Math.PI / 2, 9)
  })

  it.each(counts)('spreads %i icons over the top half, left to right, symmetric', (count) => {
    const input = aroundKopo(count, middle)
    const items = layoutArc(input)
    expectValid(items, input)
    for (const [i, item] of items.entries()) {
      expect(item.y).toBeLessThan(input.anchor.y)
      if (i > 0) {
        expect(item.x).toBeGreaterThan(nth(items, i - 1).x)
        expect(item.angle).toBeGreaterThan(nth(items, i - 1).angle)
      }
      const mirror = nth(items, count - 1 - i)
      expect(item.x - input.anchor.x).toBeCloseTo(input.anchor.x - mirror.x, 9)
      expect(item.y).toBeCloseTo(mirror.y, 9)
    }
  })

  it('keeps the preferred radius and spacing when the icons fit', () => {
    const input = aroundKopo(6, middle)
    const items = layoutArc(input)
    const step = Math.PI / 6
    for (const [i, item] of items.entries()) {
      expect(Math.hypot(item.x - input.anchor.x, item.y - input.anchor.y)).toBeCloseTo(100, 9)
      expect(item.angle).toBeCloseTo(-Math.PI + (i + 0.5) * step, 9)
    }
  })

  it('moves a crowded arc out rather than spreading it or overlapping icons', () => {
    // 8 icons 42 px apart do not fit on a half circle of radius 100.
    const input = aroundKopo(8, middle)
    const items = layoutArc(input)
    expectValid(items, input)
    const distances = items.map((item) =>
      Math.hypot(item.x - input.anchor.x, item.y - input.anchor.y),
    )
    expect(nth(distances, 0)).toBeGreaterThan(100)
    for (const distance of distances) expect(distance).toBeCloseTo(nth(distances, 0), 9)
    expect(nth(items, 0).angle).toBeCloseTo(-Math.PI + Math.PI / 16, 9)
    expect(nth(items, 7).angle).toBeCloseTo(-Math.PI / 16, 9)
  })

  it('follows other anchors and arcs', () => {
    const bounds: Rect = { x: 0, y: 0, width: 600, height: 600 }
    const anchor = { x: 250, y: 320 }
    // Opening to the right, top to bottom.
    const right = {
      ...arc,
      count: 5,
      anchor,
      bounds,
      startAngle: -Math.PI / 2,
      endAngle: Math.PI / 2,
    }
    const rightItems = layoutArc(right)
    expectValid(rightItems, right)
    for (const [i, item] of rightItems.entries()) {
      expect(item.x).toBeGreaterThan(anchor.x)
      if (i > 0) expect(item.y).toBeGreaterThan(nth(rightItems, i - 1).y)
    }
    // An arc given from right to left keeps that order.
    const reversed = { ...arc, count: 4, anchor, bounds, startAngle: 0, endAngle: -Math.PI }
    const reversedItems = layoutArc(reversed)
    expectValid(reversedItems, reversed)
    for (let i = 1; i < reversedItems.length; i++) {
      expect(nth(reversedItems, i).x).toBeLessThan(nth(reversedItems, i - 1).x)
    }
  })
})

describe('layoutArc near the edges, Kopo on the floor', () => {
  it('bottom left corner: a single icon still fits straight up', () => {
    const item = nth(layoutArc(aroundKopo(1, { x: leftWall, y: floor })), 0)
    expect(item.angle).toBeCloseTo(-Math.PI / 2, 9)
  })

  it.each(counts.slice(1))('bottom left corner: %i icons turn towards the right', (count) => {
    const input = aroundKopo(count, { x: leftWall, y: floor })
    const items = layoutArc(input)
    expectValid(items, input)
    expect(meanDirection(items).x).toBeGreaterThan(0)
    const open = layoutArc(aroundKopo(count, middle))
    expect(nth(items, 0).angle).toBeGreaterThan(nth(open, 0).angle)
  })

  it.each(counts)('bottom right corner: %i icons mirror the left corner', (count) => {
    const left = layoutArc(aroundKopo(count, { x: leftWall, y: floor }))
    const input = aroundKopo(count, { x: rightWall, y: floor })
    const items = layoutArc(input)
    expectValid(items, input)
    if (count > 1) expect(meanDirection(items).x).toBeLessThan(0)
    // Same shape, mirrored, still in order from the left.
    for (const [i, item] of items.entries()) {
      const mirror = nth(left, count - 1 - i)
      expect(item.x).toBeCloseTo(companionSize.width - mirror.x, 6)
      expect(item.y).toBeCloseTo(mirror.y, 6)
    }
  })

  it('stays inside the work area at every position along the floor', () => {
    for (let x = leftWall; x <= rightWall; x += 13) {
      for (const count of counts) {
        const input = aroundKopo(count, { x, y: floor })
        expectValid(layoutArc(input), input)
      }
    }
  })

  it('turns only as far as needed', () => {
    // A bit away from the wall, the arc needs a smaller turn than at the wall.
    const atWall = layoutArc(aroundKopo(7, { x: leftWall, y: floor }))
    const nearWall = layoutArc(aroundKopo(7, { x: leftWall + 60, y: floor }))
    const farFromWall = layoutArc(aroundKopo(7, { x: leftWall + 200, y: floor }))
    expect(meanDirection(nearWall).x).toBeLessThan(meanDirection(atWall).x)
    expect(meanDirection(nearWall).x).toBeGreaterThan(0)
    expect(meanDirection(farFromWall).x).toBeCloseTo(0, 9)
  })
})

describe('layoutArc near the top edge', () => {
  // Kopo perched with its head against the top of the bounds and room below
  // it. The companion window has no room below Kopo today, so these use plain
  // bounds rather than `aroundKopo`.
  const bounds: Rect = { x: 0, y: 0, width: 360, height: 400 }
  const top = kopoSize.height / 2

  it.each(counts)('top edge: %i icons flip below, still left to right', (count) => {
    const input = { ...arc, count, anchor: { x: 180, y: top }, bounds }
    const items = layoutArc(input)
    expectValid(items, input)
    for (const [i, item] of items.entries()) {
      expect(item.y).toBeGreaterThan(input.anchor.y)
      if (i > 0) expect(item.x).toBeGreaterThan(nth(items, i - 1).x)
    }
  })

  it.each(counts)('top left corner: %i icons open down and to the right', (count) => {
    const input = { ...arc, count, anchor: { x: kopoSize.width / 2, y: top }, bounds }
    const items = layoutArc(input)
    expectValid(items, input)
    const direction = meanDirection(items)
    if (count > 1) expect(direction.x).toBeGreaterThan(0)
    expect(direction.y).toBeGreaterThan(0)
  })

  it.each(counts)('top right corner: %i icons open down and to the left', (count) => {
    const anchor = { x: bounds.width - kopoSize.width / 2, y: top }
    const input = { ...arc, count, anchor, bounds }
    const items = layoutArc(input)
    expectValid(items, input)
    const direction = meanDirection(items)
    // A single icon fits straight down, like it fits straight up at the bottom.
    if (count > 1) expect(direction.x).toBeLessThan(0)
    expect(direction.y).toBeGreaterThan(0)
  })
})

describe('layoutArc with bounds too small', () => {
  it('keeps every icon inside, even if they overlap', () => {
    const bounds: Rect = { x: 10, y: 10, width: 80, height: 60 }
    const items = layoutArc({ ...arc, count: 7, anchor: { x: 50, y: 60 }, bounds })
    expect(items).toHaveLength(7)
    for (const item of items) {
      expect(item.x).toBeGreaterThanOrEqual(10 + arc.itemRadius)
      expect(item.x).toBeLessThanOrEqual(90 - arc.itemRadius)
      expect(item.y).toBeGreaterThanOrEqual(10 + arc.itemRadius)
      expect(item.y).toBeLessThanOrEqual(70 - arc.itemRadius)
    }
  })

  it('centres the icons when not even one fits', () => {
    const bounds: Rect = { x: 0, y: 0, width: 20, height: 10 }
    const items = layoutArc({ ...arc, count: 2, anchor: { x: 0, y: 0 }, bounds })
    expect(items).toEqual([
      expect.objectContaining({ x: 10, y: 5 }),
      expect.objectContaining({ x: 10, y: 5 }),
    ])
  })
})

describe('arcBounds', () => {
  const size = companionSize

  it('is the whole window when the window is inside the work area', () => {
    expect(arcBounds({ x: 500, y: 740, ...size }, workArea)).toEqual({ x: 0, y: 0, ...size })
  })

  it('cuts the part of the window past a side of the work area', () => {
    expect(arcBounds({ x: -138, y: 740, ...size }, workArea)).toEqual({
      x: 138,
      y: 0,
      width: 222,
      height: 300,
    })
    expect(arcBounds({ x: 1698, y: 800, ...size }, workArea)).toEqual({
      x: 0,
      y: 0,
      width: 222,
      height: 240,
    })
  })

  it('works with a work area that does not start at 0', () => {
    const second: Rect = { x: 1920, y: -200, width: 1280, height: 984 }
    expect(arcBounds({ x: 1880, y: -250, ...size }, second)).toEqual({
      x: 40,
      y: 50,
      width: 320,
      height: 250,
    })
  })

  it('is empty when the window is outside the work area', () => {
    const bounds = arcBounds({ x: 3000, y: 0, ...size }, workArea)
    expect(bounds.width).toBe(0)
    expect(bounds.height).toBe(0)
  })
})
