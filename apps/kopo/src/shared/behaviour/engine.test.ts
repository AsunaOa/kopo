import { describe, expect, it } from 'vitest'
import { createBehaviourState, step } from './engine'
import {
  defaultBehaviourConfig,
  type BehaviourConfig,
  type BehaviourEvent,
  type BehaviourState,
} from './types'

// Time is fake: each test feeds `dt` by hand, 30 steps per second.
const fps = 30
const workArea = { x: 0, y: 0, width: 1000, height: 800 }
const size = { width: 80, height: 80 }
const floor = 800
const leftWall = 40
const rightWall = 960

// Fixed durations and no walking, unless a test says otherwise.
const calm: BehaviourConfig = {
  ...defaultBehaviourConfig,
  idleDuration: [3, 3],
  walkDuration: [4, 4],
  walkChance: 0,
}
const restless: BehaviourConfig = { ...calm, walkChance: 1 }

const tick: BehaviourEvent = { type: 'tick' }
const cursor: BehaviourEvent = { type: 'cursor', pointer: { x: 0, y: 0 } }
const key: BehaviourEvent = { type: 'key' }

function standing(config: BehaviourConfig = calm, x = 500): BehaviourState {
  return createBehaviourState({ workArea, size, position: { x, y: floor } }, config)
}

function walking(x: number, facing: -1 | 1, config: BehaviourConfig = calm): BehaviourState {
  return {
    ...standing(config, x),
    mode: 'walk',
    facing,
    velocity: { x: facing * config.walkSpeed, y: 0 },
    modeDuration: 100,
  }
}

function run(
  state: BehaviourState,
  seconds: number,
  config: BehaviourConfig = calm,
  event: BehaviourEvent = tick,
): BehaviourState {
  let current = state
  const steps = Math.round(seconds * fps)
  for (let i = 0; i < steps; i++) current = step(current, event, 1 / fps, config)
  return current
}

function send(state: BehaviourState, event: BehaviourEvent, config = calm): BehaviourState {
  return step(state, event, 1 / fps, config)
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) deepFreeze(inner)
    Object.freeze(value)
  }
  return value
}

describe('createBehaviourState', () => {
  it('starts idle in the middle of the floor by default', () => {
    const state = createBehaviourState({ workArea, size }, calm)
    expect(state.mode).toBe('idle')
    expect(state.position).toEqual({ x: 500, y: floor })
    expect(state.modeDuration).toBe(3)
  })

  it('starts falling when placed above the floor', () => {
    const state = createBehaviourState({ workArea, size, position: { x: 500, y: 300 } }, calm)
    expect(state.mode).toBe('fall')
  })

  it('counts as standing when just above the floor', () => {
    const state = createBehaviourState({ workArea, size, position: { x: 500, y: floor - 0.3 } })
    expect(state.mode).toBe('idle')
    expect(send(state, tick).position.y).toBe(floor)
  })

  it('picks idle durations within the configured range', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const state = createBehaviourState({ workArea, size, seed })
      expect(state.modeDuration).toBeGreaterThanOrEqual(2)
      expect(state.modeDuration).toBeLessThanOrEqual(6)
    }
  })
})

describe('step', () => {
  it('never mutates the state it is given', () => {
    const events: BehaviourEvent[] = [
      tick,
      cursor,
      { type: 'sleep' },
      { type: 'wake' },
      { type: 'drag.start', pointer: { x: 500, y: 790 } },
      { type: 'drag.move', pointer: { x: 400, y: 300 } },
      { type: 'drag.end' },
      { type: 'workArea.changed', workArea: { ...workArea, height: 900 } },
      { type: 'size.changed', size: { width: 100, height: 100 } },
    ]
    const states = [standing(), walking(500, 1), run(standing(), 61)]
    for (const state of states) {
      deepFreeze(state)
      for (const event of events) expect(() => step(state, event, 0.5, calm)).not.toThrow()
    }
  })

  it('is repeatable for the same seed', () => {
    const a = createBehaviourState({ workArea, size, seed: 9 })
    const b = createBehaviourState({ workArea, size, seed: 9 })
    expect(run(a, 120, defaultBehaviourConfig)).toEqual(run(b, 120, defaultBehaviourConfig))
  })

  it('ignores negative, infinite and NaN time steps', () => {
    const state = walking(500, 1)
    for (const dt of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const next = step(state, tick, dt, calm)
      expect(next.position).toEqual(state.position)
      expect(next.modeTime).toBe(state.modeTime)
      expect(next.inactiveFor).toBe(state.inactiveFor)
    }
  })
})

