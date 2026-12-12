import { nextRandom } from './random'
import type { BehaviourConfig, BehaviourEvent, BehaviourState, Facing, Mode } from './types'

export interface ModeBehaviour {
  // Runs when Kopo enters the mode, after `mode`, `modeTime` and `modeDuration`
  // have been reset.
  enter(state: BehaviourState, config: BehaviourConfig): BehaviourState
  // Runs on every step while in the mode, after the shared event handling.
  // `dt` is already capped to `config.maxStep`.
  update(
    state: BehaviourState,
    event: BehaviourEvent,
    dt: number,
    config: BehaviourConfig,
  ): BehaviourState
}

export function enterMode(
  state: BehaviourState,
  mode: Mode,
  config: BehaviourConfig,
): BehaviourState {
  return modes[mode].enter({ ...state, mode, modeTime: 0, modeDuration: 0 }, config)
}

const still = { x: 0, y: 0 }

export const modes: { [M in Mode]: ModeBehaviour } = {
  idle: {
    enter(state, config) {
      const [duration, next] = randomBetween(state, config.idleDuration)
      return { ...next, velocity: still, modeDuration: duration }
    },
    update(state, _event, _dt, config) {
      const grounded = keepOnGround(state, config)
      if (grounded.mode !== state.mode) return grounded
      if (shouldSleep(grounded, config)) return enterMode(grounded, 'sleep', config)
      if (grounded.modeTime >= grounded.modeDuration) return chooseNext(grounded, config)
      return grounded
    },
  },

  walk: {
    enter(state, config) {
      const [duration, afterDuration] = randomBetween(state, config.walkDuration)
      const [roll, next] = random(afterDuration)
      const facing: Facing = roll < 0.5 ? -1 : 1
      return {
        ...next,
        facing,
        velocity: { x: facing * config.walkSpeed, y: 0 },
        modeDuration: duration,
      }
    },
    update(state, _event, dt, config) {
      const grounded = keepOnGround(state, config)
      if (grounded.mode !== state.mode) return grounded
      if (shouldSleep(grounded, config)) return enterMode(grounded, 'sleep', config)
      if (staysPut(grounded)) return enterMode(grounded, 'idle', config)
      const walked = bounceOffWalls({
        ...grounded,
        position: {
          x: grounded.position.x + grounded.facing * config.walkSpeed * dt,
          y: grounded.position.y,
        },
      })
      if (walked.modeTime >= walked.modeDuration) return chooseNext(walked, config)
      return walked
    },
  },

  sleep: {
    enter(state) {
      return { ...state, velocity: still }
    },
    update(state, _event, _dt, config) {
      const grounded = keepOnGround(state, config)
      if (grounded.mode !== state.mode) return grounded
      if (!shouldSleep(grounded, config)) return enterMode(grounded, 'idle', config)
      return grounded
    },
  },

  fall: {
    // Keeps the current velocity, so a walk that loses its floor drifts on.
    enter(state) {
      return state
    },
    update(state, _event, dt, config) {
      const vy = Math.min(state.velocity.y + config.gravity * dt, config.maxFallSpeed)
      const moved = clampToWalls({
        ...state,
        velocity: { x: state.velocity.x, y: vy },
        position: {
          x: state.position.x + state.velocity.x * dt,
          y: state.position.y + vy * dt,
        },
      })
      const floor = floorOf(moved)
      if (moved.position.y < floor) return moved
      const landed = { ...moved, position: { x: moved.position.x, y: floor }, velocity: still }
      return enterMode(landed, 'idle', config)
    },
  },

  typing: {
    // Kopo stops and watches the user type, bouncing now and then (see reactions.ts).
    enter(state) {
      return { ...state, velocity: still }
    },
    update(state, _event, _dt, config) {
      const grounded = keepOnGround(state, config)
      if (grounded.mode !== state.mode) return grounded
      if (grounded.sleepRequested) return enterMode(grounded, 'sleep', config)
      if (grounded.clock - grounded.lastKeyAt >= config.typingLinger) {
        return enterMode(grounded, 'idle', config)
      }
      return grounded
    },
  },

  surprised: {
    enter(state, config) {
      return { ...state, velocity: still, modeDuration: config.surpriseDuration }
    },
    update: updateReaction,
  },

  petted: {
    enter(state, config) {
      return { ...state, velocity: still, modeDuration: config.pettedDuration }
    },
    update: updateReaction,
  },

  drag: {
    enter(state) {
      return { ...state, velocity: still }
    },
    update(state, event, _dt, config) {
      if (event.type === 'drag.move') {
        return {
          ...state,
          position: {
            x: event.pointer.x + state.grabOffset.x,
            y: event.pointer.y + state.grabOffset.y,
          },
        }
      }
      if (event.type === 'drag.end') return enterMode(state, 'fall', config)
      return state
    },
  },
}

