import { describe, expect, it } from 'vitest'
import {
  advanceAnimator,
  bounce,
  createAnimator,
  expressionFor,
  frameOf,
  setActivity,
  setLean,
  setTalking,
  setPointer,
  setPose,
  setScreenPosition,
  showExpression,
  squashKick,
  waitingTap,
  type AnimatorState,
} from './animator'
import { approach, gazeTarget } from './gaze'
import { stepSpring } from './spring'

function run(state: AnimatorState, seconds: number): AnimatorState {
  let current = state
  for (let i = 0; i < Math.round(seconds * 60); i++) current = advanceAnimator(current, 1 / 60)
  return current
}

describe('stepSpring', () => {
  const options = { stiffness: 260, damping: 11 }

  it('settles on the target', () => {
    let spring = { value: 1, velocity: 0 }
    for (let i = 0; i < 300; i++) spring = stepSpring(spring, 0, 1 / 60, options)
    expect(spring.value).toBeCloseTo(0, 3)
    expect(spring.velocity).toBeCloseTo(0, 2)
  })

  it('overshoots a little, like jelly', () => {
    let spring = { value: 1, velocity: 0 }
    let lowest = 1
    for (let i = 0; i < 120; i++) {
      spring = stepSpring(spring, 0, 1 / 60, options)
      lowest = Math.min(lowest, spring.value)
    }
    expect(lowest).toBeLessThan(-0.1)
    expect(lowest).toBeGreaterThan(-0.6)
  })

  it('gives the same result at 30 and 144 frames per second', () => {
    let slow = { value: 1, velocity: 0 }
    let fast = { value: 1, velocity: 0 }
    for (let i = 0; i < 15; i++) slow = stepSpring(slow, 0, 1 / 30, options)
    for (let i = 0; i < 72; i++) fast = stepSpring(fast, 0, 1 / 144, options)
    expect(slow.value).toBeCloseTo(fast.value, 2)
  })

  it('does not explode after a long pause or a bad dt', () => {
    const spring = { value: 1, velocity: 0 }
    expect(Math.abs(stepSpring(spring, 0, 30, options).value)).toBeLessThan(1.5)
    expect(stepSpring(spring, 0, -1, options)).toEqual(spring)
  })
})

describe('gazeTarget', () => {
  it('looks at a nearby pointer', () => {
    const gaze = gazeTarget('idle', 1, { x: 60, y: 0 })
    expect(gaze.x).toBeCloseTo(0.5)
    expect(gaze.y).toBe(0)
    expect(gazeTarget('walk', 1, { x: 0, y: -240 })).toEqual({ x: 0, y: -1 })
  })

  it('looks lazily at a far pointer while idle', () => {
    const gaze = gazeTarget('idle', 1, { x: -600, y: -800 })
    expect(Math.hypot(gaze.x, gaze.y)).toBeCloseTo(0.5)
    expect(gaze.x).toBeLessThan(0)
  })

  it('looks where it walks when the pointer is far', () => {
    expect(gazeTarget('walk', -1, { x: 900, y: 0 })).toEqual({ x: -0.7, y: 0.1 })
    expect(gazeTarget('walk', 1, undefined)).toEqual({ x: 0.7, y: 0.1 })
  })

  it('looks ahead when it does not know where the pointer is', () => {
    expect(gazeTarget('idle', 1, undefined)).toEqual({ x: 0, y: 0 })
  })

  it('watches the keyboard while the user types, unless the pointer is close', () => {
    expect(gazeTarget('typing', 1, { x: 900, y: -400 })).toEqual({ x: 0, y: 0.6 })
    expect(gazeTarget('typing', 1, { x: 60, y: 0 }).x).toBeCloseTo(0.5)
  })

  it('does not look around while asleep', () => {
    expect(gazeTarget('sleep', 1, { x: 30, y: 0 })).toEqual({ x: 0, y: 0 })
  })
})

describe('approach', () => {
  it('moves part of the way, more with a longer step', () => {
    const a = approach({ x: 0, y: 0 }, { x: 1, y: -1 }, 0.05, 9)
    const b = approach({ x: 0, y: 0 }, { x: 1, y: -1 }, 0.2, 9)
    expect(a.x).toBeGreaterThan(0)
    expect(a.x).toBeLessThan(b.x)
    expect(b.x).toBeLessThan(1)
    expect(a.y).toBeCloseTo(-a.x)
  })
})

