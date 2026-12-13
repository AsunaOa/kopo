// Preload of a plugin's pages (its runtime and its panels). It exposes
// `window.kopo` and nothing else. Every call goes to the core, which knows the
// plugin from this page's webContents and checks its permissions.

import type {
  ActionInvocation,
  KopoApi,
  KopoEventMap,
  KopoEventName,
  KopoResponse,
  SettingChange,
  ToolCall,
} from '@kopo/plugin-api/api'
import { contextBridge, ipcRenderer } from 'electron'
import {
  errorMessage,
  pluginChannels,
  type CallResult,
  type PluginMessage,
  type PluginMethod,
  type ResponseHead,
  type ToolRequest,
} from '../shared/plugin-calls'

// Only the error message crosses into the plugin's page, so the code goes in
// the message: "[permission] ...".
async function call<T>(method: PluginMethod, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(pluginChannels.call, method, args)) as CallResult
  if (!result.ok) throw new Error(errorMessage(result.error))
  return result.value as T
}

function invalid(message: string): Error {
  return new Error(errorMessage({ code: 'invalid', message }))
}

function report(what: string, error: unknown): void {
  console.error(`${what} failed:`, error)
}

// Runs a plugin callback without letting it break the preload.
function safely(what: string, run: () => unknown): void {
  try {
    Promise.resolve(run()).catch((error: unknown) => report(what, error))
  } catch (error) {
    report(what, error)
  }
}

// A set of listeners with an unsubscribe function for each.
function listeners<T>(onFirst?: () => void, onLast?: () => void) {
  const set = new Set<(value: T) => void>()
  return {
    add(handler: unknown): () => void {
      if (typeof handler !== 'function') throw invalid('The handler must be a function.')
      const entry = handler as (value: T) => void
      set.add(entry)
      if (set.size === 1) onFirst?.()
      return () => {
        if (set.delete(entry) && set.size === 0) onLast?.()
      }
    },
    emit(value: T, what: string): void {
      for (const handler of [...set]) safely(what, () => handler(value))
    },
  }
}

// Actions. Invocations that arrive before the plugin registered a handler
// (a main script still awaiting something at the top level, say) wait.
type ActionHandler = (invocation: ActionInvocation) => void | Promise<void>
const actionHandlers = new Map<string, ActionHandler>()
const waiting = new Map<string, number>()

function runAction(handler: ActionHandler, actionId: string): void {
  safely(`Action ${actionId}`, () => handler({ actionId }))
}

ipcRenderer.on(pluginChannels.action, (_event, actionId: unknown) => {
  if (typeof actionId !== 'string') return
  const handler = actionHandlers.get(actionId)
  if (handler) runAction(handler, actionId)
  else waiting.set(actionId, (waiting.get(actionId) ?? 0) + 1)
})

// Tools (API 1.4). Like actions, calls that arrive before the handler is
// registered wait for it; the core gives up on them after a while.
type ToolHandler = (call: ToolCall) => unknown
const toolHandlers = new Map<string, ToolHandler>()
const waitingCalls = new Map<string, ToolRequest[]>()

function answer(callId: string, ok: boolean, value: unknown): void {
  call('tools.result', callId, ok, value).catch((error: unknown) => report('tools.result', error))
}

function runTool(handler: ToolHandler, request: ToolRequest): void {
  let result: unknown
  try {
    result = handler({ toolId: request.toolId, input: request.input as ToolCall['input'] })
  } catch (error) {
    answer(request.callId, false, error instanceof Error ? error.message : String(error))
    return
  }
  Promise.resolve(result).then(
    (value) => answer(request.callId, true, value),
    (error: unknown) =>
      answer(request.callId, false, error instanceof Error ? error.message : String(error)),
  )
}

ipcRenderer.on(pluginChannels.tool, (_event, request: ToolRequest) => {
  if (typeof request?.callId !== 'string' || typeof request.toolId !== 'string') return
  const handler = toolHandlers.get(request.toolId)
  if (handler) runTool(handler, request)
  else waitingCalls.set(request.toolId, [...(waitingCalls.get(request.toolId) ?? []), request])
})

// Core events, setting changes, clipboard changes and response chunks.
const eventListeners = new Map<KopoEventName, ReturnType<typeof listeners<unknown>>>()
const settingListeners = listeners<SettingChange>()
const clipboardListeners = listeners<string>(
  () => void call('clipboard.watch').catch((error: unknown) => report('clipboard.onChange', error)),
  () => void call('clipboard.unwatch').catch(() => undefined),
)
const localeListeners = listeners<string>()
const chunkHandlers = new Map<string, (chunk: string) => void>()

