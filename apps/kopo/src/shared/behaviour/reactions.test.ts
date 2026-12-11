import { describe, expect, it } from 'vitest'
import type { Vec } from '../geometry'
import { createBehaviourState, step } from './engine'
import { distanceToSegment, isStartle } from './reactions'
import {
  defaultBehaviourConfig,
  type BehaviourConfig,
  type BehaviourEvent,
  type BehaviourState,
} from './types'

// Kopo stands at x 500 on a floor at y 800; its body centre is at (500, 752).
const workArea = { x: 0, y: 0, width: 1000, height: 800 }
const size = { width: 80, height: 96 }
const centre = { x: 500, y: 752 }
const frame = 1 / 30

// No idle/walk changes of their own during a test.
const config: BehaviourConfig = {
  ...defaultBehaviourConfig,
  idleDuration: [100, 100],
  walkDuration: [100, 100],
  walkChance: 0,
}

const tick: BehaviourEvent = { type: 'tick' }
const key: BehaviourEvent = { type: 'key' }
const pet: BehaviourEvent = { type: 'pet' }

function standing(): BehaviourState {
  return createBehaviourState({ workArea, size, position: { x: 500, y: 800 } }, config)
}

function send(state: BehaviourState, event: BehaviourEvent, dt = frame): BehaviourState {
  return step(state, event, dt, config)
}

function wait(state: BehaviourState, seconds: number): BehaviourState {
  let current = state
  for (let i = 0; i < Math.round(seconds * 30); i++) current = send(current, tick)
  return current
}

// The cursor moves from `from` to `to` in one 30 Hz sample.
function swipe(state: BehaviourState, from: Vec, to: Vec): BehaviourState {
  return send(send(state, { type: 'cursor', pointer: from }), { type: 'cursor', pointer: to })
}

// About 6000 px/s, straight through Kopo.
const whoosh = (state: BehaviourState) => swipe(state, { x: 400, y: 750 }, { x: 600, y: 750 })

function keys(state: BehaviourState, count: number, gap: number): BehaviourState {
  let current = state
  for (let i = 0; i < count; i++) current = send(current, key, gap)
  return current
}

describe('distanceToSegment', () => {
  it('measures to the closest point of the segment', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3)
    expect(distanceToSegment({ x: -4, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5)
  })
})

describe('isStartle', () => {
  const at = (state: BehaviourState, from: Vec) => send(state, { type: 'cursor', pointer: from })

  it('needs a previous cursor sample', () => {
    expect(isStartle(standing(), centre, config)).toBe(false)
  })

  it('is true for a fast move close to Kopo', () => {
    const state = { ...at(standing(), { x: 400, y: 750 }), clock: frame * 2 }
    expect(isStartle(state, { x: 600, y: 750 }, config)).toBe(true)
  })

  it('checks the whole path, not just where the samples landed', () => {
    const state = { ...at(standing(), { x: 300, y: 740 }), clock: frame * 2 }
    expect(isStartle(state, { x: 700, y: 760 }, config)).toBe(true)
  })

  it('is false for a slow move, or a fast one far away', () => {
    const near = { ...at(standing(), { x: 480, y: 750 }), clock: frame * 2 }
    expect(isStartle(near, { x: 520, y: 750 }, config)).toBe(false)
    const far = { ...at(standing(), { x: 100, y: 300 }), clock: frame * 2 }
    expect(isStartle(far, { x: 900, y: 300 }, config)).toBe(false)
  })

  it('ignores samples too far apart in time', () => {
    const state = { ...at(standing(), { x: 400, y: 750 }), clock: 1 }
    expect(isStartle(state, { x: 600, y: 750 }, config)).toBe(false)
  })
})

describe('surprise', () => {
  it('jumps when the cursor whooshes past, stops and turns to look', () => {
    const walking = { ...standing(), mode: 'walk' as const, facing: -1 as const }
    const state = whoosh(walking)
    expect(state.mode).toBe('surprised')
    expect(state.velocity).toEqual({ x: 0, y: 0 })
    expect(state.facing).toBe(1)
  })

  it('goes back to idle after a moment', () => {
    const state = whoosh(standing())
    expect(wait(state, 0.8).mode).toBe('surprised')
    expect(wait(state, 1).mode).toBe('idle')
  })

  it('is not surprised again before the cooldown', () => {
    const first = wait(whoosh(standing()), 2)
    expect(whoosh(first).mode).toBe('idle')
    const later = wait(first, config.surpriseCooldown)
    expect(whoosh(later).mode).toBe('surprised')
  })

  it('interrupts typing', () => {
    const typing = keys(standing(), 3, 0.2)
    expect(typing.mode).toBe('typing')
    expect(whoosh(typing).mode).toBe('surprised')
  })

  it('does not react while asleep, held, falling or being petted', () => {
    // A sleeping Kopo only wakes up on that sample. (The next fast one may surprise it.)
    const asleep = wait(send(standing(), { type: 'cursor', pointer: { x: 400, y: 750 } }), 61)
    expect(asleep.mode).toBe('sleep')
    expect(send(asleep, { type: 'cursor', pointer: { x: 600, y: 750 } }, 0.2).mode).toBe('idle')

    const requested = send(standing(), { type: 'sleep' })
    expect(whoosh(requested).mode).toBe('sleep')

    const held = send(standing(), { type: 'drag.start', pointer: centre })
    expect(whoosh(held).mode).toBe('drag')

    const falling = createBehaviourState({ workArea, size, position: { x: 500, y: 100 } }, config)
    expect(whoosh(falling).mode).toBe('fall')

    const petted = send(standing(), pet)
    expect(whoosh(petted).mode).toBe('petted')
  })

  it('counts as activity', () => {
    const state = whoosh(wait(standing(), 50))
    expect(state.inactiveFor).toBe(0)
  })
})