describe('expressionFor', () => {
  it('follows the mode', () => {
    expect(expressionFor('idle', 5)).toBe('neutral')
    expect(expressionFor('walk', 5)).toBe('neutral')
    expect(expressionFor('sleep', 5)).toBe('sleepy')
    expect(expressionFor('fall', 0)).toBe('surprised')
  })

  it('reacts to the user', () => {
    expect(expressionFor('surprised', 0.2)).toBe('surprised')
    expect(expressionFor('petted', 0.2)).toBe('happy')
    expect(expressionFor('typing', 0.5)).toBe('happy')
    expect(expressionFor('typing', 3)).toBe('focused')
  })

  it('is surprised when picked up, then happy', () => {
    expect(expressionFor('drag', 0.1)).toBe('surprised')
    expect(expressionFor('drag', 1)).toBe('happy')
  })
})

describe('animator', () => {
  it('advances time and builds a frame', () => {
    const state = run(setPose(createAnimator(), 'walk', -1), 1)
    const frame = frameOf(state)
    expect(frame.time).toBeCloseTo(1)
    expect(frame.mode).toBe('walk')
    expect(frame.facing).toBe(-1)
    expect(frame.expression).toBe('neutral')
    expect(frame.gaze.x).toBeLessThan(-0.5)
  })

  it('squashes on landing and settles back', () => {
    const landed = setPose(setPose(createAnimator(), 'fall', 1), 'idle', 1)
    expect(landed.squash.velocity).toBeGreaterThan(0)
    const soon = run(landed, 0.08)
    expect(frameOf(soon).squash).toBeGreaterThan(0.1)
    expect(Math.abs(frameOf(run(landed, 3)).squash)).toBeLessThan(0.01)
  })

  it('stretches while falling', () => {
    const falling = run(setPose(createAnimator(), 'fall', 1), 2)
    expect(frameOf(falling).squash).toBeCloseTo(-0.12, 2)
  })

  it('keeps the squash within the documented range', () => {
    let state = createAnimator()
    state = { ...state, squash: { value: 0, velocity: 40 } }
    for (let i = 0; i < 30; i++) {
      state = advanceAnimator(state, 1 / 60)
      const { squash } = frameOf(state)
      expect(squash).toBeLessThanOrEqual(0.35)
      expect(squash).toBeGreaterThanOrEqual(-0.3)
    }
  })

  it('only kicks the spring when the mode really changes', () => {
    const idle = createAnimator()
    const turned = setPose(idle, 'idle', -1)
    expect(turned.squash).toEqual(idle.squash)
    expect(turned.facing).toBe(-1)
    expect(squashKick('idle', 'walk')).toBe(0)
    expect(squashKick('walk', 'drag')).toBeLessThan(0)
    expect(squashKick('sleep', 'idle')).toBeLessThan(0)
  })

  it('jumps when surprised and squishes when petted', () => {
    expect(squashKick('idle', 'surprised')).toBeLessThan(-3)
    expect(squashKick('walk', 'petted')).toBeGreaterThan(2)
    const jumped = run(setPose(createAnimator(), 'surprised', 1), 0.06)
    expect(frameOf(jumped).squash).toBeLessThan(-0.1)
  })

  it('bounces a little on each typing beat', () => {
    const typing = run(setPose(createAnimator(), 'typing', 1), 2)
    const bounced = run(bounce(typing), 0.06)
    expect(frameOf(bounced).squash).toBeGreaterThan(frameOf(typing).squash + 0.05)
    expect(Math.abs(frameOf(run(bounced, 2)).squash)).toBeLessThan(0.01)
  })

  it('measures its motion on screen from the window position', () => {
    let state = setScreenPosition(createAnimator(), { x: 0, y: 0 })
    state = advanceAnimator(state, 1 / 60)
    // Moving right at 300 px/s.
    for (let i = 1; i <= 60; i++) {
      state = advanceAnimator(setScreenPosition(state, { x: i * 5, y: 0 }), 1 / 60)
    }
    expect(frameOf(state).motion.x).toBeCloseTo(300, -1)
    expect(frameOf(state).motion.y).toBeCloseTo(0)
    // Then stops.
    for (let i = 0; i < 60; i++)
      state = advanceAnimator(setScreenPosition(state, { x: 300, y: 0 }), 1 / 60)
    expect(Math.abs(frameOf(state).motion.x)).toBeLessThan(5)
  })

  it('ignores jumps to another place', () => {
    let state = advanceAnimator(setScreenPosition(createAnimator(), { x: 0, y: 0 }), 1 / 60)
    state = advanceAnimator(setScreenPosition(state, { x: 1920, y: 0 }), 1 / 60)
    expect(frameOf(state).motion).toEqual({ x: 0, y: 0 })
  })

  it('has no motion when it does not know where it is', () => {
    expect(frameOf(run(createAnimator(), 1)).motion).toEqual({ x: 0, y: 0 })
  })

  it('turns its eyes toward the pointer smoothly', () => {
    const watching = setPointer(createAnimator(), { x: 0, y: -200 })
    const first = advanceAnimator(watching, 1 / 60)
    expect(first.gaze.y).toBeLessThan(0)
    expect(first.gaze.y).toBeGreaterThan(-0.5)
    expect(run(watching, 2).gaze.y).toBeCloseTo(-1, 2)
  })
})

