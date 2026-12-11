// Short reactions to the user: surprise when the cursor whooshes past, a
// happy bounce while they type, and a wiggle when petted. Each one is rate
// limited so Kopo never feels twitchy.

import type { Vec } from '../geometry'
import { enterMode } from './modes'
import type { BehaviourConfig, BehaviourState, Facing } from './types'

// A cursor that moved longer ago than this is a new movement, not a fast one.
const longestCursorGap = 0.25

export function onCursor(
  state: BehaviourState,
  pointer: Vec,
  config: BehaviourConfig,
): BehaviourState {
  const startled = isStartle(state, pointer, config)
  const next: BehaviourState = {
    ...state,
    inactiveFor: 0,
    cursor: { x: pointer.x, y: pointer.y, at: state.clock },
  }
  const calm = next.mode === 'idle' || next.mode === 'walk' || next.mode === 'typing'
  if (!startled || !calm || next.sleepRequested || next.clock < next.surpriseReadyAt) return next
  // Turn towards whatever just flew by.
  const facing: Facing = pointer.x < next.position.x ? -1 : 1
  const surprised: BehaviourState = {
    ...next,
    facing,
    surpriseReadyAt: next.clock + config.surpriseCooldown,
  }
  return enterMode(surprised, 'surprised', config)
}

// True when the cursor moved fast and its path came close to Kopo's body.
export function isStartle(state: BehaviourState, pointer: Vec, config: BehaviourConfig): boolean {
  const previous = state.cursor
  if (!previous) return false
  const elapsed = state.clock - previous.at
  if (elapsed <= 0 || elapsed > longestCursorGap) return false
  const travelled = Math.hypot(pointer.x - previous.x, pointer.y - previous.y)
  if (travelled / elapsed < config.startleSpeed) return false
  // Cursor samples are far apart at speed, so check the whole path, not just its ends.
  return distanceToSegment(bodyCentre(state), previous, pointer) <= config.startleDistance
}

export function onKey(state: BehaviourState, config: BehaviourConfig): BehaviourState {
  const keyStreak = state.clock - state.lastKeyAt <= config.keyGap ? state.keyStreak + 1 : 1
  const next = { ...state, inactiveFor: 0, keyStreak, lastKeyAt: state.clock }
  if (next.mode === 'typing') return bounce(next, config)
  const free = next.mode === 'idle' || next.mode === 'walk'
  if (free && !next.sleepRequested && keyStreak >= config.typingStreak) {
    return bounce(enterMode(next, 'typing', config), config)
  }
  return next
}

export function onPet(state: BehaviourState, config: BehaviourConfig): BehaviourState {
  const next = { ...state, inactiveFor: 0 }
  const free =
    next.mode === 'idle' || next.mode === 'walk' || next.mode === 'typing' || next.mode === 'petted'
  if (!free || next.sleepRequested || next.clock - next.lastPetAt < config.petGap) return next
  // Petting again while petted starts the wiggle over, so it lasts as long as the petting.
  return enterMode({ ...next, lastPetAt: next.clock }, 'petted', config)
}

function bounce(state: BehaviourState, config: BehaviourConfig): BehaviourState {
  if (state.clock - state.lastBounceAt < config.bounceGap) return state
  return { ...state, bounces: state.bounces + 1, lastBounceAt: state.clock }
}

export function bodyCentre(state: BehaviourState): Vec {
  return { x: state.position.x, y: state.position.y - state.size.height / 2 }
}

export function distanceToSegment(point: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t =
    lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}
