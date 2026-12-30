// Shared between the main process, the companion preload and the companion renderer.

import type { KopoActivity, KopoExpression } from '@kopo/plugin-api/api'
import type { Facing, Mode } from './behaviour'
import type { Rect, Size } from './geometry'
import type { Locale } from './i18n'
import type { CloseModeSetting, SkinSetting } from './settings'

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
  hold: 'companion:hold',
  setSkinSize: 'companion:set-skin-size',
  poseChanged: 'companion:pose-changed',
  pointerMoved: 'companion:pointer-moved',
  setMenuOpen: 'companion:set-menu-open',
  wake: 'companion:wake',
  closeMenu: 'companion:close-menu',
  menuArea: 'companion:menu-area',
  menuKey: 'companion:menu-key',
  menuEntries: 'companion:menu-entries',
  runAction: 'companion:run-action',
  say: 'companion:say',
  expression: 'companion:expression',
  presence: 'companion:presence',
  settings: 'companion:settings',
} as const

// Why the main process asks the renderer to close the arc menu.
export type MenuCloseCommand = 'escape' | 'outside'

// Keys the main process passes on to the arc menu. `toggle` is the global
// shortcut; the others only while a menu opened from the keyboard is shown.
export const menuKeys = ['toggle', 'left', 'right', 'up', 'down', 'enter'] as const
export type MenuKey = (typeof menuKeys)[number]

// The arc menu entry of the chat with Kopo (a core entry, not a plugin's).
export const assistantMenuKey = 'core:assistant/chat'

// A plugin action in the arc menu. `key` is "<plugin id>/<action id>", or
// `assistantMenuKey`.
export interface MenuEntry {
  key: string
  title: string
  // A data: URL of the icon, so the companion never loads plugin files.
  icon: string
  // A group (API 1.3): its actions, shown above it when it is highlighted.
  // Picking the group itself runs nothing.
  children?: MenuEntry[]
}

export interface SpeechBubble {
  text: string
  durationMs: number
}

// What Kopo is doing: a plugin's activity (kopo.ui.setActivity), "thinking"
// while the assistant prepares a reply, or "listening" while the microphone
// is open (both core only, not in the plugin API).
export type CompanionActivity = KopoActivity | 'thinking' | 'listening'

// The user holds Kopo to talk to it: it started, they let go, or they carry
// Kopo away instead.
export const holdSteps = ['start', 'end', 'cancel'] as const
export type HoldStep = (typeof holdSteps)[number]

// What plugins keep showing on Kopo (kopo.ui.setStatus, setActivity), and
// the assistant listening or thinking, which come first.
export interface CompanionPresence {
  status: string | null
  activity: CompanionActivity | null
  // Kopo's voice is heard: its mouth moves.
  talking: boolean
}

export interface ExpressionRequest {
  expression: KopoExpression
  durationMs: number
}

// The settings the companion renderer needs. Sent at load and on change.
export interface CompanionSettings {
  locale: Locale
  skin: SkinSetting
  // Multiplies the skin's size.
  scale: number
  closeMode: CloseModeSetting
  // Holding Kopo talks to it.
  listens: boolean
}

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
  // Kopo is held without moving, to talk to it.
  hold(step: HoldStep): void
  // Size of the skin being drawn, so walking and collisions match what is on screen.
  setSkinSize(size: Size): void
  onPoseChanged(handler: (pose: CompanionPose) => void): void
  // Pointer position in window coordinates, sent when the cursor or the window
  // moves. Used for the gaze, and for hit testing when the window moved under
  // a still pointer (the renderer gets no mouse event in that case).
  onPointerMoved(handler: (x: number, y: number) => void): void
  // The arc menu left `closed` (true) or got back to it (false). `keys` is
  // true while it wants the arrow keys and Enter.
  setMenuOpen(open: boolean, keys: boolean): void
  // The pointer rested on a sleeping Kopo: wake it up.
  wake(): void
  onCloseMenu(handler: (reason: MenuCloseCommand) => void): void
  onMenuKey(handler: (key: MenuKey) => void): void
  // Where the arc menu may draw icons, in window coordinates: the work area
  // clipped to the window. Sent when it changes.
  onMenuArea(handler: (area: Rect) => void): void
  // The plugin actions the arc menu shows, in order.
  onMenuEntries(handler: (entries: MenuEntry[]) => void): void
  // The user picked a plugin action in the arc menu.
  runAction(key: string): void
  onSay(handler: (bubble: SpeechBubble) => void): void
  onExpression(handler: (request: ExpressionRequest) => void): void
  onPresence(handler: (presence: CompanionPresence) => void): void
  onSettings(handler: (settings: CompanionSettings) => void): void
}
