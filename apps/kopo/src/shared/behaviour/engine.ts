// Kopo's behaviour as a pure function of the previous state, one event and the
// time that passed. No Electron, no clock, no Math.random: the caller feeds
// time and input in, and reads position and mode out.

import type { Rect, Size, Vec } from '../geometry'
import { enterMode, floorOf, modes } from './modes'
import {
  defaultBehaviourConfig,
  type BehaviourConfig,
  type BehaviourEvent,
  type BehaviourState,
} from './types'

export interface BehaviourInit {
  workArea: Rect
  size: Size
  // Where Kopo's feet start. Defaults to the middle of the floor.
  position?: Vec
  seed?: number
}

// Kopo starts idle on the floor, or falling when it starts above it.
export function createBehaviourState(
  init: BehaviourInit,
  config: BehaviourConfig = defaultBehaviourConfig,
): BehaviourState {
  const { workArea, size } = init
  const floor = workArea.y + workArea.height
  const position = init.position ?? { x: workArea.x + workArea.width / 2, y: floor }
  const base: BehaviourState = {
    mode: 'idle',
    modeTime: 0,
    modeDuration: 0,
    position,
    velocity: { x: 0, y: 0 },
    facing: 1,
    inactiveFor: 0,
    sleepRequested: false,
    grabOffset: { x: 0, y: 0 },
    workArea,
    size,
    seed: init.seed ?? 1,
  }
  const startsInAir = position.y < floorOf(base) - config.groundTolerance
  return enterMode(base, startsInAir ? 'fall' : 'idle', config)
}

// `dt` is the time in seconds since the previous step. Timers (inactivity,
// mode durations) use all of it; movement uses at most `config.maxStep`.
export function step(
  state: BehaviourState,
  event: BehaviourEvent,
  dt: number,
  config: BehaviourConfig = defaultBehaviourConfig,
): BehaviourState {
  const elapsed = Number.isFinite(dt) && dt > 0 ? dt : 0
  const timed = {
    ...state,
    modeTime: state.modeTime + elapsed,
    inactiveFor: state.inactiveFor + elapsed,
  }
  const handled = handleSharedEvent(timed, event, config)
  return modes[handled.mode].update(handled, event, Math.min(elapsed, config.maxStep), config)
}

// What an event does whatever the mode. Mode specific reactions live in modes.ts.
function handleSharedEvent(
  state: BehaviourState,
  event: BehaviourEvent,
  config: BehaviourConfig,
): BehaviourState {
  switch (event.type) {
    case 'tick':
      return state
    case 'activity':
      return { ...state, inactiveFor: 0 }
    case 'sleep':
      return { ...state, sleepRequested: true }
    case 'wake':
      return { ...state, sleepRequested: false, inactiveFor: 0 }
    case 'workArea.changed':
      return { ...state, workArea: event.workArea }
    case 'size.changed':
      return { ...state, size: event.size }
    case 'drag.start': {
      const grabOffset = {
        x: state.position.x - event.pointer.x,
        y: state.position.y - event.pointer.y,
      }
      return enterMode({ ...state, inactiveFor: 0, grabOffset }, 'drag', config)
    }
    case 'drag.move':
    case 'drag.end':
      return { ...state, inactiveFor: 0 }
    default:
      return assertNever(event)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled behaviour event: ${JSON.stringify(value)}`)
}
