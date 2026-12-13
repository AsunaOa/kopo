// The `window.kopo` object a plugin gets in its sandboxed runtime and panels
// (API v1, up to 1.4). Every call goes through the core, which checks the plugin's
// permissions first. A call that needs a permission the plugin does not hold,
// or that the user revoked, rejects with an error that says so.

import type { KopoExpression } from './kopo'

export type { KopoExpression }

// Why a call failed. The rejected error's message starts with the code in
// brackets, such as "[permission] ...", because only the message survives the
// trip from the core into the plugin's page.
//   permission   the plugin does not hold the permission the call needs
//   invalid      an argument is wrong
//   unknown      no such function
//   unavailable  the function is not available in this version of Kopo
//   failed       the core tried and something went wrong
export type KopoErrorCode = 'permission' | 'invalid' | 'unknown' | 'unavailable' | 'failed'

// Any value that survives JSON.stringify and JSON.parse unchanged.
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

// Returned by every `on...` function. Call it to stop listening.
export type Unsubscribe = () => void

export interface SayOptions {
  // How long the speech bubble stays, in milliseconds. The core picks a
  // duration from the text length when it is left out.
  durationMs?: number
}

export interface OpenPanelOptions {
  // Size of the panel in CSS pixels. The core keeps it on screen and may
  // shrink it.
  width?: number
  height?: number
}

// What Kopo is doing for a plugin (kopo.ui.setActivity, API 1.2).
// `waiting`: Kopo stays where it is, looks focused, glances at its status
// bubble and taps its foot now and then, as while a timer runs.
// `writing` (API 1.3): Kopo stays where it is and scribbles on a small
// notepad, as while the user writes a note.
export type KopoActivity = 'waiting' | 'writing'

export interface KopoUi {
  // Shows a speech bubble next to Kopo.
  say(text: string, options?: SayOptions): Promise<void>
  // Shows an expression for a while (2 s when `ms` is left out), then Kopo
  // goes back to its own.
  setExpression(expression: KopoExpression, ms?: number): Promise<void>
  // Opens a panel next to Kopo. `panelId` is the id of one of the plugin's
  // actions of kind "panel"; the panel shows that action's page.
  openPanel(panelId: string, options?: OpenPanelOptions): Promise<void>
  // API 1.2. A small bubble that stays above Kopo, such as a countdown. One
  // line, at most 24 characters; null takes it away. Speech bubbles show over
  // it for their time.
  setStatus(text: string | null): Promise<void>
  // API 1.2. Gives Kopo something to do for the plugin until it is set back
  // to null.
  setActivity(activity: KopoActivity | null): Promise<void>
}

export interface ActionInvocation {
  actionId: string
}

export interface KopoActions {
  // Runs `handler` when the user picks the action in the arc menu. Only
  // actions of kind "instant" call it; "panel" actions open their panel.
  onInvoke(
    actionId: string,
    handler: (invocation: ActionInvocation) => void | Promise<void>,
  ): Unsubscribe
}

// API 1.4. A call from Kopo's assistant to one of the tools the manifest
// declares in contributes.tools. `input` was checked against the tool's
// parameters, and a tool that changes something was confirmed by the user.
export interface ToolCall {
  toolId: string
  input: Record<string, Json>
}

export interface KopoTools {
  // Answers calls to the tool `toolId`. Return what the assistant should
  // know as JSON (20,000 characters at most once stringified); throw an
  // Error to report a failure in its message.
  onCall(toolId: string, handler: (call: ToolCall) => Json | Promise<Json>): Unsubscribe
}

// Data kept for the plugin on this computer, as JSON. Each plugin has its own.
export interface KopoStorage {
  get<T extends Json = Json>(key: string): Promise<T | undefined>
  set(key: string, value: Json): Promise<void>
  remove(key: string): Promise<void>
}

export type SettingValue = boolean | number | string

export interface SettingChange {
  key: string
  value: SettingValue
}

// The values of the settings declared in the manifest, as the user set them
// in the Hub. Secret settings are not here: read them with `kopo.secrets`.
export interface KopoSettings {
  get<T extends SettingValue = SettingValue>(key: string): Promise<T | undefined>
  onChange(handler: (change: SettingChange) => void): Unsubscribe
}

// Encrypted on this computer. A secret setting declared in the manifest is
// read with the same key.
export interface KopoSecrets {
  get(key: string): Promise<string | undefined>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export interface KopoEventMap {
  // The user stopped using the mouse and keyboard for a while.
  'idle.started': { at: number }
  // The user is back.
  'idle.ended': { at: number }
  // The user clicked Kopo.
  'kopo.petted': { at: number }
  // Fires at the start of every minute of the clock.
  'time.minute': { at: number }
}

export type KopoEventName = keyof KopoEventMap

export interface KopoEvents {
  on<E extends KopoEventName>(event: E, handler: (payload: KopoEventMap[E]) => void): Unsubscribe
}

// The language the user chose for Kopo (since API 1.1). A language tag such
// as "fr", "en" or "de-DE": when Kopo follows the system language, plugins get
// the system's tag, so they can use a language Kopo itself does not have.
export interface KopoLocale {
  get(): Promise<string>
  // Called with the new tag when the user changes the language in the Hub.
  onChange(handler: (locale: string) => void): Unsubscribe
}

// Timers that keep time in the hidden runtime: Kopo never throttles plugin
// pages. Ids are only valid for the matching clear function.
export interface KopoTimers {
  setTimeout(handler: () => void, ms: number): number
  clearTimeout(id: number): void
  setInterval(handler: () => void, ms: number): number
  clearInterval(id: number): void
}

// Needs the "notifications" permission.
export interface KopoNotifications {
  show(title: string, body?: string): Promise<void>
}

export interface KopoClipboard {
  // Needs "clipboard.read".
  readText(): Promise<string>
  // Needs "clipboard.write".
  writeText(text: string): Promise<void>
  // Needs "clipboard.read". Called with the new text when the clipboard
  // changes.
  onChange(handler: (text: string) => void): Unsubscribe
}

export interface KopoFetchInit {
  method?: string
  headers?: Record<string, string>
  body?: string
}

export interface KopoResponse {
  ok: boolean
  status: number
  statusText: string
  url: string
  headers: Record<string, string>
  text(): Promise<string>
  json<T = Json>(): Promise<T>
  // Reads the body as it arrives, for streamed answers. Resolves when the
  // body ends. Use one of `text`, `json` or `stream`, once.
  stream(onChunk: (chunk: string) => void): Promise<void>
}

// Needs "network:<host>" for the host of `url`. The request is made by the
// core, not by the runtime, which has no network access of its own.
export interface KopoNet {
  fetch(url: string, init?: KopoFetchInit): Promise<KopoResponse>
}

export interface KopoApi {
  ui: KopoUi
  actions: KopoActions
  storage: KopoStorage
  settings: KopoSettings
  secrets: KopoSecrets
  events: KopoEvents
  // Since API 1.1.
  locale: KopoLocale
  timers: KopoTimers
  notifications: KopoNotifications
  clipboard: KopoClipboard
  net: KopoNet
  // Since API 1.4.
  tools: KopoTools
}
