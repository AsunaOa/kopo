// Events shared inside the core. Plugins will see a filtered subset later.

import type { Mode } from '../shared/behaviour'
import type { EventBus } from './event-bus'

export interface CoreEvents {
  // Cursor position in screen coordinates (DIP), sent only when it changed.
  'cursor.moved': { x: number; y: number; at: number }
  // Only that a key was pressed and when. Never which key.
  'key.pressed': { at: number }
  // A mouse button went down somewhere. Never where or which one.
  'mouse.pressed': { at: number }
  'kopo.modeChanged': { mode: Mode; previous: Mode; at: number }
  // The user pressed Kopo and moved far enough to drag it, then released it.
  'kopo.dragStarted': { at: number }
  'kopo.dragEnded': { at: number }
  // A click on Kopo that was not a drag.
  'kopo.petted': { at: number }
}

export type CoreBus = EventBus<CoreEvents>