describe('idle', () => {
  it('stays idle and still until its duration is over', () => {
    const state = run(standing(), 2.9)
    expect(state.mode).toBe('idle')
    expect(state.position).toEqual({ x: 500, y: floor })
    expect(state.modeTime).toBeCloseTo(2.9)
  })

  it('starts a new idle when it does not choose to walk', () => {
    const state = run(standing(), 3.1)
    expect(state.mode).toBe('idle')
    expect(state.modeTime).toBeLessThan(0.2)
  })

  it('starts walking when it chooses to', () => {
    expect(run(standing(restless), 2.9, restless).mode).toBe('idle')
    const state = run(standing(restless), 3.1, restless)
    expect(state.mode).toBe('walk')
    expect(Math.abs(state.velocity.x)).toBe(restless.walkSpeed)
  })
})

describe('walk', () => {
  it('moves along the floor at walking speed', () => {
    const right = run(walking(500, 1), 1)
    expect(right.position.x).toBeCloseTo(540)
    expect(right.position.y).toBe(floor)
    expect(run(walking(500, -1), 1).position.x).toBeCloseTo(460)
  })

  it('bounces off the right edge', () => {
    const state = run(walking(rightWall - 10, 1), 1)
    expect(state.mode).toBe('walk')
    expect(state.facing).toBe(-1)
    expect(state.velocity.x).toBeLessThan(0)
    expect(state.position.x).toBeLessThan(rightWall - 20)
    expect(state.position.x).toBeGreaterThan(rightWall - 40)
  })

  it('bounces off the left edge', () => {
    const state = run(walking(leftWall + 10, -1), 1)
    expect(state.facing).toBe(1)
    expect(state.velocity.x).toBeGreaterThan(0)
    expect(state.position.x).toBeGreaterThan(leftWall + 20)
    expect(state.position.x).toBeLessThan(leftWall + 40)
  })

  it('never leaves the work area, even with long steps', () => {
    let state = walking(rightWall - 1, 1, { ...calm, walkSpeed: 5000 })
    for (let i = 0; i < 50; i++) {
      state = step(state, tick, 0.1, { ...calm, walkSpeed: 5000 })
      expect(state.position.x).toBeGreaterThanOrEqual(leftWall)
      expect(state.position.x).toBeLessThanOrEqual(rightWall)
    }
  })

  it('goes back to idle when its duration is over', () => {
    const state = { ...walking(500, 1), modeDuration: 4 }
    expect(run(state, 3.9).mode).toBe('walk')
    const after = run(state, 4.1)
    expect(after.mode).toBe('idle')
    expect(after.velocity).toEqual({ x: 0, y: 0 })
  })

  it('can chain into another walk', () => {
    const state = { ...walking(500, 1, restless), modeDuration: 4 }
    const after = run(state, 4.1, restless)
    expect(after.mode).toBe('walk')
    expect(after.modeTime).toBeLessThan(0.2)
  })
})

