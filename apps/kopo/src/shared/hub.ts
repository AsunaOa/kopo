// Shared between the main process, the Hub preload and the Hub renderer.

import type { AssistantCommand, AssistantCommandResult, HubAssistant } from './assistant/chat'
import type { Locale } from './i18n'
import type { SettingContribution } from '@kopo/plugin-api/manifest'
import type { PluginProblem } from './plugin-problem'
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
  // Hub to main (invoke): the HubPlugins.
  getPlugins: 'hub:get-plugins',
  // Hub to main (invoke): run a PluginCommand. Answers a PluginCommandResult.
  pluginCommand: 'hub:plugin-command',
  // Main to Hub: plugins changed; ask for them again.
  pluginsChanged: 'hub:plugins-changed',
  // Hub to main (invoke): the HubAssistant (the AI page).
  getAssistant: 'hub:get-assistant',
  // Hub to main (invoke): run an AssistantCommand.
  assistantCommand: 'hub:assistant-command',
  // Main to Hub: the assistant changed; ask for it again.
  assistantChanged: 'hub:assistant-changed',
  // Main to Hub: show this page.
  showPage: 'hub:show-page',
}

// The pages the main process can ask the Hub to show.
export type HubPage = 'general' | 'appearance' | 'plugins' | 'ai'

// ok: registered. off: no shortcut set. taken: another app holds it.
export type ShortcutStatus = 'ok' | 'off' | 'taken'

export interface ShortcutStatuses {
  menu: ShortcutStatus
  hub: ShortcutStatus
  chat: ShortcutStatus
  listen: ShortcutStatus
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
  getPlugins(): Promise<HubPlugins>
  runPluginCommand(command: PluginCommand): Promise<PluginCommandResult>
  onPluginsChanged(handler: () => void): void
  getAssistant(): Promise<HubAssistant>
  runAssistantCommand(command: AssistantCommand): Promise<AssistantCommandResult>
  onAssistantChanged(handler: () => void): void
  onShowPage(handler: (page: HubPage) => void): void
}

// The Plugins page.

export interface HubPluginAction {
  // "<plugin id>/<action id>", as in the arc menu.
  key: string
  title: string
  // A data: URL.
  icon: string
}

export type HubSettingValue = boolean | number | string

// One setting from the manifest, with what the Hub needs to show it. A
// secret's value never leaves the core: only whether one is saved.
export type HubPluginSetting =
  | {
      definition: Exclude<SettingContribution, { type: 'secret' }>
      value: HubSettingValue
      defaultValue: HubSettingValue
    }
  | { definition: Extract<SettingContribution, { type: 'secret' }>; saved: boolean }

export interface HubPlugin {
  id: string
  name: string
  version: string
  author?: string
  description?: string
  builtIn: boolean
  enabled: boolean
  // Each permission the manifest declares, and whether the user granted it.
  permissions: { name: string; granted: boolean }[]
  actions: HubPluginAction[]
  settings: HubPluginSetting[]
}

export interface HubPluginProblem {
  // The folder's name inside its plugins folder.
  folder: string
  builtIn: boolean
  problem: PluginProblem
}

export interface HubPlugins {
  plugins: HubPlugin[]
  problems: HubPluginProblem[]
  // Arc menu entries shown first, in order.
  pinned: string[]
}

export type PluginCommand =
  // Enables a plugin with the permissions the user accepted.
  | { type: 'enable'; id: string; granted: string[] }
  | { type: 'disable'; id: string }
  | { type: 'grant'; id: string; permission: string; granted: boolean }
  // Asks for a folder, then installs it (disabled).
  | { type: 'install' }
  // Removes an installed plugin, with its data.
  | { type: 'remove'; id: string }
  // Deletes an installed folder that could not be loaded.
  | { type: 'removeFolder'; folder: string }
  | { type: 'pin'; keys: string[] }
  // Sets a setting declared in the manifest (not a secret).
  | { type: 'setting'; id: string; key: string; value: HubSettingValue }
  // Saves a secret setting, or forgets it when `value` is null.
  | { type: 'secret'; id: string; key: string; value: string | null }

export type PluginCommandResult =
  | { ok: true; installed?: string }
  | {
      ok: false
      reason:
        | 'invalid'
        | 'cancelled'
        | 'failed'
        | 'exists'
        | 'tooBig'
        | 'alreadyHere'
        | 'problem'
        // Secure storage is not available, so a secret cannot be saved.
        | 'noSecureStorage'
      problem?: PluginProblem
      id?: string
    }
