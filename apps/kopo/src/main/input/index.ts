// Turns cursor movement, keyboard activity and mouse presses into events on the core bus.

import { screen } from 'electron'
import type { Vec } from '../../shared/geometry'
import type { CoreBus } from '../core-events'
import { createCursorPoller } from './cursor-poller'
import { startActivityHook } from './activity-hook'

export interface InputService {
  setCursorRate(rate: number): void
  cursor(): Vec
  // Starts or stops the keyboard and mouse hook (the "keyboard activity" setting).
  setActivityHook(enabled: boolean): void
  // False once the hook failed to load.
  activityHookAvailable(): boolean
  stop(): void
}

export function createInputService(
  bus: CoreBus,
  cursorRate: number,
  activityHook = true,
): InputService {
  const poller = createCursorPoller({
    read: () => screen.getCursorScreenPoint(),
    onMove: (point, at) => bus.emit('cursor.moved', { x: point.x, y: point.y, at }),
    rate: cursorRate,
  })

  let stopped = false
  let wanted = activityHook
  let available = true
  // Set while the hook runs, or is starting.
  let hook: Promise<(() => void) | undefined> | undefined

  function sync(): void {
    const want = wanted && available && !stopped
    if (want && !hook) {
      const starting = startActivityHook({
        onKey: (at) => bus.emit('key.pressed', { at }),
        onMousePress: (at) => bus.emit('mouse.pressed', { at }),
      }).then((stop) => {
        if (!stop) {
          available = false
          hook = undefined
          console.info('Keyboard and mouse activity is off (uiohook-napi not available).')
        }
        return stop
      })
      hook = starting
    } else if (!want && hook) {
      halt()
      console.info('Keyboard and mouse activity is off (setting).')
    }
  }

  function halt(): void {
    const running = hook
    hook = undefined
    void running?.then((stop) => stop?.())
  }

  sync()

  return {
    setCursorRate: (rate) => poller.setRate(rate),
    cursor: () => poller.current(),
    setActivityHook(enabled) {
      wanted = enabled
      sync()
    },
    activityHookAvailable: () => available,
    stop() {
      stopped = true
      poller.stop()
      sync()
    },
  }
}