describe('sleep', () => {
  it('falls asleep after 60 s without activity', () => {
    expect(run(standing(), 59.5).mode).not.toBe('sleep')
    const state = run(standing(), 60.1)
    expect(state.mode).toBe('sleep')
    expect(state.velocity).toEqual({ x: 0, y: 0 })
  })

  it('falls asleep while walking too', () => {
    const state = run(standing(restless), 60.1, restless)
    expect(state.mode).toBe('sleep')
    expect(state.position.y).toBe(floor)
  })

  it('restarts the countdown on activity', () => {
    const active = send(run(standing(), 50), cursor)
    expect(run(active, 59.5).mode).not.toBe('sleep')
    expect(run(active, 60.1).mode).toBe('sleep')
  })

  it('stays asleep and still while nothing happens', () => {
    const asleep = run(standing(), 61)
    const later = run(asleep, 600)
    expect(later.mode).toBe('sleep')
    expect(later.position).toEqual(asleep.position)
  })

  it('wakes on cursor or keyboard activity', () => {
    const asleep = run(standing(), 61)
    for (const event of [cursor, key]) {
      const awake = send(asleep, event)
      expect(awake.mode).toBe('idle')
      expect(awake.inactiveFor).toBe(0)
      expect(run(awake, 59).mode).not.toBe('sleep')
    }
  })

  it('sleeps right away when asked, and activity does not wake it', () => {
    const asleep = send(standing(), { type: 'sleep' })
    expect(asleep.mode).toBe('sleep')
    expect(send(asleep, cursor).mode).toBe('sleep')
    expect(run(asleep, 100, calm, key).mode).toBe('sleep')
  })

  it('wakes when asked, with a fresh countdown', () => {
    const asleep = run(send(standing(), { type: 'sleep' }), 120)
    const awake = send(asleep, { type: 'wake' })
    expect(awake.mode).toBe('idle')
    expect(awake.sleepRequested).toBe(false)
    expect(run(awake, 59).mode).not.toBe('sleep')
  })

  it('does not fall asleep in the air or in the hand', () => {
    const held = send(standing(), { type: 'drag.start', pointer: { x: 500, y: 790 } })
    expect(run(held, 120).mode).toBe('drag')
    const falling = createBehaviourState({ workArea, size, position: { x: 500, y: -1e7 } }, calm)
    expect(send({ ...falling, inactiveFor: 120 }, tick).mode).toBe('fall')
  })
})

describe('fall', () => {
  const high = { x: 500, y: 400 }

  it('accelerates with gravity', () => {
    const start = createBehaviourState({ workArea, size, position: high }, calm)
    const a = run(start, 0.1)
    const b = run(start, 0.2)
    expect(a.position.y).toBeGreaterThan(high.y)
    expect(b.velocity.y).toBeGreaterThan(a.velocity.y)
    expect(b.position.y - a.position.y).toBeGreaterThan(a.position.y - high.y)
  })

  it('lands on the floor and goes idle', () => {
    // 400 px at 2000 px/s² takes about 0.63 s.
    const start = createBehaviourState({ workArea, size, position: high }, calm)
    expect(run(start, 0.5).mode).toBe('fall')
    const landed = run(start, 0.8)
    expect(landed.mode).toBe('idle')
    expect(landed.position).toEqual({ x: 500, y: floor })
    expect(landed.velocity).toEqual({ x: 0, y: 0 })
  })

  it('caps the fall speed', () => {
    const start = createBehaviourState({ workArea, size, position: { x: 500, y: -1e7 } }, calm)
    expect(run(start, 5).velocity.y).toBe(calm.maxFallSpeed)
  })

  it('caps the movement step after a stalled frame', () => {
    const start = createBehaviourState({ workArea, size, position: high }, calm)
    const next = step(start, tick, 10, calm)
    expect(next.mode).toBe('fall')
    expect(next.modeTime).toBe(10)
    expect(next.position.y - high.y).toBeLessThanOrEqual(calm.gravity * 0.1 * 0.1)
  })

  it('keeps sideways speed but stays inside the walls', () => {
    const start = createBehaviourState({ workArea, size, position: high }, calm)
    const drifting = run({ ...start, velocity: { x: 300, y: 0 } }, 0.2)
    expect(drifting.position.x).toBeCloseTo(560)
    const offscreen = send({ ...start, position: { x: -500, y: 400 } }, tick)
    expect(offscreen.position.x).toBe(leftWall)
    expect(offscreen.velocity.x).toBe(0)
  })
})

