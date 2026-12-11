// Shared between the main process, the companion preload and the companion renderer.

import type { Facing, Mode } from './behaviour'
import type { Rect, Size } from './geometry'

export const companionSize = { width: 360, height: 300 } as const

// Kopo's box until the renderer reports the size of the skin it draws (this
// is the default skin's size). Kopo's feet are the bottom centre of the window.
export const kopoSize = { width: 84, height: 96 } as const

// Accepted range for a skin size reported by the renderer.
export const skinSizeLimits = { min: 16, max: 240 } as const

export interface CompanionPose {
  mode: Mode
  facing: Facing
  // Goes up by one for each small bounce while the user types.
  bounces: number
}

export const companionChannels = {
  setInteractive: 'companion:set-interactive',
  showContextMenu: 'companion:show-context-menu',
  dragStart: 'companion:drag-start',
  dragEnd: 'companion:drag-end',
  pet: 'companion:pet',
  setSkinSize: 'companion:set-skin-size',
  poseChanged: 'companion:pose-changed',
  pointerMoved: 'companion:pointer-moved',
  setMenuOpen: 'companion:set-menu-open',
  wake: 'companion:wake',
  closeMenu: 'companion:close-menu',
  menuArea: 'companion:menu-area',
} as const

// Why the main process asks the renderer to close the arc menu.
export type MenuCloseCommand = 'escape' | 'outside'

// What the preload exposes to the companion renderer as `window.kopoCompanion`.
export interface CompanionBridge {
  // True while the pointer is over a visible shape, so the window should take clicks.
  setInteractive(interactive: boolean): void
  showContextMenu(): void
  // The pointer was pressed on Kopo and moved far enough to count as a drag.
  dragStart(): void
  dragEnd(): void
  // A click on Kopo that did not turn into a drag.
  pet(): void
  // Size of the skin being drawn, so walking and collisions match what is on screen.
  setSkinSize(size: Size): void
  onPoseChanged(handler: (pose: CompanionPose) => void): void
  // Pointer position in window coordinates, sent when the cursor or the window
  // moves. Used for the gaze, and for hit testing when the window moved under
  // a still pointer (the renderer gets no mouse event in that case).
  onPointerMoved(handler: (x: number, y: number) => void): void
  // The arc menu left `closed` (true) or got back to it (false).
  setMenuOpen(open: boolean): void
  // The pointer rested on a sleeping Kopo: wake it up.
  wake(): void
  onCloseMenu(handler: (reason: MenuCloseCommand) => void): void
  // Where the arc menu may draw icons, in window coordinates: the work area
  // clipped to the window. Sent when it changes.
  onMenuArea(handler: (area: Rect) => void): void
}
