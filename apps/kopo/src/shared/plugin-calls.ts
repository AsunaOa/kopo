// What goes between a plugin's runtime (its preload) and the core. Every
// `window.kopo` function that asks the core for something is one call: a
// method name and a list of arguments. The core answers with a CallResult.

import type { KopoErrorCode } from '@kopo/plugin-api/api'

export const pluginChannels = {
  // Runtime to core: ipcRenderer.invoke(call, method, args).
  call: 'kopo-plugin:call',
  // Core to runtime: the user picked one of the plugin's instant actions.
  action: 'kopo-plugin:action',
} as const

export const pluginMethods = [
  'ui.say',
  'ui.setExpression',
  'ui.openPanel',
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
  'net.fetch',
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
