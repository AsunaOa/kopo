import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vec } from '../../shared/geometry'
import { createCursorPoller } from './cursor-poller'

describe('createCursorPoller', () => {
  let point: Vec
  const read = (): Vec => ({ ...point })

  beforeEach(() => {
    vi.useFakeTimers()
    point = { x: 10, y: 20 }
  })
  afterEach(() => vi.useRealTimers())

  it('reports only positions that changed', () => {
    const onMove = vi.fn()
    createCursorPoller({ read, onMove, rate: 10, now: () => 123 })
    vi.advanceTimersByTime(500)
    expect(onMove).not.toHaveBeenCalled()
    point = { x: 11, y: 20 }
    vi.advanceTimersByTime(100)
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ x: 11, y: 20 }, 123)
    vi.advanceTimersByTime(500)
    expect(onMove).toHaveBeenCalledTimes(1)
  })

  it('polls at the given rate', () => {
    const readSpy = vi.fn(read)
    createCursorPoller({ read: readSpy, onMove: () => {}, rate: 30 })
    readSpy.mockClear()
    vi.advanceTimersByTime(1000)
    expect(readSpy.mock.calls.length).toBeGreaterThanOrEqual(29)
    expect(readSpy.mock.calls.length).toBeLessThanOrEqual(30)
  })

  it('changes rate, for example when Kopo falls asleep', () => {
    const readSpy = vi.fn(read)
    const poller = createCursorPoller({ read: readSpy, onMove: () => {}, rate: 30 })
    poller.setRate(5)
    readSpy.mockClear()
    vi.advanceTimersByTime(1000)
    expect(readSpy).toHaveBeenCalledTimes(5)
  })

  it('keeps the last position read', () => {
    const poller = createCursorPoller({ read, onMove: () => {}, rate: 10 })
    expect(poller.current()).toEqual({ x: 10, y: 20 })
    point = { x: 50, y: 60 }
    vi.advanceTimersByTime(100)
    expect(poller.current()).toEqual({ x: 50, y: 60 })
  })

  it('stops polling', () => {
    const readSpy = vi.fn(read)
    const poller = createCursorPoller({ read: readSpy, onMove: () => {}, rate: 10 })
    poller.stop()
    poller.setRate(30)
    readSpy.mockClear()
    vi.advanceTimersByTime(1000)
    expect(readSpy).not.toHaveBeenCalled()
  })
})
