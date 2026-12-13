// What goes between a plugin's pages (its runtime and panels, through their
// preload) and the core. Every `window.kopo` function that asks the core for
// something is one call: a method name and a list of arguments. The core
// answers with a CallResult, and pushes events on its own channel.

import type { KopoErrorCode, KopoEventMap } from '@kopo/plugin-api/api'

export const pluginChannels = {
  // Page to core: ipcRenderer.invoke(call, method, args).
  call: 'kopo-plugin:call',
  // Core to runtime: the user picked one of the plugin's instant actions.
  action: 'kopo-plugin:action',
  // Core to runtime: the assistant calls one of the plugin's tools (a ToolRequest).
  tool: 'kopo-plugin:tool',
  // Core to page: a PluginMessage.
  event: 'kopo-plugin:event',
} as const

export const pluginMethods = [
  'ui.say',
  'ui.setExpression',
  'ui.openPanel',
  'ui.setStatus',
  'ui.setActivity',
  'storage.get',
  'storage.set',
  'storage.remove',
  'settings.get',
  'secrets.get',
  'secrets.set',
  'secrets.remove',
  'notifications.show',
  'clipboard.readText',
  'clipboard.writeText',
  // clipboard.onChange: start and stop receiving clipboard.changed messages.
  'clipboard.watch',
  'clipboard.unwatch',
  'net.fetch',
  // The body of a response net.fetch returned, whole or in chunks.
  'net.body',
  'locale.get',
  // The answer to a tool call (callId, ok, value or error message).
  'tools.result',
] as const

export type PluginMethod = (typeof pluginMethods)[number]

export interface CallError {
  code: KopoErrorCode
  message: string
}

export type CallResult = { ok: true; value: unknown } | { ok: false; error: CallError }

export function isPluginMethod(value: unknown): value is PluginMethod {
  return (pluginMethods as readonly unknown[]).includes(value)
}

// The message a plugin sees: the code first, so it can be told apart.
export function errorMessage(error: CallError): string {
  return `[${error.code}] ${error.message}`
}

export type PluginEventName = keyof KopoEventMap

// A tool call sent to a plugin's runtime.
export interface ToolRequest {
  callId: string
  toolId: string
  input: Record<string, unknown>
}

// What net.fetch answers before the body is read.
export interface ResponseHead {
  id: string
  ok: boolean
  status: number
  statusText: string
  url: string
  headers: Record<string, string>
}

export type PluginMessage =
  | { type: 'event'; name: PluginEventName; payload: KopoEventMap[PluginEventName] }
  | { type: 'settings.changed'; key: string; value: boolean | number | string }
  | { type: 'clipboard.changed'; text: string }
  | { type: 'net.chunk'; id: string; chunk: string }
  | { type: 'locale.changed'; locale: string }
