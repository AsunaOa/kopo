import type { SkinFrame } from '@kopo/plugin-api'
import { describe, expect, it } from 'vitest'
import { defaultSkinConfig as config } from './config'
import { bodyPose } from './pose'

const base: SkinFrame = {
  mode: 'idle',
  facing: 1,
  gaze: { x: 0, y: 0 },
  expression: 'neutral',
  squash: 0,
  motion: { x: 0, y: 0 },
  time: 0,
}

function over(frame: Partial<SkinFrame>, seconds = 4) {
  const poses = []
  for (let t = 0; t < seconds; t += 1 / 60)
    poses.push(bodyPose({ ...base, ...frame, time: t }, config, 0))
  return poses
}

describe('bodyPose', () => {
  it('breathes gently while idle, feet on the floor', () => {
    const poses = over({ mode: 'idle' })
    const heights = poses.map((p) => p.scaleY)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.02)
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.05)
    expect(poses.every((p) => p.bob === 0 && p.leftFootLift === 0 && p.grounded)).toBe(true)
  })

  it('breathes slower and deeper while asleep, eyes closed', () => {
    const poses = over({ mode: 'sleep' }, 6)
    const heights = poses.map((p) => p.scaleY)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.06)
    expect(poses.every((p) => p.blink === 1)).toBe(true)
  })

  it('walks with alternating steps, a bounce and a lean', () => {
    const poses = over({ mode: 'walk', facing: -1 }, 2)
    expect(poses.some((p) => p.leftFootLift > 2 && p.rightFootLift === 0)).toBe(true)
    expect(poses.some((p) => p.rightFootLift > 2 && p.leftFootLift === 0)).toBe(true)
    expect(poses.every((p) => !(p.leftFootLift > 0 && p.rightFootLift > 0))).toBe(true)
    expect(Math.max(...poses.map((p) => p.bob))).toBeGreaterThan(1.5)
    expect(poses.every((p) => p.lean < 0)).toBe(true)
  })

  it('is off the floor while falling or held', () => {
    expect(bodyPose({ ...base, mode: 'fall' }, config, 0).grounded).toBe(false)
    expect(bodyPose({ ...base, mode: 'drag' }, config, 0).grounded).toBe(false)
  })

  it('squashes wide and short, stretches tall and thin', () => {
    const squashed = bodyPose({ ...base, squash: 0.2 }, config, 0)
    const stretched = bodyPose({ ...base, squash: -0.2 }, config, 0)
    expect(squashed.scaleX).toBeGreaterThan(1.15)
    expect(squashed.scaleY).toBeLessThan(0.85)
    expect(stretched.scaleX).toBeLessThan(0.85)
    expect(stretched.scaleY).toBeGreaterThan(1.15)
  })

  it('wiggles while petted and stays on the floor for every reaction', () => {
    const leans = over({ mode: 'petted' }, 1).map((p) => p.lean)
    expect(Math.max(...leans)).toBeGreaterThan(0.05)
    expect(Math.min(...leans)).toBeLessThan(-0.05)
    for (const mode of ['typing', 'surprised', 'petted'] as const) {
      expect(bodyPose({ ...base, mode }, config, 0).grounded).toBe(true)
    }
  })

  it('passes the blink through when awake', () => {
    expect(bodyPose(base, config, 0.7).blink).toBe(0.7)
  })
})
