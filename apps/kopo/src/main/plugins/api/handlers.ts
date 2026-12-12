// API v1: one handler per call. The host has already found the caller and the
// broker has agreed; handlers check the arguments and do the work through
// `deps`, so they can be tested without Electron.

import type { KopoActivity, KopoExpression } from '@kopo/plugin-api/api'
import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { bubbleDuration, bubbleLimits } from '../../../shared/bubble'
import type { PluginMessage, PluginMethod } from '../../../shared/plugin-calls'
import { optionalNumber, optionalObject, optionalText, text } from './args'
import type { ClipboardWatch } from './clipboard-watch'
import { invalid } from './errors'
import type { NetProxy } from './net'
import type { SecretStore } from './secrets'
import type { SettingsStore } from './settings'
import type { PluginStorage } from './storage'

// The plugin making a call, as the core identified it.
export interface Caller {
  id: string
  manifest: PluginManifest
  granted: ReadonlySet<string>
  // The page that made the call: the runtime or one of the plugin's panels.
  page: { id: number; send(message: PluginMessage): void }
}

export type CallHandler = (caller: Caller, args: unknown[]) => unknown

export interface ApiDeps {
  say(caller: Caller, text: string, durationMs: number): void
  setExpression(expression: KopoExpression, durationMs: number): void
  setStatus(caller: Caller, text: string | null): void
  setActivity(caller: Caller, activity: KopoActivity | null): void
  notify(title: string, body: string | undefined): void
  clipboard: { readText(): Promise<string>; writeText(text: string): Promise<void> }
  storageFor(id: string): PluginStorage
  settings: SettingsStore
  secrets: SecretStore
  clipboardWatch: ClipboardWatch
  net: NetProxy
  // The language tag plugins get (kopo.locale).
  locale(): string
}

export interface PluginApi {
  handlers: Partial<Record<PluginMethod, CallHandler>>
  // A page closed: drop what it was listening to or had not read.
  pageClosed(pageId: number): void
}

const expressions: readonly KopoExpression[] = [
  'neutral',
  'happy',
  'surprised',
  'sleepy',
  'focused',
]

const activities: readonly KopoActivity[] = ['waiting', 'writing']

export const statusLimits = { maxLength: 24 } as const

export const expressionLimits = { defaultMs: 2000, minMs: 100, maxMs: 10000 } as const

export function createPluginApi(deps: ApiDeps): PluginApi {
  const handlers: Partial<Record<PluginMethod, CallHandler>> = {
    'ui.say'(caller, [message, rawOptions]) {
      const said = text(message, 'The text', bubbleLimits.maxLength)
      const options = optionalObject(rawOptions, 'options') ?? {}
      const durationMs =
        optionalNumber(
          options.durationMs,
          'options.durationMs',
          bubbleLimits.minMs,
          bubbleLimits.maxMs,
        ) ?? bubbleDuration(said)
      deps.say(caller, said, durationMs)
    },
    'ui.setExpression'(_caller, [expression, ms]) {
      if (!expressions.includes(expression as KopoExpression)) {
        throw invalid(`The expression must be one of ${expressions.join(', ')}.`)
      }
      const durationMs =
        optionalNumber(ms, 'ms', expressionLimits.minMs, expressionLimits.maxMs) ??
        expressionLimits.defaultMs
      deps.setExpression(expression as KopoExpression, durationMs)
    },
    'ui.setStatus'(caller, [value]) {
      if (value === null) return deps.setStatus(caller, null)
      const status = text(value, 'The status', statusLimits.maxLength)
      if (/[\r\n]/.test(status)) throw invalid('The status must be one line.')
      deps.setStatus(caller, status)
    },
    'ui.setActivity'(caller, [activity]) {
      if (activity !== null && !activities.includes(activity as KopoActivity)) {
        throw invalid(`The activity must be null or one of ${activities.join(', ')}.`)
      }
      deps.setActivity(caller, activity as KopoActivity | null)
    },
    'locale.get': () => deps.locale(),
    'storage.get': (caller, [key]) => deps.storageFor(caller.id).get(key),
    'storage.set': (caller, [key, value]) => deps.storageFor(caller.id).set(key, value),
    'storage.remove': (caller, [key]) => deps.storageFor(caller.id).remove(key),
    'settings.get': (caller, [key]) => deps.settings.get(caller.manifest, key),
    'secrets.get': (caller, [key]) => deps.secrets.get(caller.id, key),
    'secrets.set': (caller, [key, value]) => deps.secrets.set(caller.id, key, value),
    'secrets.remove': (caller, [key]) => deps.secrets.remove(caller.id, key),
    'notifications.show'(_caller, [title, body]) {
      deps.notify(text(title, 'The title', 100), optionalText(body, 'The body', 300))
    },
    'clipboard.readText': () => deps.clipboard.readText(),
    'clipboard.writeText': (_caller, [value]) =>
      deps.clipboard.writeText(text(value, 'The text', 1_000_000, true)),
    'clipboard.watch'(caller) {
      return deps.clipboardWatch.watch(caller.page.id, (changed) =>
        caller.page.send({ type: 'clipboard.changed', text: changed }),
      )
    },
    'clipboard.unwatch'(caller) {
      deps.clipboardWatch.unwatch(caller.page.id)
    },
    'net.fetch': (caller, [url, init]) =>
      deps.net.fetch(caller.page.id, caller.id, caller.granted, url, init),
    'net.body'(caller, [id, mode]) {
      if (mode !== 'text' && mode !== 'stream') {
        throw invalid('The mode must be "text" or "stream".')
      }
      if (mode === 'text') return deps.net.body(caller.page.id, id)
      return deps.net.body(caller.page.id, id, (chunk) =>
        caller.page.send({ type: 'net.chunk', id: id as string, chunk }),
      )
    },
  }

  return {
    handlers,
    pageClosed(pageId) {
      deps.clipboardWatch.unwatch(pageId)
      deps.net.forget(pageId)
    },
  }
}
