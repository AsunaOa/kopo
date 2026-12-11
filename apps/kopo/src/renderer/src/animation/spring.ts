// A damped spring, stepped in small fixed slices so it stays stable whatever
// the frame rate.

export interface Spring {
  value: number
  velocity: number
}

export interface SpringOptions {
  stiffness: number
  damping: number
}

const slice = 1 / 240
// After a long pause (hidden window, sleeping laptop) the spring just resumes.
const longestStep = 0.1

export function stepSpring(
  spring: Spring,
  target: number,
  dt: number,
  options: SpringOptions,
): Spring {
  let { value, velocity } = spring
  let left = Math.min(Math.max(dt, 0), longestStep)
  while (left > 0) {
    const h = Math.min(left, slice)
    const acceleration = -options.stiffness * (value - target) - options.damping * velocity
    velocity += acceleration * h
    value += velocity * h
    left -= h
  }
  return { value, velocity }
}
