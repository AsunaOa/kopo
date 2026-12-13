import { describe, expect, it } from 'vitest'
import {
  clock,
  describeState,
  digitsOf,
  isDone,
  parseState,
  pause,
  remaining,
  resume,
  sameState,
  spoken,
  start,
  stepDigit,
  toolDuration,
} from './timer.js'

const minute = 60_000

describe('timer state', () => {
  it('runs, pauses and resumes', () => {
    const running = start(25 * minute, 1000)
    expect(running).toEqual({
      status: 'running',
      endsAt: 1000 + 25 * minute,
      durationMs: 25 * minute,
    })
    expect(remaining(running, 1000 + minute)).toBe(24 * minute)
    const paused = pause(running, 1000 + 5 * minute)
    expect(paused).toEqual({ status: 'paused', remainingMs: 20 * minute, durationMs: 25 * minute })
    expect(remaining(paused, 1000 + 60 * minute)).toBe(20 * minute)
    const again = resume(paused, 100 * minute)
    expect(again).toEqual({ status: 'running', endsAt: 120 * minute, durationMs: 25 * minute })
  })

  it('is done at its end, never before', () => {
    const running = start(minute, 0)
    expect(isDone(running, minute - 1)).toBe(false)
    expect(isDone(running, minute)).toBe(true)
    expect(remaining(running, 2 * minute)).toBe(0)
    expect(isDone(pause(running, 10), 10 * minute)).toBe(false)
    expect(isDone(null, 0)).toBe(false)
  })

  it('leaves other states alone on pause and resume', () => {
    expect(pause(null, 0)).toBeNull()
    expect(resume(null, 0)).toBeNull()
    const running = start(minute, 0)
    expect(resume(running, 5)).toBe(running)
  })

  it('tells the same timer from another one', () => {
    expect(sameState(start(minute, 0), start(minute, 0))).toBe(true)
    expect(sameState(start(minute, 0), start(minute, 1))).toBe(false)
    expect(sameState(null, null)).toBe(true)
  })
})

describe('parseState', () => {
  it('keeps valid states', () => {
    const running = start(minute, 5)
    expect(parseState(JSON.parse(JSON.stringify(running)))).toEqual(running)
    const paused = { status: 'paused', remainingMs: 10, durationMs: minute }
    expect(parseState(paused)).toEqual(paused)
  })

  it('turns anything broken into no timer', () => {
    for (const raw of [
      undefined,
      null,
      'running',
      [],
      { status: 'running', durationMs: minute },
      { status: 'running', endsAt: 'soon', durationMs: minute },
      { status: 'running', endsAt: 5, durationMs: 0 },
      { status: 'running', endsAt: 5, durationMs: 601 * minute },
      { status: 'paused', remainingMs: 2 * minute, durationMs: minute },
      { status: 'paused', remainingMs: -1, durationMs: minute },
      { status: 'stopped', endsAt: 5, durationMs: minute },
    ]) {
      expect(parseState(raw), JSON.stringify(raw)).toBeNull()
    }
  })
})

describe('clock', () => {
  it('shows minutes and seconds, and hours when needed', () => {
    expect(clock(25 * minute)).toBe('25:00')
    expect(clock(245_000)).toBe('4:05')
    expect(clock(3_723_000)).toBe('1:02:03')
    expect(clock(0)).toBe('0:00')
    expect(clock(-5)).toBe('0:00')
  })

  it('rounds seconds up', () => {
    expect(clock(1)).toBe('0:01')
    expect(clock(59_001)).toBe('1:00')
  })
})

describe('spoken', () => {
  it('says seconds, minutes and hours', () => {
    expect(spoken(45_000)).toBe('45 s')
    expect(spoken(25 * minute)).toBe('25 min')
    expect(spoken(24 * minute + 1)).toBe('25 min')
    expect(spoken(60 * minute)).toBe('1 h')
    expect(spoken(90 * minute)).toBe('1 h 30 min')
  })
})

describe('panel digits', () => {
  it('splits mm:ss into four digits, capped at 99:59', () => {
    expect(digitsOf(25 * minute)).toEqual([2, 5, 0, 0])
    expect(digitsOf(65_500)).toEqual([0, 1, 0, 6])
    expect(digitsOf(200 * minute)).toEqual([9, 9, 5, 9])
    expect(digitsOf(0)).toEqual([0, 0, 0, 0])
  })

  it('turns one digit round without touching the others', () => {
    expect(stepDigit(10 * minute, 0, 1)).toBe(20 * minute)
    expect(stepDigit(10 * minute, 1, -1)).toBe(19 * minute)
    expect(stepDigit(90 * minute, 0, 1)).toBe(0)
    expect(stepDigit(50_000, 2, 1)).toBe(0)
    expect(stepDigit(0, 3, -1)).toBe(9000)
    expect(stepDigit(minute, 7, 1)).toBe(minute)
  })
})

describe('describeState', () => {
  it('tells the assistant what the timer is doing', () => {
    expect(describeState(null, 0)).toEqual({ timer: 'none' })
    expect(describeState(start(25 * minute, 0), 60_500)).toEqual({
      timer: 'running',
      secondsLeft: 1440,
      lengthMinutes: 25,
    })
    expect(describeState(pause(start(90_000, 0), 30_000), 99_999)).toEqual({
      timer: 'paused',
      secondsLeft: 60,
      lengthMinutes: 1.5,
    })
  })
})

describe('toolDuration', () => {
  it('takes minutes, seconds or both, up to 99:59', () => {
    expect(toolDuration(5, undefined)).toBe(5 * minute)
    expect(toolDuration(undefined, 30)).toBe(30_000)
    expect(toolDuration(1, 30)).toBe(90_000)
    expect(toolDuration(99, 59)).toBe((99 * 60 + 59) * 1000)
    expect(toolDuration(undefined, undefined)).toBeUndefined()
    expect(toolDuration(0, 0)).toBeUndefined()
    expect(toolDuration(100, 0)).toBeUndefined()
    expect(toolDuration(1.5, 0)).toBeUndefined()
  })
})
