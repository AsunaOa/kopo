import { describe, expect, it, vi } from 'vitest'
import { startKeyboardActivity, type KeyHook } from './keyboard-activity'

// Stands in for uiohook-napi: calls listeners with a fake native event that
// carries a key code, to check it never reaches our callback.
function fakeHook(options: { failStart?: boolean } = {}) {
  const listeners = new Set<(event?: unknown) => void>()
  const hook = {
    on: vi.fn((_event: 'keydown', listener: () => void) => listeners.add(listener)),
    removeListener: vi.fn((_event: 'keydown', listener: () => void) => listeners.delete(listener)),
    start: vi.fn(() => {
      if (options.failStart) throw new Error('no hook')
    }),
    stop: vi.fn(),
  } satisfies KeyHook
  const press = () => {
    for (const listener of listeners) listener({ keycode: 30, type: 4 })
  }
  return { hook, press, listeners }
}

describe('startKeyboardActivity', () => {
  it('reports only the time of each key press', async () => {
    const { hook, press } = fakeHook()
    const onKey = vi.fn()
    const stop = await startKeyboardActivity(
      onKey,
      async () => hook,
      () => 42,
    )
    expect(stop).toBeTypeOf('function')
    press()
    press()
    expect(onKey).toHaveBeenCalledTimes(2)
    expect(onKey.mock.calls).toEqual([[42], [42]])
  })

  it('stops the hook and removes the listener', async () => {
    const { hook, press, listeners } = fakeHook()
    const onKey = vi.fn()
    const stop = await startKeyboardActivity(onKey, async () => hook)
    stop?.()
    press()
    expect(onKey).not.toHaveBeenCalled()
    expect(hook.stop).toHaveBeenCalled()
    expect(listeners.size).toBe(0)
  })

  it('is off when the module is missing', async () => {
    const load = async (): Promise<KeyHook> => {
      throw new Error("Cannot find module 'uiohook-napi'")
    }
    await expect(startKeyboardActivity(() => {}, load)).resolves.toBeUndefined()
  })

  it('is off when the hook fails to start', async () => {
    const { hook, listeners } = fakeHook({ failStart: true })
    await expect(
      startKeyboardActivity(
        () => {},
        async () => hook,
      ),
    ).resolves.toBeUndefined()
    expect(listeners.size).toBe(0)
  })
})
