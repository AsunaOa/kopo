import { describe, expect, it } from 'vitest'
import { bounds, createBlob, polygonArea, stepBlob, type Blob, type BlobInput } from './blob'
import { liquidSkinConfig } from './config'

const config = liquidSkinConfig.blob
const radius = config.radius
const standing: BlobInput = {
  centre: { x: 0, y: -radius * 0.92 },
  scale: { x: 1, y: 1 },
  lean: 0,
  acceleration: { x: 0, y: 0 },
  grounded: true,
  held: false,
}

function run(blob: Blob, input: BlobInput, seconds: number): Blob {
  let current = blob
  for (let i = 0; i < Math.round(seconds * 60); i++)
    current = stepBlob(current, input, 1 / 60, config)
  return current
}

function size(blob: Blob): { width: number; height: number } {
  const box = bounds(blob.points)
  return { width: box.right - box.left, height: box.bottom - box.top }
}

const settled = run(createBlob(standing, config), standing, 3)
const rest = size(settled)

describe('polygonArea', () => {
  it('is positive for points going clockwise on screen', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]
    expect(polygonArea(square)).toBe(100)
  })
})

describe('blob', () => {
  it('settles into a round shape sitting on the floor', () => {
    const box = bounds(settled.points)
    expect(box.bottom).toBeCloseTo(0, 0)
    expect(rest.width).toBeGreaterThan(radius * 1.8)
    expect(rest.width).toBeLessThan(radius * 2.4)
    expect(rest.height).toBeGreaterThan(radius * 1.6)
    expect(Math.abs(polygonArea(settled.points) / (Math.PI * radius ** 2) - 1)).toBeLessThan(0.15)
    // And stays still.
    const later = run(settled, standing, 1)
    expect(Math.abs(size(later).width - rest.width)).toBeLessThan(0.5)
  })

  it('splashes out wide when it lands, then pulls itself together', () => {
    // A sudden stop from 1200 px/s downwards, spread over a few frames.
    let blob = settled
    for (let i = 0; i < 3; i++) {
      blob = stepBlob(blob, { ...standing, acceleration: { x: 0, y: -24000 } }, 1 / 60, config)
    }
    let widest = 0
    let flattest = Infinity
    for (let i = 0; i < 30; i++) {
      blob = stepBlob(blob, standing, 1 / 60, config)
      widest = Math.max(widest, size(blob).width)
      flattest = Math.min(flattest, size(blob).height)
    }
    expect(widest).toBeGreaterThan(rest.width * 1.15)
    expect(flattest).toBeLessThan(rest.height * 0.85)
    const recovered = run(blob, standing, 3)
    expect(Math.abs(size(recovered).width - rest.width)).toBeLessThan(rest.width * 0.03)
  })

  it('hangs and stretches when held', () => {
    const held = run(settled, { ...standing, grounded: false, held: true }, 2)
    expect(size(held).height).toBeGreaterThan(rest.height * 1.08)
    // The top stays where it was held.
    expect(bounds(held.points).top).toBeCloseTo(bounds(settled.points).top, -1)
  })

  it('lags behind when carried sideways', () => {
    const lifted = run(settled, { ...standing, grounded: false, held: true }, 1)
    const pulled = run(
      lifted,
      { ...standing, grounded: false, held: true, acceleration: { x: 3000, y: 0 } },
      0.15,
    )
    const before = bounds(lifted.points)
    const after = bounds(pulled.points)
    // Pulled to the right, the bottom swings left.
    expect((after.left + after.right) / 2).toBeLessThan((before.left + before.right) / 2 - 2)
  })

  it('keeps its volume when squashed by the scale', () => {
    const wide = { ...standing, scale: { x: 1.2, y: 0.8 } }
    const blob = run(settled, wide, 3)
    const expected = Math.PI * radius ** 2 * 1.2 * 0.8
    expect(Math.abs(polygonArea(blob.points) / expected - 1)).toBeLessThan(0.15)
    expect(size(blob).width).toBeGreaterThan(rest.width * 1.1)
  })

  it('stays sane under wild shaking', () => {
    let blob = settled
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647 - 0.5
    }
    for (let i = 0; i < 600; i++) {
      const input = {
        ...standing,
        grounded: i % 200 > 100,
        held: i % 200 <= 100,
        acceleration: { x: random() * 200000, y: random() * 200000 },
      }
      blob = stepBlob(blob, input, 1 / 60, config)
      for (const p of blob.points) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
        expect(Math.hypot(p.x, p.y + radius)).toBeLessThan(radius * 4)
      }
    }
  })

  it('ignores bad or long time steps', () => {
    expect(stepBlob(settled, standing, Number.NaN, config)).toEqual(settled)
    expect(stepBlob(settled, standing, -1, config)).toEqual(settled)
    const long = stepBlob(settled, { ...standing, acceleration: { x: 0, y: -24000 } }, 30, config)
    const short = stepBlob(
      settled,
      { ...standing, acceleration: { x: 0, y: -24000 } },
      0.05,
      config,
    )
    expect(long).toEqual(short)
  })
})
