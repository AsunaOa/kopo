// The plugin host: finds plugins, starts their runtimes when needed, opens
// their panels, answers their calls after the permission broker agrees, and
// passes core events on to them.

import type { KopoEventMap } from '@kopo/plugin-api/api'
import type {
  ActionContribution,
  PluginManifest,
  ToolContribution,
} from '@kopo/plugin-api/manifest'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MenuEntry } from '../../shared/companion'
import { orderMenu } from '../../shared/pins'
import { groupItems, topLevelActions } from '../../shared/menu-actions'
import { createJsonFile } from '../json-file'
import type { Size } from '../../shared/geometry'
import {
  isPluginMethod,
  pluginChannels,
  type CallResult,
  type PluginMessage,
  type PluginMethod,
  type ToolRequest,
} from '../../shared/plugin-calls'
import { optionalNumber, optionalObject } from './api/args'
import { ApiError, invalid } from './api/errors'
import type { CallHandler, Caller, PluginApi } from './api/handlers'
import type { SettingsStore } from './api/settings'
import { authorize } from './broker'
import { describeProblem, discoverPlugins, type FoundPlugin, type PluginSource } from './discovery'
import { panelSize } from './panel-bounds'
import {
  emptyPluginState,
  parsePluginState,
  pluginAccess,
  withAccess,
  withoutPlugin,
  type PluginAccess,
  type PluginState,
} from './plugin-state'
import { pluginOrigin } from './plugin-url'
import { tailWidth, type PanelFrame, type PanelPlacement } from './panel-frame'
import { openPanelWindow, startRuntime, type PageOptions, type PluginPage } from './runtime'
import { createToolCalls, type ToolOutcome } from './tool-calls'

export interface PluginHostOptions {
  sources: PluginSource[]
  // userData/plugin-state.json
  statePath: string
  // The built plugin preload (out/preload/plugin.js).
  preload: string
  devTools: boolean
  // API v1. Calls it has no handler for answer "unavailable".
  api?: PluginApi
  // For setSetting (the Hub).
  settings?: SettingsStore
  // Where a panel of this size opens on screen.
  placePanel?(size: Size, style: PanelFrame['style']): PanelPlacement
  // The plugin actions changed (plugins started, enabled or unloaded).
  onMenuChanged?(entries: MenuEntry[]): void
  // Plugins were added, removed, enabled, disabled or pinned (for the Hub).
  onChanged?(): void
  // A panel opened or the last one closed. Kopo stays put while one is open,
  // so the panel's tail keeps pointing at it.
  onPanelOpen?(open: boolean): void
  log?(message: string): void
  onConsole?(id: string, level: string, message: string): void
}

export interface PluginInfo {
  id: string
  dir: string
  builtIn: boolean
  enabled: boolean
  // Declared in the manifest and accepted by the user.
  granted: string[]
  running: boolean
  manifest: PluginManifest
}

// A tool of an enabled plugin, for the assistant.
export interface PluginTool {
  pluginId: string
  pluginName: string
  tool: ToolContribution
}

export interface PluginHost {
  // Reads the plugin folders and starts the enabled "onStartup" plugins.
  start(): Promise<void>
  list(): PluginInfo[]
  // Folders that could not be loaded, with the reason.
  problems(): FoundPlugin[]
  isRunning(id: string): boolean
  // The actions of the enabled plugins, for the arc menu.
  menuEntries(): Promise<MenuEntry[]>
  // Runs an arc menu entry ("<plugin id>/<action id>").
  runAction(key: string): Promise<void>
  // Starts the plugin if needed and runs one of its instant actions.
  invokeAction(id: string, actionId: string): Promise<void>
  // The tools of the enabled plugins (API 1.4).
  tools(): PluginTool[]
  // Starts the plugin if needed and calls one of its tools. `input` must
  // already be checked against the tool's parameters.
  callTool(id: string, toolId: string, input: Record<string, unknown>): Promise<ToolOutcome>
  // Opens the panel of one of the plugin's panel actions. Only one panel is
  // open at a time.
  openPanel(id: string, actionId: string, size?: { width?: number; height?: number }): Promise<void>
  // The panel open now, if any.
  openPanelOf(): { id: string; actionId: string; page: PluginPage } | undefined
  // Sends a core event to every open page of every plugin.
  broadcast<E extends keyof KopoEventMap>(name: E, payload: KopoEventMap[E]): void
  // Tells every running plugin page that the language changed.
  localeChanged(locale: string): void
  // Stores a setting value (the Hub) and tells the plugin's pages.
  setSetting(id: string, key: string, value: unknown): Promise<void>
  // The value of each non-secret setting: stored, or the default.
  settingValues(id: string): Promise<Record<string, boolean | number | string>>
  // Stops the runtime and closes the panel; they open again when needed.
  stopPlugin(id: string): void
  // Stops the plugin and forgets it until the next `start`.
  unload(id: string): void
  // The icons of a plugin's actions as data: URLs, by action id.
  icons(id: string): Promise<Record<string, string>>
  // The user's decision: enabled or not, and the permissions accepted (cut
  // down to what the manifest declares). Saved in plugin-state.json.
  setAccess(id: string, enabled: boolean, granted: readonly string[]): Promise<void>
  // A plugin just installed (disabled until the user accepts it).
  add(plugin: Extract<FoundPlugin, { ok: true }>): void
  // Stops a plugin and forgets it and the user's decisions about it, for good.
  forget(id: string): Promise<void>
  // Drops a folder that could not be loaded from `problems` (it was deleted).
  dropProblem(dir: string): void
  // Arc menu entries shown first, in order.
  pinned(): string[]
  setPinned(keys: readonly string[]): Promise<void>
  stop(): void
}

