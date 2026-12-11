// Preload of a plugin runtime. It exposes `window.kopo` and nothing else.
// Every call goes to the core, which knows the plugin from this page's
// webContents and checks its permissions.

import type { ActionInvocation, KopoApi } from '@kopo/plugin-api/api'
import { contextBridge, ipcRenderer } from 'electron'
import {
  errorMessage,
  pluginChannels,
  type CallResult,
  type PluginMethod,
} from '../shared/plugin-calls'

// Only the error message crosses into the plugin's page, so the code goes in
// the message: "[permission] ...".
async function call<T>(method: PluginMethod, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(pluginChannels.call, method, args)) as CallResult
  if (!result.ok) throw new Error(errorMessage(result.error))
  return result.value as T
}

// Parts of API v1 that come with 3.3.
function notYet(name: string): never {
  throw new Error(
    errorMessage({ code: 'unavailable', message: `kopo.${name} is not available yet.` }),
  )
}

type ActionHandler = (invocation: ActionInvocation) => void | Promise<void>
const actionHandlers = new Map<string, ActionHandler>()
// Invocations that arrived before the plugin registered a handler (a main
// script still awaiting something at the top level, say).
const waiting = new Map<string, number>()

function runAction(handler: ActionHandler, actionId: string): void {
  Promise.resolve()
    .then(() => handler({ actionId }))
    .catch((error: unknown) => console.error(`Action ${actionId} failed:`, error))
}

ipcRenderer.on(pluginChannels.action, (_event, actionId: unknown) => {
  if (typeof actionId !== 'string') return
  const handler = actionHandlers.get(actionId)
  if (handler) runAction(handler, actionId)
  else waiting.set(actionId, (waiting.get(actionId) ?? 0) + 1)
})

const kopo: KopoApi = {
  ui: {
    say: (text, options) => call('ui.say', text, options),
    setExpression: (expression, ms) => call('ui.setExpression', expression, ms),
    openPanel: (panelId, options) => call('ui.openPanel', panelId, options),
  },
  actions: {
    onInvoke(actionId, handler) {
      actionHandlers.set(actionId, handler)
      const pending = waiting.get(actionId) ?? 0
      waiting.delete(actionId)
      for (let i = 0; i < pending; i++) runAction(handler, actionId)
      return () => {
        if (actionHandlers.get(actionId) === handler) actionHandlers.delete(actionId)
      }
    },
  },
  storage: {
    get: (key) => call('storage.get', key),
    set: (key, value) => call('storage.set', key, value),
    remove: (key) => call('storage.remove', key),
  },
  settings: {
    get: (key) => call('settings.get', key),
    onChange: () => notYet('settings.onChange'),
  },
  secrets: {
    get: (key) => call('secrets.get', key),
    set: (key, value) => call('secrets.set', key, value),
    remove: (key) => call('secrets.remove', key),
  },
  events: {
    on: () => notYet('events.on'),
  },
  timers: {
    setTimeout: () => notYet('timers.setTimeout'),
    clearTimeout: () => notYet('timers.clearTimeout'),
    setInterval: () => notYet('timers.setInterval'),
    clearInterval: () => notYet('timers.clearInterval'),
  },
  notifications: {
    show: (title, body) => call('notifications.show', title, body),
  },
  clipboard: {
    readText: () => call('clipboard.readText'),
    writeText: (text) => call('clipboard.writeText', text),
    onChange: () => notYet('clipboard.onChange'),
  },
  net: {
    fetch: (url, init) => call('net.fetch', url, init),
  },
}

contextBridge.exposeInMainWorld('kopo', kopo)
