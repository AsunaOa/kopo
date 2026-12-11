// Turns what the core says (mode, facing, pointer) into a SkinFrame over time:
// a jelly spring for squash and stretch, a smoothed gaze, and an expression.
// Pure, so it can be tested without a canvas.

import type { KopoExpression, KopoMode, SkinFrame } from '@kopo/plugin-api'
import type { Vec } from '../../../shared/geometry'
import { approach, gazeTarget } from './gaze'
import { stepSpring, type Spring } from './spring'

export interface AnimatorState {
  time: number
  mode: KopoMode
  // Seconds since the mode changed.
  modeTime: number
  facing: -1 | 1
  // Pointer relative to Kopo's eyes, undefined when unknown.
  pointer: Vec | undefined
  gaze: Vec
  squash: Spring
}

// Underdamped on purpose: Kopo wobbles a little after a landing.
const jelly = { stiffness: 260, damping: 11 }
const gazeRate = 9

export function createAnimator(mode: KopoMode = 'idle', facing: -1 | 1 = 1): AnimatorState {
  return {
    time: 0,
    mode,
    modeTime: 0,
    facing,
    pointer: undefined,
    gaze: { x: 0, y: 0 },
    squash: { value: 0, velocity: 0 },
  }
}

export function setPose(state: AnimatorState, mode: KopoMode, facing: -1 | 1): AnimatorState {
  if (mode === state.mode) return { ...state, facing }
  const kick = squashKick(state.mode, mode)
  return {
    ...state,
    mode,
    facing,
    modeTime: 0,
    squash: { value: state.squash.value, velocity: state.squash.velocity + kick },
  }
}

// One small hop while the user types.
export function bounce(state: AnimatorState): AnimatorState {
  return { ...state, squash: { ...state.squash, velocity: state.squash.velocity + 1.6 } }
}

export function setPointer(state: AnimatorState, pointer: Vec | undefined): AnimatorState {
  return { ...state, pointer }
}

export function advanceAnimator(state: AnimatorState, dt: number): AnimatorState {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0
  return {
    ...state,
    time: state.time + step,
    modeTime: state.modeTime + step,
    gaze: approach(state.gaze, gazeTarget(state.mode, state.facing, state.pointer), step, gazeRate),
    squash: stepSpring(state.squash, squashTarget(state.mode), step, jelly),
  }
}

export function frameOf(state: AnimatorState): SkinFrame {
  return {
    mode: state.mode,
    facing: state.facing,
    gaze: state.gaze,
    expression: expressionFor(state.mode, state.modeTime),
    squash: Math.min(0.35, Math.max(-0.3, state.squash.value)),
    time: state.time,
  }
}

// The expression follows the mode. Plugins will be able to set one for a
// while later on (ui.setExpression).
export function expressionFor(mode: KopoMode, modeTime: number): KopoExpression {
  switch (mode) {
    case 'sleep':
      return 'sleepy'
    case 'fall':
    case 'surprised':
      return 'surprised'
    case 'petted':
      return 'happy'
    case 'typing':
      // Happy to see the user busy, then watches with them.
      return modeTime < 1.5 ? 'happy' : 'focused'
    case 'drag':
      // A short "whoa" when picked up, then it enjoys the ride.
      return modeTime < 0.6 ? 'surprised' : 'happy'
    default:
      return 'neutral'
  }
}

// Shape Kopo settles into in each mode: stretched while falling or held,
// a little slumped while asleep.
export function squashTarget(mode: KopoMode): number {
  switch (mode) {
    case 'fall':
      return -0.12
    case 'drag':
      return -0.07
    case 'sleep':
      return 0.05
    case 'surprised':
      return -0.06
    case 'petted':
      return 0.06
    default:
      return 0
  }
}

// A push on the spring when the mode changes, so changes feel physical.
export function squashKick(previous: KopoMode, next: KopoMode): number {
  if (next === 'drag') return -2.5
  // A startled little jump.
  if (next === 'surprised') return -3.4
  // Squished by the petting.
  if (next === 'petted') return 2.6
  if (next === 'typing') return 1.2
  if (previous === 'fall') return 3.6
  if (previous === 'sleep') return -2
  if (next === 'sleep') return 0.8
  return 0
}
