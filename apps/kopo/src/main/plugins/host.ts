// The plugin host: finds plugins, starts their runtimes when needed, and
// answers their calls after the permission broker agrees.

import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { readFile } from 'node:fs/promises'
import {
  isPluginMethod,
  pluginChannels,
  type CallResult,
  type PluginMethod,
} from '../../shared/plugin-calls'
import { authorize } from './broker'
import { describeProblem, discoverPlugins, type FoundPlugin, type PluginSource } from './discovery'
import { parsePluginState, pluginAccess, type PluginAccess, type PluginState } from './plugin-state'
import { pluginOrigin } from './plugin-url'
import { startRuntime, type Runtime } from './runtime'

// The plugin making a call, as the core identified it.
export interface Caller {
  id: string
  manifest: PluginManifest
}

export type CallHandler = (caller: Caller, args: unknown[]) => unknown

export interface PluginHostOptions {
  sources: PluginSource[]
  // userData/plugin-state.json
  statePath: string
  // The built plugin preload (out/preload/plugin.js).
  preload: string
  devTools: boolean
  // The API functions the core implements. A call to any other one is
  // refused as "unavailable".
  handlers?: Partial<Record<PluginMethod, CallHandler>>
  log?(message: string): void
  onConsole?(id: string, level: string, message: string): void
}

export interface PluginInfo {
  id: string
  dir: string
  builtIn: boolean
  enabled: boolean
  running: boolean
  manifest: PluginManifest
}

export interface PluginHost {
  // Reads the plugin folders and starts the enabled "onStartup" plugins.
  start(): Promise<void>
  list(): PluginInfo[]
  // Folders that could not be loaded, with the reason.
  problems(): FoundPlugin[]
  isRunning(id: string): boolean
  // Starts the plugin if needed and runs one of its instant actions.
  invokeAction(id: string, actionId: string): Promise<void>
  // Stops the runtime; it starts again on its next activation event.
  stopPlugin(id: string): void
  // Stops the runtime and forgets the plugin until the next `start`.
  unload(id: string): void
  stop(): void
}

interface Entry {
  dir: string
  builtIn: boolean
  manifest: PluginManifest
  access: PluginAccess
  runtime?: Runtime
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

export function createPluginHost(options: PluginHostOptions): PluginHost {
  const log = options.log ?? ((message: string) => console.log(`[plugins] ${message}`))
  const handlers = options.handlers ?? {}
  const entries = new Map<string, Entry>()
  // webContents id of a running runtime -> plugin id. This is how a caller is
  // known: never from anything the plugin sends.
  const bySender = new Map<number, string>()
  let found: FoundPlugin[] = []

  function callerOf(event: IpcMainInvokeEvent): { id: string; entry: Entry } | undefined {
    const id = bySender.get(event.sender.id)
    const entry = id === undefined ? undefined : entries.get(id)
    if (id === undefined || !entry?.runtime) return undefined
    // Only the runtime's own page, not a frame it might have opened.
    const frame = event.senderFrame
    if (!frame || frame !== event.sender.mainFrame) return undefined
    if (!frame.url.startsWith(`${pluginOrigin(id)}/`)) return undefined
    return { id, entry }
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
    const decision = authorize(method, args, caller.entry.access.granted)
    if (!decision.ok) return decision
    const handler = handlers[method]
    if (!handler) return failure('unavailable', `kopo.${method} is not available yet.`)
    try {
      const value = await handler({ id: caller.id, manifest: caller.entry.manifest }, args)
      return { ok: true, value }
    } catch (error) {
      log(`${caller.id}: kopo.${method} failed: ${String(error)}`)
      return failure('failed', `kopo.${method} failed.`)
    }
  }

  ipcMain.handle(pluginChannels.call, handleCall)

  function forget(id: string, entry: Entry): void {
    if (!entry.runtime) return
    bySender.delete(entry.runtime.contentsId)
    entry.runtime.stop()
    entry.runtime = undefined
    log(`${id} stopped`)
  }

  function activate(id: string): Promise<Runtime> {
    const entry = entries.get(id)
    if (!entry) return Promise.reject(new Error(`No plugin ${id}`))
    if (!entry.access.enabled) return Promise.reject(new Error(`${id} is disabled`))
    if (!entry.runtime) {
      const runtime = startRuntime({
        id,
        dir: entry.dir,
        main: entry.manifest.main,
        preload: options.preload,
        devTools: options.devTools,
        onConsole: (level, message) =>
          options.onConsole
            ? options.onConsole(id, level, message)
            : log(`${id} [${level}] ${message}`),
        onGone: (reason) => {
          log(`${id} runtime ended: ${reason}`)
          if (entry.runtime === runtime) forget(id, entry)
        },
      })
      entry.runtime = runtime
      bySender.set(runtime.contentsId, id)
      log(`${id} started`)
    }
    const runtime = entry.runtime
    return runtime.ready.then(
      () => runtime,
      (error: unknown) => {
        if (entry.runtime === runtime) forget(id, entry)
        throw error
      },
    )
  }

  return {
    async start() {
      const state = await readState(options.statePath)
      found = await discoverPlugins(options.sources)
      for (const plugin of found) {
        if (!plugin.ok) {
          log(`skipped ${plugin.dir}: ${describeProblem(plugin.problem)}`)
          continue
        }
        const { manifest, dir, builtIn } = plugin
        // A plugin already known keeps its runtime.
        const previous = entries.get(manifest.id)
        entries.set(manifest.id, {
          dir,
          builtIn,
          manifest,
          access: pluginAccess(manifest, builtIn, state.plugins[manifest.id]),
          runtime: previous?.runtime,
        })
      }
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
        running: entry.runtime !== undefined,
        manifest: entry.manifest,
      }))
    },
    problems: () => found.filter((plugin) => !plugin.ok),
    isRunning: (id) => entries.get(id)?.runtime !== undefined,
    async invokeAction(id, actionId) {
      const entry = entries.get(id)
      const action = entry?.manifest.contributes.actions.find((a) => a.id === actionId)
      if (!action || action.kind !== 'instant')
        throw new Error(`${id} has no instant action ${actionId}`)
      // An instant action always starts its plugin, declared or not.
      const runtime = await activate(id)
      runtime.webContents.send(pluginChannels.action, actionId)
    },
    stopPlugin(id) {
      const entry = entries.get(id)
      if (entry) forget(id, entry)
    },
    unload(id) {
      const entry = entries.get(id)
      if (!entry) return
      forget(id, entry)
      entries.delete(id)
      log(`${id} unloaded`)
    },
    stop() {
      for (const [id, entry] of entries) forget(id, entry)
      ipcMain.removeHandler(pluginChannels.call)
    },
  }
}
