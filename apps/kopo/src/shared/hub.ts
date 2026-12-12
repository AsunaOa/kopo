// Shared between the main process, the Hub preload and the Hub renderer.

import type { Locale } from './i18n'
import type { AppSettings, ChangeResult } from './settings'

export const hubChannels = {
  // Hub to main (invoke): the current HubState.
  getState: 'hub:get-state',
  // Hub to main (invoke): change one setting. Answers a HubChangeResult.
  change: 'hub:change',
  // Hub to main: the Hub starts (true) or stops (false) recording a shortcut.
  capture: 'hub:capture',
  // Main to Hub: the state changed.
  state: 'hub:state',
} as const

// ok: registered. off: no shortcut set. taken: another app holds it.
export type ShortcutStatus = 'ok' | 'off' | 'taken'

export interface ShortcutStatuses {
  menu: ShortcutStatus
  hub: ShortcutStatus
}

export interface HubState {
  settings: AppSettings
  // The language of Kopo's texts right now.
  locale: Locale
  shortcuts: ShortcutStatuses
  // Launch at startup only works in an installed Kopo, not in development.
  launchAtStartupAvailable: boolean
  // False when the optional keyboard and mouse hook could not load.
  activityHookAvailable: boolean
  version: string
}

// `failed`: the value was fine but the file could not be written.
export type HubChangeResult =
  { ok: true } | { ok: false; reason: Extract<ChangeResult, { ok: false }>['reason'] | 'failed' }

// What the preload exposes to the Hub renderer as `window.kopoHub`.
export interface HubBridge {
  getState(): Promise<HubState>
  change(key: string, value: unknown): Promise<HubChangeResult>
  setCapturing(capturing: boolean): void
  onState(handler: (state: HubState) => void): void
}