interface Entry {
  dir: string
  builtIn: boolean
  manifest: PluginManifest
  access: PluginAccess
  runtime?: PluginPage
  panel?: { actionId: string; page: PluginPage }
}

async function readState(path: string): Promise<PluginState> {
  try {
    return parsePluginState(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return parsePluginState(undefined)
  }
}

function failure(code: 'unknown' | 'unavailable' | 'failed', message: string): CallResult {
  return { ok: false, error: { code, message } }
}

const iconTypes: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png' }

export function createPluginHost(options: PluginHostOptions): PluginHost {
  const log = options.log ?? ((message: string) => console.log(`[plugins] ${message}`))
  const entries = new Map<string, Entry>()
  // webContents id of an open page -> plugin id. This is how a caller is
  // known: never from anything the plugin sends.
  const pages = new Map<number, { id: string; page: PluginPage }>()
  let found: FoundPlugin[] = []
  let state: PluginState = emptyPluginState
  const stateFile = createJsonFile(options.statePath)
  const toolCalls = createToolCalls()

  function saveState(next: PluginState): Promise<void> {
    state = next
    return stateFile.write(next)
  }

  function changed(): void {
    menuChanged()
    options.onChanged?.()
  }

  const handlers: Partial<Record<PluginMethod, CallHandler>> = {
    ...options.api?.handlers,
    // The answer to a tool call. Only the plugin the call went to can give it.
    'tools.result'(caller, [callId, ok, value]) {
      if (!toolCalls.answer(caller.id, callId, ok, value)) {
        throw invalid('There is no such tool call.')
      }
      return undefined
    },
    async 'ui.openPanel'(caller, [panelId, rawOptions]) {
      if (typeof panelId !== 'string') throw invalid('The panel id must be a string.')
      const action = caller.manifest.contributes.actions.find((a) => a.id === panelId)
      if (action?.kind !== 'panel') throw invalid(`There is no panel action "${panelId}".`)
      const size = optionalObject(rawOptions, 'options') ?? {}
      await openPanel(caller.id, panelId, {
        width: optionalNumber(size.width, 'options.width', 0, 10000),
        height: optionalNumber(size.height, 'options.height', 0, 10000),
      })
    },
  }

  function send(page: PluginPage, message: PluginMessage): void {
    if (!page.webContents.isDestroyed()) page.webContents.send(pluginChannels.event, message)
  }

  function callerOf(event: IpcMainInvokeEvent): Caller | undefined {
    const known = pages.get(event.sender.id)
    const entry = known && entries.get(known.id)
    if (!known || !entry?.access.enabled) return undefined
    // Only the page itself, not a frame it might have opened.
    const frame = event.senderFrame
    if (!frame || frame !== event.sender.mainFrame) return undefined
    if (!frame.url.startsWith(`${pluginOrigin(known.id)}/`)) return undefined
    return {
      id: known.id,
      manifest: entry.manifest,
      granted: entry.access.granted,
      page: { id: event.sender.id, send: (message) => send(known.page, message) },
    }
  }

  async function handleCall(
    event: IpcMainInvokeEvent,
    method: unknown,
    args: unknown,
  ): Promise<CallResult> {
    const caller = callerOf(event)
    if (!caller) return failure('failed', 'Unknown caller.')
    if (!isPluginMethod(method) || !Array.isArray(args)) {
      return failure('unknown', `There is no function ${String(method)}.`)
    }
    const decision = authorize(method, args, caller.granted)
    if (!decision.ok) return decision
    const handler = handlers[method]
    if (!handler) return failure('unavailable', `kopo.${method} is not available yet.`)
    try {
      return { ok: true, value: await handler(caller, args) }
    } catch (error) {
      if (error instanceof ApiError)
        return { ok: false, error: { code: error.code, message: error.message } }
      log(`${caller.id}: kopo.${method} failed: ${String(error)}`)
      return failure('failed', `kopo.${method} failed.`)
    }
  }

  ipcMain.handle(pluginChannels.call, handleCall)

  function pageOptions(id: string, entry: Entry): PageOptions {
    return {
      id,
      dir: entry.dir,
      main: entry.manifest.main,
      preload: options.preload,
      devTools: options.devTools,
      onConsole: (level, message) =>
        options.onConsole
          ? options.onConsole(id, level, message)
          : log(`${id} [${level}] ${message}`),
      onGone: (reason) => log(`${id}: a page ended (${reason})`),
    }
  }

  // Keeps track of a page until its window closes, however that happens.
  function track(id: string, page: PluginPage, onClosed: () => void): void {
    pages.set(page.contentsId, { id, page })
    page.window.once('closed', () => {
      pages.delete(page.contentsId)
      options.api?.pageClosed(page.contentsId)
      onClosed()
    })
  }

  function stopRuntime(id: string, entry: Entry): void {
    if (!entry.runtime) return
    const runtime = entry.runtime
    entry.runtime = undefined
    runtime.close()
    toolCalls.failAll(id, 'The plugin stopped.')
    log(`${id} stopped`)
  }

  function closePanel(entry: Entry): void {
    const panel = entry.panel
    entry.panel = undefined
    panel?.page.close()
  }

  function activate(id: string): Promise<PluginPage> {
    const entry = entries.get(id)
    if (!entry) return Promise.reject(new Error(`No plugin ${id}`))
    if (!entry.access.enabled) return Promise.reject(new Error(`${id} is disabled`))
    if (!entry.runtime) {
      const runtime = startRuntime(pageOptions(id, entry))
      entry.runtime = runtime
      track(id, runtime, () => {
        if (entry.runtime === runtime) {
          entry.runtime = undefined
          log(`${id} runtime closed`)
        }
      })
      log(`${id} started`)
    }
    const runtime = entry.runtime
    return runtime.ready.then(
      () => runtime,
      (error: unknown) => {
        if (entry.runtime === runtime) stopRuntime(id, entry)
        throw error
      },
    )
  }

  async function openPanel(
    id: string,
    actionId: string,
    requested?: { width?: number; height?: number },
  ): Promise<void> {
    const entry = entries.get(id)
    const action = entry?.manifest.contributes.actions.find((a) => a.id === actionId)
    if (!entry || action?.kind !== 'panel') throw new Error(`${id} has no panel action ${actionId}`)
    if (!entry.access.enabled) throw new Error(`${id} is disabled`)
    for (const other of entries.values()) closePanel(other)
    // The size the plugin asked for, or the one its manifest gives the action.
    const size = panelSize({
      width: requested?.width ?? action.width,
      height: requested?.height ?? action.height,
    })
    const style = action.frame ?? 'bubble'
    const placement = options.placePanel?.(size, style) ?? {
      bounds: { x: 100, y: 100, width: size.width + tailWidth, height: size.height },
      frame: { style, side: 'left', tailY: 40 },
    }
    const page = openPanelWindow(pageOptions(id, entry), action.panel, placement)
    entry.panel = { actionId, page }
    options.onPanelOpen?.(true)
    track(id, page, () => {
      if (entry.panel?.page === page) entry.panel = undefined
      const anyOpen = [...entries.values()].some((other) => other.panel !== undefined)
      if (!anyOpen) options.onPanelOpen?.(false)
    })
    await page.ready
  }

  async function iconUrl(dir: string, icon: string): Promise<string> {
    const type =
      iconTypes[icon.slice(icon.lastIndexOf('.')).toLowerCase()] ?? 'application/octet-stream'
    try {
      return `data:${type};base64,${(await readFile(join(dir, icon))).toString('base64')}`
    } catch {
      return ''
    }
  }

  async function menuEntries(): Promise<MenuEntry[]> {
    const enabled = [...entries]
      .filter(([, entry]) => entry.access.enabled)
      // Built-in plugins first, then by id; pinned actions go first below.
      .sort(([a, x], [b, y]) => Number(y.builtIn) - Number(x.builtIn) || a.localeCompare(b))
    const result: MenuEntry[] = []
    for (const [id, entry] of enabled) {
      const { actions } = entry.manifest.contributes
      const entryOf = async (action: ActionContribution): Promise<MenuEntry> => ({
        key: `${id}/${action.id}`,
        title: action.title,
        icon: await iconUrl(entry.dir, action.icon),
      })
      for (const action of topLevelActions(actions)) {
        const item = await entryOf(action)
        if (action.kind === 'group') {
          item.children = await Promise.all(groupItems(actions, action).map(entryOf))
        }
        result.push(item)
      }
    }
    return orderMenu(result, state.pinned)
  }

  function menuChanged(): void {
    if (!options.onMenuChanged) return
    menuEntries()
      .then((list) => options.onMenuChanged?.(list))
      .catch((error: unknown) => log(`menu entries failed: ${String(error)}`))
  }

  async function invokeAction(id: string, actionId: string): Promise<void> {
    const entry = entries.get(id)
    const action = entry?.manifest.contributes.actions.find((a) => a.id === actionId)
    if (!action || action.kind !== 'instant')
      throw new Error(`${id} has no instant action ${actionId}`)
    // An instant action always starts its plugin, declared or not.
    const runtime = await activate(id)
    runtime.webContents.send(pluginChannels.action, actionId)
  }

  async function callTool(
    id: string,
    toolId: string,
    input: Record<string, unknown>,
  ): Promise<ToolOutcome> {
    const entry = entries.get(id)
    if (!entry?.access.enabled) return { ok: false, error: 'The plugin is not enabled.' }
    if (!entry.manifest.contributes.tools.some((tool) => tool.id === toolId)) {
      return { ok: false, error: 'The plugin has no such tool.' }
    }
    let runtime: PluginPage
    try {
      runtime = await activate(id)
    } catch (error) {
      log(`${id} did not start for a tool: ${String(error)}`)
      return { ok: false, error: 'The plugin did not start.' }
    }
    const { callId, result } = toolCalls.start(id)
    const request: ToolRequest = { callId, toolId, input }
    runtime.webContents.send(pluginChannels.tool, request)
    return result
  }

  function pagesOf(entry: Entry): PluginPage[] {
    return [entry.runtime, entry.panel?.page].filter(
      (page): page is PluginPage => page !== undefined,
    )
  }

  return {
    async start() {
      state = await readState(options.statePath)
      found = await discoverPlugins(options.sources)
      for (const plugin of found) {
        if (!plugin.ok) {
          log(`skipped ${plugin.dir}: ${describeProblem(plugin.problem)}`)
          continue
        }
        const { manifest, dir, builtIn } = plugin
        // A plugin already known keeps its pages.
        const previous = entries.get(manifest.id)
        entries.set(manifest.id, {
          dir,
          builtIn,
          manifest,
          access: pluginAccess(manifest, builtIn, state.plugins[manifest.id]),
          runtime: previous?.runtime,
          panel: previous?.panel,
        })
      }
      menuChanged()
      const startup = [...entries]
        .filter(
          ([, entry]) => entry.access.enabled && entry.manifest.activation.includes('onStartup'),
        )
        .map(([id]) =>
          activate(id).catch((error: unknown) => log(`${id} did not start: ${String(error)}`)),
        )
      await Promise.all(startup)
    },
    list() {
      return [...entries].map(([id, entry]) => ({
        id,
        dir: entry.dir,
        builtIn: entry.builtIn,
        enabled: entry.access.enabled,
        granted: [...entry.access.granted],
        running: entry.runtime !== undefined,
        manifest: entry.manifest,
      }))
    },
    problems: () => found.filter((plugin) => !plugin.ok),
    isRunning: (id) => entries.get(id)?.runtime !== undefined,
    menuEntries,
    async runAction(key) {
      const slash = key.indexOf('/')
      const id = key.slice(0, slash)
      const actionId = key.slice(slash + 1)
      const action = entries.get(id)?.manifest.contributes.actions.find((a) => a.id === actionId)
      if (slash < 0 || !action) throw new Error(`No action ${key}`)
      if (action.kind === 'group') return
      if (action.kind === 'panel') {
        // Picking the action of the open panel again closes it.
        const entry = entries.get(id)
        if (entry?.panel?.actionId === actionId) closePanel(entry)
        else await openPanel(id, actionId)
      } else await invokeAction(id, actionId)
    },
    invokeAction,
    callTool,
    tools() {
      return [...entries]
        .filter(([, entry]) => entry.access.enabled)
        .sort(([a, x], [b, y]) => Number(y.builtIn) - Number(x.builtIn) || a.localeCompare(b))
        .flatMap(([pluginId, entry]) =>
          entry.manifest.contributes.tools.map((tool) => ({
            pluginId,
            pluginName: entry.manifest.name,
            tool,
          })),
        )
    },
    openPanel,
    openPanelOf() {
      for (const [id, entry] of entries) {
        if (entry.panel) return { id, actionId: entry.panel.actionId, page: entry.panel.page }
      }
      return undefined
    },
    broadcast(name, payload) {
      for (const { page } of pages.values()) send(page, { type: 'event', name, payload })
    },
    localeChanged(locale) {
      for (const { page } of pages.values()) send(page, { type: 'locale.changed', locale })
    },
    async setSetting(id, key, value) {
      const entry = entries.get(id)
      if (!entry || !options.settings) throw new Error(`Cannot set ${key} for ${id}`)
      const stored = await options.settings.set(entry.manifest, key, value)
      for (const page of pagesOf(entry))
        send(page, { type: 'settings.changed', key, value: stored })
    },
    async settingValues(id) {
      const entry = entries.get(id)
      const values: Record<string, boolean | number | string> = {}
      if (!entry || !options.settings) return values
      for (const setting of entry.manifest.contributes.settings) {
        if (setting.type !== 'secret') {
          values[setting.key] = await options.settings.get(entry.manifest, setting.key)
        }
      }
      return values
    },
    stopPlugin(id) {
      const entry = entries.get(id)
      if (!entry) return
      closePanel(entry)
      stopRuntime(id, entry)
    },
    unload(id) {
      const entry = entries.get(id)
      if (!entry) return
      closePanel(entry)
      stopRuntime(id, entry)
      entries.delete(id)
      log(`${id} unloaded`)
      changed()
    },
    async icons(id) {
      const entry = entries.get(id)
      const result: Record<string, string> = {}
      for (const action of entry?.manifest.contributes.actions ?? []) {
        result[action.id] = await iconUrl(entry!.dir, action.icon)
      }
      return result
    },
    async setAccess(id, enabled, granted) {
      const entry = entries.get(id)
      if (!entry) throw new Error(`No plugin ${id}`)
      const stored = { enabled, granted: [...granted] }
      await saveState(withAccess(state, id, stored))
      const wasEnabled = entry.access.enabled
      // Calls check `access` each time, so a revoked permission stops working now.
      entry.access = pluginAccess(entry.manifest, entry.builtIn, stored)
      if (!enabled) {
        closePanel(entry)
        stopRuntime(id, entry)
      } else if (!wasEnabled && entry.manifest.activation.includes('onStartup')) {
        activate(id).catch((error: unknown) => log(`${id} did not start: ${String(error)}`))
      }
      log(`${id} ${enabled ? 'enabled' : 'disabled'} (${entry.access.granted.size} permission(s))`)
      changed()
    },
    add(plugin) {
      const { manifest, dir, builtIn } = plugin
      if (entries.has(manifest.id)) throw new Error(`${manifest.id} is already loaded`)
      entries.set(manifest.id, {
        dir,
        builtIn,
        manifest,
        access: pluginAccess(manifest, builtIn, state.plugins[manifest.id]),
      })
      found.push(plugin)
      log(`${manifest.id} installed`)
      changed()
    },
    async forget(id) {
      const entry = entries.get(id)
      if (entry) {
        closePanel(entry)
        stopRuntime(id, entry)
        entries.delete(id)
        found = found.filter((plugin) => plugin.dir !== entry.dir)
      }
      await saveState(withoutPlugin(state, id))
      log(`${id} removed`)
      changed()
    },
    dropProblem(dir) {
      found = found.filter((plugin) => plugin.ok || plugin.dir !== dir)
      options.onChanged?.()
    },
    pinned: () => [...state.pinned],
    async setPinned(keys) {
      await saveState({ ...state, pinned: [...keys] })
      changed()
    },
    stop() {
      for (const [id, entry] of entries) {
        closePanel(entry)
        stopRuntime(id, entry)
      }
      ipcMain.removeHandler(pluginChannels.call)
    },
  }
}