describe('drag', () => {
  const grab: BehaviourEvent = { type: 'drag.start', pointer: { x: 510, y: 760 } }

  it('starts from any mode', () => {
    const asleep = run(standing(), 61)
    const falling = createBehaviourState({ workArea, size, position: { x: 500, y: 100 } }, calm)
    for (const state of [standing(), walking(500, 1), asleep, falling]) {
      const held = send(state, grab)
      expect(held.mode).toBe('drag')
      expect(held.velocity).toEqual({ x: 0, y: 0 })
      expect(held.inactiveFor).toBe(0)
    }
  })

  it('follows the pointer without jumping', () => {
    const held = send(standing(), grab)
    expect(held.position).toEqual({ x: 500, y: floor })
    const moved = send(held, { type: 'drag.move', pointer: { x: 300, y: 200 } })
    expect(moved.position).toEqual({ x: 290, y: 240 })
  })

  it('can be carried anywhere, even outside the work area', () => {
    const held = send(standing(), grab)
    const moved = send(held, { type: 'drag.move', pointer: { x: -2000, y: -500 } })
    expect(moved.position).toEqual({ x: -2010, y: -460 })
  })

  it('ignores gravity and time while held', () => {
    const held = send(send(standing(), grab), { type: 'drag.move', pointer: { x: 300, y: 200 } })
    const later = run(held, 30)
    expect(later.mode).toBe('drag')
    expect(later.position).toEqual(held.position)
  })

  it('falls on release and lands where it was dropped', () => {
    const held = send(send(standing(), grab), { type: 'drag.move', pointer: { x: 300, y: 200 } })
    const released = send(held, { type: 'drag.end' })
    expect(released.mode).toBe('fall')
    const landed = run(released, 2)
    expect(landed.mode).toBe('idle')
    expect(landed.position).toEqual({ x: 290, y: floor })
  })

  it('ignores move and end events when not held', () => {
    const state = standing()
    const moved = send(state, { type: 'drag.move', pointer: { x: 100, y: 100 } })
    expect(moved.mode).toBe('idle')
    expect(moved.position).toEqual(state.position)
    expect(send(state, { type: 'drag.end' }).mode).toBe('idle')
  })

  it('goes back to sleep after landing when sleep was asked for', () => {
    const held = send(send(standing(), { type: 'sleep' }), grab)
    expect(held.mode).toBe('drag')
    const landed = run(send(held, { type: 'drag.end' }), 2)
    expect(landed.mode).toBe('sleep')
  })
})

describe('arc menu', () => {
  const menuOpen: BehaviourEvent = { type: 'menu', open: true }
  const menuClosed: BehaviourEvent = { type: 'menu', open: false }

  it('stops walking when the menu opens, so the icons stay put', () => {
    const state = send(walking(500, 1, restless), menuOpen, restless)
    expect(state.mode).toBe('idle')
    expect(state.velocity).toEqual({ x: 0, y: 0 })
    const later = run(state, 30, restless)
    expect(later.mode).toBe('idle')
    expect(later.position).toEqual(state.position)
  })

  it('walks again once the menu closes', () => {
    const open = run(send(standing(restless), menuOpen, restless), 5, restless)
    const closed = run(send(open, menuClosed, restless), 5, restless)
    expect(closed.mode).toBe('walk')
  })

  it('does not doze off while the menu is open', () => {
    const state = run(send(standing(), menuOpen), 120)
    expect(state.mode).toBe('idle')
    expect(run(send(state, menuClosed), 60.1).mode).toBe('sleep')
  })

  it('still sleeps when asked to', () => {
    const state = send(send(standing(), menuOpen), { type: 'sleep' })
    expect(run(state, 1).mode).toBe('sleep')
  })
})

