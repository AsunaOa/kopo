// Turns cursor movement and keyboard activity into events on the core bus.

import { screen } from 'electron'
import type { Vec } from '../../shared/geometry'
import type { CoreBus } from '../core-events'
import { createCursorPoller } from './cursor-poller'
import { startKeyboardActivity } from './keyboard-activity'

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
  let stopKeyboard: (() => void) | undefined
  void startKeyboardActivity((at) => bus.emit('key.pressed', { at })).then((stop) => {
    if (stopped) stop?.()
    else stopKeyboard = stop
    if (!stop) console.info('Keyboard activity is off (uiohook-napi not available).')
  })

  return {
    setCursorRate: (rate) => poller.setRate(rate),
    cursor: () => poller.current(),
    stop() {
      stopped = true
      poller.stop()
      stopKeyboard?.()
      stopKeyboard = undefined
    },
  }
}
