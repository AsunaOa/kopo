// Turns what the core says (mode, facing, pointer) and where the window is
// into a SkinFrame over time: a jelly spring for squash and stretch, a
// smoothed gaze, an expression and Kopo's motion on screen.
// Pure, so it can be tested without a canvas.

import type { CompanionActivity } from '../../../shared/companion'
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
  // Where Kopo is on screen now, and where it was at the previous frame.
  screen: Vec | undefined
  lastScreen: Vec | undefined
  // Smoothed velocity on screen, px/s.
  motion: Vec
  // An expression a plugin asked for, shown until `time` reaches `until`.
  shown: { expression: KopoExpression; until: number } | undefined
  // What a plugin has Kopo doing (ui.setActivity), and when the next foot
  // tap of `waiting` comes.
  activity: CompanionActivity | null
  nextTap: number
  // Kopo's voice is heard.
  talking: boolean
  // Leaning in to listen: where to (-1 left, 0 upright, 1 right) and how far
  // it is by now.
  leanTo: number
  lean: number
}

// While waiting, standing: a small tap of the foot every few seconds.
export const waitingTap = { every: 2.6, kick: 0.9 } as const

// Underdamped on purpose: Kopo wobbles a little after a landing.
const jelly = { stiffness: 260, damping: 11 }
const gazeRate = 9
// The window moves in steps (30 to 60 times per second), not every frame, so
// the raw velocity is jumpy. This evens it out.
const motionRate = 18
const leanRate = 7
// Faster than this is a jump to another place (a display change), not motion.
const fastestMotion = 4000

export function createAnimator(mode: KopoMode = 'idle', facing: -1 | 1 = 1): AnimatorState {
  return {
    time: 0,
    mode,
    modeTime: 0,
    facing,
    pointer: undefined,
    gaze: { x: 0, y: 0 },
    squash: { value: 0, velocity: 0 },
    screen: undefined,
    lastScreen: undefined,
    motion: { x: 0, y: 0 },
    shown: undefined,
    activity: null,
    nextTap: 0,
    talking: false,
    leanTo: 0,
    lean: 0,
  }
}

export function setActivity(
  state: AnimatorState,
  activity: CompanionActivity | null,
): AnimatorState {
  if (activity === state.activity) return state
  return { ...state, activity, nextTap: state.time + 1 }
}

export function setTalking(state: AnimatorState, talking: boolean): AnimatorState {
  return talking === state.talking ? state : { ...state, talking }
}

export function setLean(state: AnimatorState, leanTo: number): AnimatorState {
  return leanTo === state.leanTo ? state : { ...state, leanTo }
}

// How far the mouth is open while talking, 0 to 1: about seven times a
// second, never twice quite the same.
export function mouthAt(time: number): number {
  const flap = (Math.sin(time * 44) + 1) / 2
  const change = 0.7 + 0.3 * Math.sin(time * 13)
  return flap * change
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

// Shows an expression for a while (ui.setExpression). Asleep, Kopo keeps its
// sleepy face.
export function showExpression(
  state: AnimatorState,
  expression: KopoExpression,
  seconds: number,
): AnimatorState {
  return { ...state, shown: { expression, until: state.time + Math.max(0, seconds) } }
}

// Where Kopo is on screen, in CSS pixels. Called once per frame before advancing.
export function setScreenPosition(state: AnimatorState, screen: Vec): AnimatorState {
  return { ...state, screen }
}

export function setPointer(state: AnimatorState, pointer: Vec | undefined): AnimatorState {
  return { ...state, pointer }
}

export function advanceAnimator(state: AnimatorState, dt: number): AnimatorState {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0
  const time = state.time + step
  const tap = state.activity === 'waiting' && state.mode === 'idle' && time >= state.nextTap
  const kick = tap ? waitingTap.kick : 0
  return {
    ...state,
    nextTap: tap ? time + waitingTap.every : state.nextTap,
    time,
    modeTime: state.modeTime + step,
    gaze: approach(state.gaze, gazeTarget(state.mode, state.facing, state.pointer), step, gazeRate),
    lean: approach({ x: state.lean, y: 0 }, { x: leanTarget(state), y: 0 }, step, leanRate).x,
    squash: stepSpring(
      { ...state.squash, velocity: state.squash.velocity + kick },
      squashTarget(state.mode),
      step,
      jelly,
    ),
    lastScreen: state.screen,
    motion: approach(state.motion, rawMotion(state, step), step, motionRate),
  }
}

// Asleep, held or falling, Kopo does not lean.
function leanTarget({ mode, leanTo }: AnimatorState): number {
  return mode === 'sleep' || mode === 'drag' || mode === 'fall' ? 0 : leanTo
}

function rawMotion(state: AnimatorState, dt: number): Vec {
  const { screen, lastScreen } = state
  if (!screen || !lastScreen || dt <= 0) return { x: 0, y: 0 }
  const velocity = { x: (screen.x - lastScreen.x) / dt, y: (screen.y - lastScreen.y) / dt }
  if (Math.hypot(velocity.x, velocity.y) > fastestMotion) return { x: 0, y: 0 }
  return velocity
}

export function frameOf(state: AnimatorState): SkinFrame {
  return {
    mode: state.mode,
    facing: state.facing,
    gaze: state.gaze,
    expression:
      state.shown && state.time < state.shown.until && state.mode !== 'sleep'
        ? state.shown.expression
        : // Listening, Kopo is all eyes and ears: it keeps them open.
          state.activity !== null && state.activity !== 'listening' && state.mode === 'idle'
          ? 'focused'
          : expressionFor(state.mode, state.modeTime),
    // Asleep or held, Kopo keeps the mouth of its expression.
    mouth:
      state.talking && state.mode !== 'sleep' && state.mode !== 'drag' && state.mode !== 'fall'
        ? mouthAt(state.time)
        : undefined,
    lean: state.lean,
    squash: Math.min(0.35, Math.max(-0.3, state.squash.value)),
    motion: state.motion,
    time: state.time,
  }
}

// The expression follows the mode, unless a plugin asked for one.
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