describe('showExpression', () => {
  it('shows a plugin expression for a while, then goes back to the mode', () => {
    const shown = showExpression(createAnimator('idle'), 'happy', 2)
    expect(frameOf(shown).expression).toBe('happy')
    expect(frameOf(run(shown, 1.9)).expression).toBe('happy')
    expect(frameOf(run(shown, 2.1)).expression).toBe(expressionFor('idle', 2.1))
  })

  it('keeps the sleepy face while Kopo sleeps', () => {
    const asleep = showExpression(createAnimator('sleep'), 'surprised', 5)
    expect(frameOf(asleep).expression).toBe(expressionFor('sleep', 0))
  })

  it('replaces the previous one', () => {
    const first = showExpression(createAnimator('idle'), 'happy', 5)
    expect(frameOf(showExpression(run(first, 1), 'focused', 1)).expression).toBe('focused')
  })
})

describe('talking', () => {
  it('opens and closes the mouth while the voice is heard', () => {
    expect(frameOf(createAnimator('idle')).mouth).toBeUndefined()
    let state = setTalking(createAnimator('idle'), true)
    const seen: number[] = []
    for (let i = 0; i < 60; i++) {
      state = advanceAnimator(state, 1 / 60)
      seen.push(frameOf(state).mouth ?? -1)
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(0)
    expect(Math.min(...seen)).toBeLessThan(0.1)
    expect(Math.max(...seen)).toBeGreaterThan(0.7)
    expect(Math.max(...seen)).toBeLessThanOrEqual(1)
    expect(frameOf(setPose(state, 'sleep', 1)).mouth).toBeUndefined()
    expect(frameOf(setTalking(state, false)).mouth).toBeUndefined()
  })
})

describe('leaning in to listen', () => {
  it('leans over smoothly, and back', () => {
    const start = setLean(setActivity(createAnimator('idle'), 'listening'), -1)
    expect(frameOf(start)).toMatchObject({ lean: 0, expression: 'neutral' })
    const soon = frameOf(run(start, 0.1)).lean ?? 0
    expect(soon).toBeLessThan(-0.1)
    expect(soon).toBeGreaterThan(-0.9)
    const over = run(start, 1.5)
    expect(frameOf(over).lean).toBeCloseTo(-1, 2)
    expect(frameOf(run(setLean(over, 0), 1.5)).lean).toBeCloseTo(0, 2)
  })

  it('stands straight when it is carried or asleep', () => {
    const over = run(setLean(createAnimator('idle'), 1), 1.5)
    expect(frameOf(run(setPose(over, 'drag', 1), 1.5)).lean).toBeCloseTo(0, 2)
    expect(frameOf(run(setPose(over, 'sleep', 1), 1.5)).lean).toBeCloseTo(0, 2)
  })
})

describe('waiting activity', () => {
  const run = (state: AnimatorState, seconds: number): AnimatorState => {
    let current = state
    for (let t = 0; t < seconds; t += 1 / 60) current = advanceAnimator(current, 1 / 60)
    return current
  }

  it('looks focused while standing, and goes back after', () => {
    const waiting = setActivity(createAnimator('idle'), 'waiting')
    expect(frameOf(waiting).expression).toBe('focused')
    expect(frameOf(setPose(waiting, 'sleep', 1)).expression).toBe('sleepy')
    expect(frameOf(setActivity(waiting, null)).expression).toBe('neutral')
    expect(frameOf(setActivity(waiting, 'writing')).expression).toBe('focused')
    const asked = showExpression(waiting, 'happy', 1)
    expect(frameOf(asked).expression).toBe('happy')
  })

  it('taps its foot every few seconds while standing', () => {
    const waiting = setActivity(createAnimator('idle'), 'waiting')
    const before = run(waiting, 0.9)
    expect(before.squash.velocity).toBeCloseTo(0, 5)
    const tapped = run(waiting, 1.05)
    expect(tapped.nextTap).toBeCloseTo(1 + waitingTap.every, 1)
    const later = run(tapped, waitingTap.every)
    expect(later.nextTap).toBeGreaterThan(tapped.nextTap)
    const walking = run(setPose(setActivity(createAnimator('idle'), 'waiting'), 'walk', 1), 3)
    expect(walking.nextTap).toBe(1)
  })
})
