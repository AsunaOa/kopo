// Shared between the main process, the companion preload and the companion renderer.

import type { Mode } from './behaviour'

export const companionSize = { width: 360, height: 300 } as const

// Placeholder body: a circle anchored at the bottom centre of the window.
export const kopoBody = { radius: 36, bottomMargin: 8 } as const

// Kopo's box for the behaviour engine. Its feet are the bottom centre of the
// window, so the margin under the body is part of it.
export const kopoSize = {
  width: kopoBody.radius * 2,
  height: kopoBody.radius * 2 + kopoBody.bottomMargin,
} as const

export const companionChannels = {
  setInteractive: 'companion:set-interactive',
  showContextMenu: 'companion:show-context-menu',
  dragStart: 'companion:drag-start',
  dragEnd: 'companion:drag-end',
  modeChanged: 'companion:mode-changed',
  pointerMoved: 'companion:pointer-moved',
} as const

// What the preload exposes to the companion renderer as `window.kopoCompanion`.
export interface CompanionBridge {
  // True while the pointer is over a visible shape, so the window should take clicks.
  setInteractive(interactive: boolean): void
  showContextMenu(): void
  // The pointer was pressed on Kopo and moved far enough to count as a drag.
  dragStart(): void
  dragEnd(): void
  onModeChanged(handler: (mode: Mode) => void): void
  // Pointer position in window coordinates, sent when the window moved under it
  // (the renderer gets no mouse event in that case).
  onPointerMoved(handler: (x: number, y: number) => void): void
}
