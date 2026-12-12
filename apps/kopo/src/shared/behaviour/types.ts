import type { Rect, Size, Vec } from '../geometry'

// Adding a mode means adding it here and giving it an entry in the `modes`
// table (modes.ts). The compiler points at the table until it is done.
// `typing`, `surprised` and `petted` are short reactions to the user.
export type Mode = 'idle' | 'walk' | 'sleep' | 'fall' | 'drag' | 'typing' | 'surprised' | 'petted'

export type Facing = -1 | 1

export interface BehaviourState {
  mode: Mode
  // Seconds spent in the current mode.
  modeTime: number
  // How long the current idle, walk or reaction lasts before Kopo picks what
  // to do next. 0 for modes that end on an event instead.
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
  // Seconds since the engine started. Reactions use it for their rate limits.
  clock: number
  // Last cursor position and when it was seen, to measure its speed.
  cursor: (Vec & { at: number }) | undefined
  // Key presses in a row, each less than `keyGap` after the previous one.
  keyStreak: number
  lastKeyAt: number
  lastPetAt: number
  // Kopo is not surprised again before this time.
  surpriseReadyAt: number
  // Counts the little bounces Kopo makes while watching the user type. The
  // renderer animates one bounce each time it goes up.
  bounces: number
  lastBounceAt: number
  // The arc menu is open. Kopo stands still so the icons stay under the
  // pointer, and does not doze off while the user looks at them.
  menuOpen: boolean
  // A plugin keeps Kopo busy (kopo.ui.setActivity, a timer running, say). Kopo
  // stays where it is and does not doze off, as with the menu open.
  busy: boolean
}

export type BehaviourEvent =
  | { type: 'tick' }
  // The cursor moved. `pointer` is its position in screen coordinates.
  | { type: 'cursor'; pointer: Vec }
  // A key was pressed. Never which one.
  | { type: 'key' }
  // A click on Kopo that was not a drag.
  | { type: 'pet' }
  | { type: 'drag.start'; pointer: Vec }
  | { type: 'drag.move'; pointer: Vec }
  | { type: 'drag.end' }
  | { type: 'sleep' }
  | { type: 'wake' }
  | { type: 'menu'; open: boolean }
  | { type: 'busy'; busy: boolean }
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

  // Surprise: the cursor passes at least this fast (px/s) ...
  startleSpeed: number
  // ... within this distance (px) of the centre of Kopo's body.
  startleDistance: number
  surpriseDuration: number
  // Shortest time between two surprises.
  surpriseCooldown: number

  // Typing: this many key presses in a row, each within `keyGap` seconds of
  // the previous one, start the typing reaction ...
  typingStreak: number
  keyGap: number
  // ... which ends this long after the last key.
  typingLinger: number
  // Shortest time between two typing bounces.
  bounceGap: number

  pettedDuration: number
  // Clicks closer together than this are one pet.
  petGap: number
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

  startleSpeed: 2200,
  startleDistance: 110,
  surpriseDuration: 0.9,
  surpriseCooldown: 8,

  typingStreak: 3,
  keyGap: 1.5,
  typingLinger: 2.5,
  bounceGap: 0.3,

  pettedDuration: 1.4,
  petGap: 0.5,
}