ipcRenderer.on(pluginChannels.event, (_event, message: PluginMessage) => {
  switch (message?.type) {
    case 'event':
      eventListeners.get(message.name)?.emit(message.payload, `events.on('${message.name}')`)
      break
    case 'settings.changed':
      settingListeners.emit({ key: message.key, value: message.value }, 'settings.onChange')
      break
    case 'clipboard.changed':
      clipboardListeners.emit(message.text, 'clipboard.onChange')
      break
    case 'locale.changed':
      localeListeners.emit(message.locale, 'locale.onChange')
      break
    case 'net.chunk':
      chunkHandlers.get(message.id)?.(message.chunk)
      break
  }
})

const eventNames: readonly KopoEventName[] = [
  'idle.started',
  'idle.ended',
  'kopo.petted',
  'time.minute',
]

// Timers run in this page, which is never throttled (backgroundThrottling is
// off), so plain timers keep time.
function checkTimer(handler: unknown, ms: unknown): number {
  if (typeof handler !== 'function') throw invalid('The handler must be a function.')
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
    throw invalid('The delay must be a number of milliseconds, 0 or more.')
  }
  return ms
}

function response(head: ResponseHead): KopoResponse {
  let used = false
  const take = () => {
    if (used) throw invalid('The body was already read.')
    used = true
  }
  const text = () => {
    take()
    return call<string>('net.body', head.id, 'text')
  }
  return {
    ok: head.ok,
    status: head.status,
    statusText: head.statusText,
    url: head.url,
    headers: head.headers,
    text,
    json: <T>() => text().then((body) => JSON.parse(body) as T),
    async stream(onChunk) {
      if (typeof onChunk !== 'function') throw invalid('onChunk must be a function.')
      take()
      chunkHandlers.set(head.id, (chunk) => safely('stream onChunk', () => onChunk(chunk)))
      try {
        await call('net.body', head.id, 'stream')
      } finally {
        chunkHandlers.delete(head.id)
      }
    },
  }
}

const kopo: KopoApi = {
  ui: {
    say: (text, options) => call('ui.say', text, options),
    setExpression: (expression, ms) => call('ui.setExpression', expression, ms),
    openPanel: (panelId, options) => call('ui.openPanel', panelId, options),
    setStatus: (text) => call('ui.setStatus', text),
    setActivity: (activity) => call('ui.setActivity', activity),
  },
  actions: {
    onInvoke(actionId, handler) {
      if (typeof handler !== 'function') throw invalid('The handler must be a function.')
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
    onChange: (handler) => settingListeners.add(handler),
  },
  secrets: {
    get: (key) => call('secrets.get', key),
    set: (key, value) => call('secrets.set', key, value),
    remove: (key) => call('secrets.remove', key),
  },
  events: {
    on<E extends KopoEventName>(event: E, handler: (payload: KopoEventMap[E]) => void) {
      if (!eventNames.includes(event)) {
        throw invalid(`Unknown event "${String(event)}". Use one of ${eventNames.join(', ')}.`)
      }
      let set = eventListeners.get(event)
      if (!set) {
        set = listeners<unknown>()
        eventListeners.set(event, set)
      }
      return set.add(handler)
    },
  },
  locale: {
    get: () => call('locale.get'),
    onChange: (handler) => localeListeners.add(handler),
  },
  timers: {
    // In a page, timer ids are numbers (Node's types say otherwise).
    setTimeout: (handler, ms) =>
      globalThis.setTimeout(
        () => safely('A timer', handler),
        checkTimer(handler, ms),
      ) as unknown as number,
    clearTimeout: (id) => globalThis.clearTimeout(id),
    setInterval: (handler, ms) =>
      globalThis.setInterval(
        () => safely('A timer', handler),
        checkTimer(handler, ms),
      ) as unknown as number,
    clearInterval: (id) => globalThis.clearInterval(id),
  },
  notifications: {
    show: (title, body) => call('notifications.show', title, body),
  },
  clipboard: {
    readText: () => call('clipboard.readText'),
    writeText: (text) => call('clipboard.writeText', text),
    onChange: (handler) => clipboardListeners.add(handler),
  },
  net: {
    fetch: (url, init) => call<ResponseHead>('net.fetch', url, init).then(response),
  },
  tools: {
    onCall(toolId, handler) {
      if (typeof handler !== 'function') throw invalid('The handler must be a function.')
      toolHandlers.set(toolId, handler as ToolHandler)
      const pending = waitingCalls.get(toolId) ?? []
      waitingCalls.delete(toolId)
      for (const request of pending) runTool(handler as ToolHandler, request)
      return () => {
        if (toolHandlers.get(toolId) === handler) toolHandlers.delete(toolId)
      }
    },
  },
}

contextBridge.exposeInMainWorld('kopo', kopo)
