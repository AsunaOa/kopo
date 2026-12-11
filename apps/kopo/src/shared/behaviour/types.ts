import type { Rect, Size, Vec } from '../geometry'

// Adding a mode means adding it here and giving it an entry in the `modes`
// table (modes.ts). The compiler points at the table until it is done.
export type Mode = 'idle' | 'walk' | 'sleep' | 'fall' | 'drag'

export type Facing = -1 | 1

export type ActivitySource = 'cursor' | 'key'

export interface BehaviourState {
  mode: Mode
  // Seconds spent in the current mode.
  modeTime: number
  // How long the current idle or walk lasts before Kopo picks what to do next.
  // 0 for modes that end on an event instead.
  modeDuration: number
  // Bottom centre of Kopo (where its feet are), in screen coordinates.
  position: Vec
  // Pixels per second.
  velocity: Vec
  facing: Facing
  // Seconds since the last cursor or keyboard activity.
  inactiveFor: number
  // Set from the Sleep menu item. Kopo then stays asleep until a `wake` event,
  // whatever the activity.
  sleepRequested: boolean
  // Kopo's feet relative to the pointer, so a drag does not make it jump.
  grabOffset: Vec
  // Where Kopo lives: it walks on the bottom edge and bounces off the sides.
  workArea: Rect
  size: Size
  // State of the random generator, so `step` stays pure and repeatable.
  seed: number
}

export type BehaviourEvent =
  | { type: 'tick' }
  | { type: 'activity'; source: ActivitySource }
  | { type: 'drag.start'; pointer: Vec }
  | { type: 'drag.move'; pointer: Vec }
  | { type: 'drag.end' }
  | { type: 'sleep' }
  | { type: 'wake' }
  | { type: 'workArea.changed'; workArea: Rect }
  | { type: 'size.changed'; size: Size }

export interface BehaviourConfig {
  // Pixels per second squared.
  gravity: number
  maxFallSpeed: number
  // Pixels per second.
  walkSpeed: number
  // Seconds of inactivity before Kopo falls asleep.
  sleepAfter: number
  // Seconds, picked at random between min and max each time.
  idleDuration: readonly [min: number, max: number]
  walkDuration: readonly [min: number, max: number]
  // Chance (0 to 1) that Kopo walks rather than idles when it picks what to do next.
  walkChance: number
  // Longest time step used for movement, so a stalled frame does not teleport Kopo.
  maxStep: number
  // How far above the floor Kopo can be and still count as standing on it.
  groundTolerance: number
}

export const defaultBehaviourConfig: BehaviourConfig = {
  gravity: 2000,
  maxFallSpeed: 1600,
  walkSpeed: 40,
  sleepAfter: 60,
  idleDuration: [2, 6],
  walkDuration: [2, 7],
  walkChance: 0.4,
  maxStep: 0.1,
  groundTolerance: 0.5,
}
