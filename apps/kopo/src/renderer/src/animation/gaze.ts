import type { KopoMode } from '@kopo/plugin-api'
import type { Vec } from '../../../shared/geometry'

// Within this distance (CSS px) Kopo looks straight at the pointer, whatever it is doing.
const nearby = 260
// Distance at which the gaze reaches its full length.
const fullReach = 120

// Where Kopo wants to look. `pointer` is relative to Kopo's eyes, undefined when unknown.
export function gazeTarget(mode: KopoMode, facing: -1 | 1, pointer: Vec | undefined): Vec {
  if (mode === 'sleep') return { x: 0, y: 0 }
  const distance = pointer ? Math.hypot(pointer.x, pointer.y) : Infinity
  const busy = mode === 'walk' || mode === 'typing'
  if (pointer && distance > 0 && (distance <= nearby || !busy)) {
    // Far away and idle: a lazier look in the pointer's direction.
    const length = distance <= nearby ? Math.min(1, distance / fullReach) : 0.5
    return { x: (pointer.x / distance) * length, y: (pointer.y / distance) * length }
  }
  if (mode === 'walk') return { x: facing * 0.7, y: 0.1 }
  // Watching the keyboard.
  if (mode === 'typing') return { x: 0, y: 0.6 }
  return { x: 0, y: 0 }
}

// Moves `current` towards `target`, covering most of the way in about 1/rate seconds.
export function approach(current: Vec, target: Vec, dt: number, rate: number): Vec {
  const t = 1 - Math.exp(-rate * Math.max(dt, 0))
  return { x: current.x + (target.x - current.x) * t, y: current.y + (target.y - current.y) * t }
}