describe('typing', () => {
  it('starts after a few key presses in a row, with a bounce', () => {
    expect(keys(standing(), 2, 0.2).mode).toBe('idle')
    const state = keys(standing(), 3, 0.2)
    expect(state.mode).toBe('typing')
    expect(state.bounces).toBe(1)
  })

  it('does not start when the keys are far apart', () => {
    expect(keys(standing(), 10, 2).mode).toBe('idle')
  })

  it('stops walking to watch', () => {
    const walking = { ...standing(), mode: 'walk' as const, modeDuration: 100 }
    const state = keys(walking, 3, 0.2)
    expect(state.mode).toBe('typing')
    expect(state.velocity).toEqual({ x: 0, y: 0 })
    expect(wait(state, 2).position).toEqual(state.position)
  })

  it('bounces on key presses, but not faster than the bounce gap', () => {
    const started = keys(standing(), 3, 0.2)
    // 30 keys at 10 per second: 3 s of typing allows about 10 bounces, not 30.
    const typed = keys(started, 30, 0.1)
    const bounces = typed.bounces - started.bounces
    expect(bounces).toBeGreaterThanOrEqual(8)
    expect(bounces).toBeLessThanOrEqual(11)
  })

  it('keeps going while the user types and ends a little after', () => {
    const typed = keys(keys(standing(), 3, 0.2), 20, 1)
    expect(typed.mode).toBe('typing')
    expect(wait(typed, 2.3).mode).toBe('typing')
    expect(wait(typed, 2.7).mode).toBe('idle')
  })

  it('does not start while asleep, and sleeps when asked', () => {
    const requested = send(standing(), { type: 'sleep' })
    expect(keys(requested, 10, 0.1).mode).toBe('sleep')
    const typing = keys(standing(), 3, 0.2)
    expect(send(typing, { type: 'sleep' }).mode).toBe('sleep')
  })

  it('wakes a sleepy Kopo first, then reacts', () => {
    const asleep = wait(standing(), 61)
    const woken = send(asleep, key)
    expect(woken.mode).toBe('idle')
    expect(keys(woken, 3, 0.2).mode).toBe('typing')
  })
})

describe('petting', () => {
  it('wiggles for a moment, then goes back to idle', () => {
    const state = send(standing(), pet)
    expect(state.mode).toBe('petted')
    expect(wait(state, 1.3).mode).toBe('petted')
    expect(wait(state, 1.5).mode).toBe('idle')
  })

  it('stops a walk and counts as activity', () => {
    const walking = { ...standing(), mode: 'walk' as const, modeDuration: 100, inactiveFor: 30 }
    const state = send(walking, pet)
    expect(state.mode).toBe('petted')
    expect(state.velocity).toEqual({ x: 0, y: 0 })
    expect(state.inactiveFor).toBe(0)
  })

  it('treats quick clicks as one pet, and lasts while the petting goes on', () => {
    const first = wait(send(standing(), pet), 0.2)
    const spammed = send(first, pet)
    expect(spammed.modeTime).toBeGreaterThan(0.2)
    const again = send(wait(first, 0.4), pet)
    expect(again.mode).toBe('petted')
    expect(again.modeTime).toBeLessThan(0.05)
  })

  it('does nothing while held, falling or asked to sleep', () => {
    const held = send(standing(), { type: 'drag.start', pointer: centre })
    expect(send(held, pet).mode).toBe('drag')
    const falling = createBehaviourState({ workArea, size, position: { x: 500, y: 100 } }, config)
    expect(send(falling, pet).mode).toBe('fall')
    const requested = send(standing(), { type: 'sleep' })
    expect(send(requested, pet).mode).toBe('sleep')
  })
})

describe('rate limits', () => {
  it('stays calm under a storm of input', () => {
    let state = standing()
    let surprises = 0
    let changes = 0
    for (let i = 0; i < 60 * 30; i++) {
      // Every frame: a key press, a fast swipe through Kopo, and a click.
      const before = state.mode
      state = send(state, key)
      state = whoosh(state)
      state = send(state, pet)
      if (state.mode === 'surprised' && before !== 'surprised') surprises++
      if (state.mode !== before) changes++
    }
    // A minute of this gives at most one surprise per cooldown.
    expect(surprises).toBeLessThanOrEqual(Math.ceil(60 / config.surpriseCooldown) + 1)
    expect(changes).toBeLessThan(40)
  })
})