describe('busy', () => {
  const busy: BehaviourEvent = { type: 'busy', busy: true }
  const free: BehaviourEvent = { type: 'busy', busy: false }

  it('stays put and awake while a plugin keeps Kopo busy', () => {
    const state = send(walking(500, 1, restless), busy, restless)
    const later = run(state, 120, restless)
    expect(later.mode).toBe('idle')
    expect(later.position.x).toBeCloseTo(state.position.x, 0)
  })

  it('walks and dozes off again once free', () => {
    const state = run(send(standing(), busy), 120)
    expect(state.mode).toBe('idle')
    expect(run(send(state, free), 60.1).mode).toBe('sleep')
    const restlessFree = run(
      send(run(send(standing(restless), busy, restless), 5, restless), free, restless),
      5,
      restless,
    )
    expect(restlessFree.mode).toBe('walk')
  })
})

describe('work area and size', () => {
  it('falls when the floor drops away', () => {
    const changed = send(standing(), {
      type: 'workArea.changed',
      workArea: { ...workArea, height: 840 },
    })
    expect(changed.mode).toBe('fall')
    expect(run(changed, 1).position.y).toBe(840)
  })

  it('snaps up when the floor rises', () => {
    const changed = send(standing(), {
      type: 'workArea.changed',
      workArea: { ...workArea, height: 760 },
    })
    expect(changed.mode).toBe('idle')
    expect(changed.position.y).toBe(760)
  })

  it('moves back inside when the work area gets narrower', () => {
    const changed = send(standing(), {
      type: 'workArea.changed',
      workArea: { ...workArea, width: 300 },
    })
    expect(changed.position.x).toBe(260)
  })

  it('stays centred in a work area narrower than Kopo', () => {
    const narrow = { x: 100, y: 0, width: 50, height: 800 }
    const changed = send(walking(500, 1), { type: 'workArea.changed', workArea: narrow })
    expect(changed.position.x).toBe(125)
    expect(run(changed, 5).position.x).toBe(125)
  })

  it('follows a work area on another monitor', () => {
    const left = { x: -1280, y: 100, width: 1280, height: 900 }
    const dropped = send(send(standing(), { type: 'drag.start', pointer: { x: 500, y: 800 } }), {
      type: 'drag.move',
      pointer: { x: -600, y: 500 },
    })
    const moved = send(dropped, { type: 'workArea.changed', workArea: left })
    const landed = run(send(moved, { type: 'drag.end' }), 2)
    expect(landed.position).toEqual({ x: -600, y: 1000 })
  })

  it('uses the new size for the walls', () => {
    const state = send(standing(calm, 950), {
      type: 'size.changed',
      size: { width: 200, height: 200 },
    })
    expect(state.position.x).toBe(900)
  })

  it('wakes from a fall back into sleep when still inactive', () => {
    const asleep = run(standing(), 61)
    const changed = send(asleep, {
      type: 'workArea.changed',
      workArea: { ...workArea, height: 900 },
    })
    expect(changed.mode).toBe('fall')
    expect(run(changed, 2).mode).toBe('sleep')
  })
})

describe('a long day on the desktop', () => {
  it('idles and walks, stays on the floor and inside the walls', () => {
    let state = createBehaviourState({ workArea, size, seed: 3 })
    const seen = new Set<string>()
    for (let second = 0; second < 600; second++) {
      // Someone moves the mouse every 20 s, so Kopo stays awake.
      state = run(state, 1, defaultBehaviourConfig, second % 20 === 0 ? cursor : tick)
      seen.add(state.mode)
      expect(state.position.y).toBe(floor)
      expect(state.position.x).toBeGreaterThanOrEqual(leftWall)
      expect(state.position.x).toBeLessThanOrEqual(rightWall)
    }
    expect(seen).toEqual(new Set(['idle', 'walk']))
  })
})
