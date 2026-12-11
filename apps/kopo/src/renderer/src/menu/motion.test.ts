import { describe, expect, it } from 'vitest'
import {
  createMenuMotion,
  hoverGrowth,
  iconPose,
  isFolded,
  stagger,
  stepMenuMotion,
  type MenuMotion,
} from './motion'

const frame = 1 / 60

function run(motion: MenuMotion, seconds: number, shown: boolean, hovered?: number): MenuMotion {
  let next = motion
  for (let t = 0; t < seconds - 1e-9; t += frame) next = stepMenuMotion(next, shown, hovered, frame)
  return next
}

function openOf(motion: MenuMotion, index: number): number {
  const icon = motion.icons[index]
  if (!icon) throw new Error(`no icon ${index}`)
  return icon.open.value
}

describe('menu motion', () => {
  it('starts folded', () => {
    const motion = createMenuMotion(7)
    expect(motion.icons).toHaveLength(7)
    expect(isFolded(motion)).toBe(true)
  })

  it('unfolds the icons one after the other', () => {
    const early = run(createMenuMotion(7), stagger * 2, true)
    expect(openOf(early, 0)).toBeGreaterThan(0)
    expect(openOf(early, 0)).toBeGreaterThan(openOf(early, 1))
    expect(openOf(early, 6)).toBe(0)
  })

  it('pops past its place, then settles there', () => {
    let motion = createMenuMotion(3)
    let peak = 0
    for (let t = 0; t < 1; t += frame) {
      motion = stepMenuMotion(motion, true, undefined, frame)
      peak = Math.max(peak, openOf(motion, 0))
    }
    expect(peak).toBeGreaterThan(1.02)
    for (let i = 0; i < 3; i++) expect(openOf(motion, i)).toBeCloseTo(1, 2)
  })

  it('folds back within the close time of the menu', () => {
    const open = run(createMenuMotion(7), 1, true)
    const closing = run(open, 0.2, false)
    expect(isFolded(closing)).toBe(true)
    expect(closing.clock).toBe(0)
  })

  it('grows and glows the hovered icon only', () => {
    const motion = run(createMenuMotion(3), 1, true, 1)
    const anchor = { x: 0, y: 0 }
    const place = { x: 0, y: -100 }
    const [first, second] = [0, 1].map((i) => {
      const icon = motion.icons[i]
      if (!icon) throw new Error('missing icon')
      return iconPose(icon, anchor, place)
    })
    expect(second?.scale).toBeCloseTo(1 + hoverGrowth, 2)
    expect(second?.glow).toBeCloseTo(1, 2)
    expect(first?.scale).toBeCloseTo(1, 2)
    expect(first?.glow).toBeCloseTo(0, 2)
  })

  it('places an icon between the anchor and its place while unfolding', () => {
    const icon = { open: { value: 0.5, velocity: 0 }, hover: { value: 0, velocity: 0 } }
    const pose = iconPose(icon, { x: 100, y: 200 }, { x: 100, y: 100 })
    expect(pose).toEqual({ x: 100, y: 150, scale: 0.5, glow: 0 })
  })
})
