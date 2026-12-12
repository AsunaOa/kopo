import { describe, expect, it } from 'vitest'
import { msToNextMinute, stepIdle } from './plugin-events'

describe('stepIdle', () => {
  it('tells when the user goes away and comes back, once each', () => {
    let state = { idle: false }
    const events: Array<string | undefined> = []
    for (const seconds of [0, 60, 119, 120, 200, 3, 1]) {
      const result = stepIdle(state, seconds)
      state = result.state
      events.push(result.event)
    }
    expect(events).toEqual([
      undefined,
      undefined,
      undefined,
      'idle.started',
      undefined,
      'idle.ended',
      undefined,
    ])
  })
})

describe('msToNextMinute', () => {
  it('waits until the next whole minute', () => {
    expect(msToNextMinute(Date.UTC(2026, 0, 1, 10, 0, 30))).toBe(30000)
    expect(msToNextMinute(Date.UTC(2026, 0, 1, 10, 0, 59, 999))).toBe(1)
    expect(msToNextMinute(Date.UTC(2026, 0, 1, 10, 1, 0))).toBe(60000)
  })
})
