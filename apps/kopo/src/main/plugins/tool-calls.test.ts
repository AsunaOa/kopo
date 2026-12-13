import { afterEach, describe, expect, it, vi } from 'vitest'
import { createToolCalls } from './tool-calls'

afterEach(() => {
  vi.useRealTimers()
})

describe('tool calls', () => {
  it('passes the answer of the plugin the call went to', async () => {
    const calls = createToolCalls(() => 'c1')
    const { callId, result } = calls.start('kopo.timer')
    // Another plugin cannot answer it.
    expect(calls.answer('dev.other', callId, true, { evil: 1 })).toBe(false)
    expect(calls.answer('kopo.timer', callId, true, { started: true })).toBe(true)
    expect(await result).toEqual({ ok: true, value: { started: true } })
    // Answered once only.
    expect(calls.answer('kopo.timer', callId, true, {})).toBe(false)
  })

  it('reports a failure with its message', async () => {
    const calls = createToolCalls(() => 'c1')
    const { result } = calls.start('p.q')
    calls.answer('p.q', 'c1', false, 'No such note.')
    expect(await result).toEqual({ ok: false, error: 'No such note.' })
  })

  it('refuses answers that are not JSON or too long', async () => {
    let n = 0
    const calls = createToolCalls(() => `c${++n}`)
    const first = calls.start('p.q')
    calls.answer('p.q', first.callId, true, { when: new Date() })
    expect(await first.result).toMatchObject({ ok: false })
    const second = calls.start('p.q')
    calls.answer('p.q', second.callId, true, 'x'.repeat(30_000))
    expect(await second.result).toEqual({
      ok: false,
      error: 'The tool answered with too much data.',
    })
    const third = calls.start('p.q')
    calls.answer('p.q', third.callId, true, undefined)
    expect(await third.result).toEqual({ ok: true, value: null })
  })

  it('fails after a while, or when the plugin stops', async () => {
    vi.useFakeTimers()
    let n = 0
    const calls = createToolCalls(() => `c${++n}`)
    const slow = calls.start('p.q', 1000)
    vi.advanceTimersByTime(1000)
    expect(await slow.result).toEqual({ ok: false, error: 'The plugin did not answer in time.' })
    const stopped = calls.start('p.q')
    calls.failAll('p.q', 'The plugin stopped.')
    expect(await stopped.result).toEqual({ ok: false, error: 'The plugin stopped.' })
  })
})
