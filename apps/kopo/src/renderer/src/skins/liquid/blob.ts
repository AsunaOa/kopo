// A soft body for the liquid skin: a ring of points around a centre.
//
// Each point is pulled back to its place in the rest shape (shape), towards
// the middle of its two neighbours (surface tension, which makes waves run
// along the edge) and outwards when the blob has lost area (pressure, which
// keeps the amount of "liquid" the same, so a squashed blob spreads out).
// It also feels its weight and, since the drawing moves with the window,
// the opposite of Kopo's acceleration on screen: when Kopo stops falling,
// the liquid keeps going and splashes on the floor.
//
// Pure: the blob is a value, and stepBlob returns a new one.

import type { Vec } from '../../../../shared/geometry'

export interface Blob {
  points: Vec[]
  velocities: Vec[]
}

export interface BlobInput {
  // Centre of the rest shape, in skin coordinates (the floor is y = 0).
  centre: Vec
  // Stretch of the rest shape, 1 for a circle of the configured radius.
  scale: Vec
  // Tilts the rest shape: the top moves right by this much per pixel of height.
  lean: number
  // Kopo's acceleration on screen, px/s².
  acceleration: Vec
  // The floor holds the blob up. False while falling or held.
  grounded: boolean
  // Held by the user: the top of the blob is pinned, the rest hangs.
  held: boolean
}

export interface BlobConfig {
  count: number
  radius: number
  // Spring back to the rest shape. Lower is runnier.
  shape: number
  // Pull towards the neighbours. Higher is smoother, with longer waves.
  surface: number
  // Push back when the area shrinks, per unit of lost area.
  pressure: number
  damping: number
  // How heavy the liquid feels standing and held (px/s²).
  weight: number
  heldWeight: number
  // How much of Kopo's own acceleration the liquid feels.
  inertia: number
  // Larger accelerations are cut, so a jump to another display does not explode the blob.
  maxAcceleration: number
  // How strongly the top is held while dragging, and how wide that grip is (radians).
  grip: number
  gripWidth: number
  // Sideways speed lost per second on the floor.
  floorFriction: number
  // Furthest a point may be from its rest place, in radii, so the blob never
  // tears apart however hard it is shaken.
  maxStretch: number
}

const slice = 1 / 120
// After a long pause (hidden window, sleeping laptop) the blob just resumes.
const longestStep = 0.05

// Rest position of point i, relative to the centre. Point 0 is at the top,
// then clockwise.
export function restOffset(i: number, count: number, radius: number, scale: Vec): Vec {
  const angle = (i / count) * Math.PI * 2 - Math.PI / 2
  return { x: Math.cos(angle) * radius * scale.x, y: Math.sin(angle) * radius * scale.y }
}

export function createBlob(input: BlobInput, config: BlobConfig): Blob {
  const points: Vec[] = []
  const velocities: Vec[] = []
  for (let i = 0; i < config.count; i++) {
    const offset = restOffset(i, config.count, config.radius, input.scale)
    points.push({
      x: input.centre.x + offset.x,
      y: Math.min(input.grounded ? 0 : Infinity, input.centre.y + offset.y),
    })
    velocities.push({ x: 0, y: 0 })
  }
  return { points, velocities }
}

export function stepBlob(blob: Blob, input: BlobInput, dt: number, config: BlobConfig): Blob {
  let left = Math.min(Number.isFinite(dt) ? Math.max(dt, 0) : 0, longestStep)
  let current = blob
  while (left > 0) {
    const h = Math.min(left, slice)
    current = substep(current, input, h, config)
    left -= h
  }
  return current
}

function substep(blob: Blob, input: BlobInput, h: number, config: BlobConfig): Blob {
  const { points, velocities } = blob
  const n = points.length
  const restArea = Math.PI * config.radius ** 2 * input.scale.x * input.scale.y
  const missing = (restArea - polygonArea(points)) / restArea

  const accel = clampLength(input.acceleration, config.maxAcceleration)
  const weight = input.held ? config.heldWeight : config.weight
  // What every point feels besides the springs: its weight, minus Kopo's acceleration.
  const fieldX = -accel.x * config.inertia
  const fieldY = weight - accel.y * config.inertia

  const nextPoints: Vec[] = new Array(n)
  const nextVelocities: Vec[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const p = points[i] as Vec
    const v = velocities[i] as Vec
    const prev = points[(i - 1 + n) % n] as Vec
    const next = points[(i + 1) % n] as Vec
    const offset = restOffset(i, n, config.radius, input.scale)
    const target = {
      x: input.centre.x + offset.x - input.lean * offset.y,
      y: input.centre.y + offset.y,
    }

    let fx = config.shape * (target.x - p.x) + fieldX
    let fy = config.shape * (target.y - p.y) + fieldY

    fx += config.surface * ((prev.x + next.x) / 2 - p.x)
    fy += config.surface * ((prev.y + next.y) / 2 - p.y)

    // Outward normal: the edge from prev to next turned a quarter clockwise
    // (points go clockwise on screen, with y down).
    const ex = next.x - prev.x
    const ey = next.y - prev.y
    const length = Math.hypot(ex, ey) || 1
    fx += (ey / length) * config.pressure * missing
    fy += (-ex / length) * config.pressure * missing

    if (input.held) {
      // Angle from the top, 0 to PI.
      const fromTop = Math.abs((((i / n) * Math.PI * 2 + Math.PI) % (Math.PI * 2)) - Math.PI)
      if (fromTop < config.gripWidth) {
        const hold = config.grip * (1 - fromTop / config.gripWidth)
        // The grip pins the point in place, so it does not feel the field.
        fx += hold * (target.x - p.x) - fieldX * (1 - fromTop / config.gripWidth)
        fy += hold * (target.y - p.y) - fieldY * (1 - fromTop / config.gripWidth)
      }
    }

    fx -= config.damping * v.x
    fy -= config.damping * v.y

    let vx = v.x + fx * h
    let vy = v.y + fy * h
    let x = p.x + vx * h
    let y = p.y + vy * h

    const away = Math.hypot(x - target.x, y - target.y)
    const limit = config.maxStretch * config.radius
    if (away > limit) {
      x = target.x + ((x - target.x) / away) * limit
      y = target.y + ((y - target.y) / away) * limit
      vx *= 0.5
      vy *= 0.5
    }

    if (input.grounded && y > 0) {
      y = 0
      if (vy > 0) vy = 0
      vx *= Math.max(0, 1 - config.floorFriction * h)
    }
    nextPoints[i] = { x, y }
    nextVelocities[i] = { x: vx, y: vy }
  }
  return { points: nextPoints, velocities: nextVelocities }
}

// Signed area, positive for points going clockwise on screen (y down).
export function polygonArea(points: readonly Vec[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as Vec
    const b = points[(i + 1) % points.length] as Vec
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

export function bounds(points: readonly Vec[]): {
  left: number
  right: number
  top: number
  bottom: number
} {
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const p of points) {
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
  }
  return { left, right, top, bottom }
}

function clampLength(v: Vec, max: number): Vec {
  const length = Math.hypot(v.x, v.y)
  if (length <= max) return v
  return { x: (v.x / length) * max, y: (v.y / length) * max }
}
