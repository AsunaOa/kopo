// Turns cursor movement, keyboard activity and mouse presses into events on the core bus.

import { screen } from 'electron'
import type { Vec } from '../../shared/geometry'
import type { CoreBus } from '../core-events'
import { createCursorPoller } from './cursor-poller'
import { startActivityHook } from './activity-hook'

export interface InputService {
  setCursorRate(rate: number): void
  cursor(): Vec
  stop(): void
}

export function createInputService(bus: CoreBus, cursorRate: number): InputService {
  const poller = createCursorPoller({
    read: () => screen.getCursorScreenPoint(),
    onMove: (point, at) => bus.emit('cursor.moved', { x: point.x, y: point.y, at }),
    rate: cursorRate,
  })

  let stopped = false
  let stopHook: (() => void) | undefined
  void startActivityHook({
    onKey: (at) => bus.emit('key.pressed', { at }),
    onMousePress: (at) => bus.emit('mouse.pressed', { at }),
  }).then((stop) => {
    if (stopped) stop?.()
    else stopHook = stop
    if (!stop) console.info('Keyboard and mouse activity is off (uiohook-napi not available).')
  })

  return {
    setCursorRate: (rate) => poller.setRate(rate),
    cursor: () => poller.current(),
    stop() {
      stopped = true
      poller.stop()
      stopHook?.()
      stopHook = undefined
    },
  }
}
