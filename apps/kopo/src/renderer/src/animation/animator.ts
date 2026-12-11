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

// Until reactions exist (step 1.5), the expression follows the mode.
export function expressionFor(mode: KopoMode, modeTime: number): KopoExpression {
  switch (mode) {
    case 'sleep':
      return 'sleepy'
    case 'fall':
      return 'surprised'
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
    default:
      return 0
  }
}

// A push on the spring when the mode changes, so changes feel physical.
export function squashKick(previous: KopoMode, next: KopoMode): number {
  if (next === 'drag') return -2.5
  if (previous === 'fall') return 3.6
  if (previous === 'sleep') return -2
  if (next === 'sleep') return 0.8
  return 0
}
