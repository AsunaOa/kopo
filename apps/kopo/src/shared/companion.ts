// Shared between the main process, the companion preload and the companion renderer.

export const companionSize = { width: 360, height: 300 } as const

// Placeholder body: a circle anchored at the bottom centre of the window.
export const kopoBody = { radius: 36, bottomMargin: 8 } as const

export const companionChannels = {
  setInteractive: 'companion:set-interactive',
  showContextMenu: 'companion:show-context-menu',
  sleepChanged: 'companion:sleep-changed',
} as const

// What the preload exposes to the companion renderer as `window.kopoCompanion`.
export interface CompanionBridge {
  // True while the pointer is over a visible shape, so the window should take clicks.
  setInteractive(interactive: boolean): void
  showContextMenu(): void
  onSleepChanged(handler: (sleeping: boolean) => void): void
}