// Timed reactions stand still, then go back to idle.
function updateReaction(
  state: BehaviourState,
  _event: BehaviourEvent,
  _dt: number,
  config: BehaviourConfig,
): BehaviourState {
  const grounded = keepOnGround(state, config)
  if (grounded.mode !== state.mode) return grounded
  if (grounded.sleepRequested) return enterMode(grounded, 'sleep', config)
  if (grounded.modeTime >= grounded.modeDuration) return enterMode(grounded, 'idle', config)
  return grounded
}

// The menu is open or a plugin keeps Kopo busy: no walking, no dozing off.
function staysPut(state: BehaviourState): boolean {
  return state.menuOpen || state.busy
}

function shouldSleep(state: BehaviourState, config: BehaviourConfig): boolean {
  return state.sleepRequested || (!staysPut(state) && state.inactiveFor >= config.sleepAfter)
}

function chooseNext(state: BehaviourState, config: BehaviourConfig): BehaviourState {
  const [roll, next] = random(state)
  const walk = roll < config.walkChance && !staysPut(state)
  return enterMode(next, walk ? 'walk' : 'idle', config)
}

export function floorOf(state: BehaviourState): number {
  return state.workArea.y + state.workArea.height
}

// Horizontal range for Kopo's centre. When the work area is narrower than
// Kopo, both ends are its middle.
export function wallsOf(state: BehaviourState): { left: number; right: number } {
  const half = state.size.width / 2
  const left = state.workArea.x + half
  const right = state.workArea.x + state.workArea.width - half
  if (left <= right) return { left, right }
  const middle = state.workArea.x + state.workArea.width / 2
  return { left: middle, right: middle }
}

// For modes that stand on the floor: start falling when the floor dropped away
// (the taskbar was hidden, say), snap back up when it rose, stay inside the walls.
function keepOnGround(state: BehaviourState, config: BehaviourConfig): BehaviourState {
  const floor = floorOf(state)
  const clamped = clampToWalls(state)
  if (clamped.position.y < floor - config.groundTolerance) {
    return enterMode({ ...clamped, velocity: still }, 'fall', config)
  }
  if (clamped.position.y === floor) return clamped
  return { ...clamped, position: { x: clamped.position.x, y: floor } }
}

function clampToWalls(state: BehaviourState): BehaviourState {
  const { left, right } = wallsOf(state)
  const x = Math.min(Math.max(state.position.x, left), right)
  if (x === state.position.x) return state
  return {
    ...state,
    position: { x, y: state.position.y },
    velocity: { x: 0, y: state.velocity.y },
  }
}

function bounceOffWalls(state: BehaviourState): BehaviourState {
  const { left, right } = wallsOf(state)
  const { x, y } = state.position
  let facing = state.facing
  if (x <= left) facing = 1
  else if (x >= right) facing = -1
  if (facing === state.facing && x > left && x < right) return state
  return {
    ...state,
    facing,
    position: { x: Math.min(Math.max(x, left), right), y },
    velocity: { x: facing * Math.abs(state.velocity.x), y: 0 },
  }
}

function random(state: BehaviourState): [number, BehaviourState] {
  const [value, seed] = nextRandom(state.seed)
  return [value, { ...state, seed }]
}

function randomBetween(
  state: BehaviourState,
  [min, max]: readonly [number, number],
): [number, BehaviourState] {
  const [value, next] = random(state)
  return [min + value * (max - min), next]
}
