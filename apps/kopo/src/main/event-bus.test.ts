import { describe, expect, it, vi } from 'vitest'
import { createEventBus } from './event-bus'

interface TestEvents {
  ping: { n: number }
  pong: { text: string }
}

describe('createEventBus', () => {
  it('sends a payload to every handler of that event only', () => {
    const bus = createEventBus<TestEvents>()
    const a = vi.fn()
    const b = vi.fn()
    const other = vi.fn()
    bus.on('ping', a)
    bus.on('ping', b)
    bus.on('pong', other)
    bus.emit('ping', { n: 1 })
    expect(a).toHaveBeenCalledWith({ n: 1 })
    expect(b).toHaveBeenCalledWith({ n: 1 })
    expect(other).not.toHaveBeenCalled()
  })

  it('does nothing when an event has no handlers', () => {
    const bus = createEventBus<TestEvents>()
    expect(() => bus.emit('pong', { text: 'hi' })).not.toThrow()
  })

  it('stops calling a handler after unsubscribe', () => {
    const bus = createEventBus<TestEvents>()
    const handler = vi.fn()
    const off = bus.on('ping', handler)
    bus.emit('ping', { n: 1 })
    off()
    bus.emit('ping', { n: 2 })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('lets a handler unsubscribe while the event is being sent', () => {
    const bus = createEventBus<TestEvents>()
    const second = vi.fn()
    const off = bus.on('ping', () => off())
    bus.on('ping', second)
    bus.emit('ping', { n: 1 })
    bus.emit('ping', { n: 2 })
    expect(second).toHaveBeenCalledTimes(2)
  })

  it('keeps going when a handler throws, and reports the error', () => {
    const onError = vi.fn()
    const bus = createEventBus<TestEvents>(onError)
    const after = vi.fn()
    bus.on('ping', () => {
      throw new Error('boom')
    })
    bus.on('ping', after)
    bus.emit('ping', { n: 1 })
    expect(after).toHaveBeenCalled()
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'ping')
  })
})
