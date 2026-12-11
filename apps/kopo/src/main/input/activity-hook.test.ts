import { describe, expect, it, vi } from 'vitest'
import { startActivityHook, type ActivityHook, type HookEvent } from './activity-hook'

// Stands in for uiohook-napi: calls listeners with fake native events that
// carry a key code or a button and position, to check they never reach our
// callbacks.
function fakeHook(options: { failStart?: boolean } = {}) {
  const listeners = {
    keydown: new Set<(event?: unknown) => void>(),
    mousedown: new Set<(event?: unknown) => void>(),
  }
  const hook = {
    on: vi.fn((event: HookEvent, listener: () => void) => listeners[event].add(listener)),
    removeListener: vi.fn((event: HookEvent, listener: () => void) =>
      listeners[event].delete(listener),
    ),
    start: vi.fn(() => {
      if (options.failStart) throw new Error('no hook')
    }),
    stop: vi.fn(),
  } satisfies ActivityHook
  const press = () => {
    for (const listener of listeners.keydown) listener({ keycode: 30, type: 4 })
  }
  const click = () => {
    for (const listener of listeners.mousedown) listener({ button: 1, x: 10, y: 20, type: 7 })
  }
  const count = () => listeners.keydown.size + listeners.mousedown.size
  return { hook, press, click, count }
}

describe('startActivityHook', () => {
  it('reports only the time of each key press', async () => {
    const { hook, press } = fakeHook()
    const onKey = vi.fn()
    const stop = await startActivityHook(
      { onKey, onMousePress: () => {} },
      async () => hook,
      () => 42,
    )
    expect(stop).toBeTypeOf('function')
    press()
    press()
    expect(onKey.mock.calls).toEqual([[42], [42]])
  })

  it('reports only the time of each mouse press', async () => {
    const { hook, click } = fakeHook()
    const onMousePress = vi.fn()
    await startActivityHook(
      { onKey: () => {}, onMousePress },
      async () => hook,
      () => 7,
    )
    click()
    expect(onMousePress.mock.calls).toEqual([[7]])
  })

  it('stops the hook and removes the listeners', async () => {
    const { hook, press, click, count } = fakeHook()
    const onKey = vi.fn()
    const onMousePress = vi.fn()
    const stop = await startActivityHook({ onKey, onMousePress }, async () => hook)
    stop?.()
    press()
    click()
    expect(onKey).not.toHaveBeenCalled()
    expect(onMousePress).not.toHaveBeenCalled()
    expect(hook.stop).toHaveBeenCalled()
    expect(count()).toBe(0)
  })

  it('is off when the module is missing', async () => {
    const load = async (): Promise<ActivityHook> => {
      throw new Error("Cannot find module 'uiohook-napi'")
    }
    await expect(
      startActivityHook({ onKey: () => {}, onMousePress: () => {} }, load),
    ).resolves.toBeUndefined()
  })

  it('is off when the hook fails to start', async () => {
    const { hook, count } = fakeHook({ failStart: true })
    await expect(
      startActivityHook({ onKey: () => {}, onMousePress: () => {} }, async () => hook),
    ).resolves.toBeUndefined()
    expect(count()).toBe(0)
  })
})
