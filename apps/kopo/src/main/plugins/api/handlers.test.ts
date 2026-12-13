import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { describe, expect, it, vi } from 'vitest'
import { pluginMethods, type PluginMessage } from '../../../shared/plugin-calls'
import { createClipboardWatch } from './clipboard-watch'
import { ApiError } from './errors'
import { createPluginApi, type ApiDeps, type Caller } from './handlers'
import type { NetProxy } from './net'
import type { SecretStore } from './secrets'
import type { SettingsStore } from './settings'
import type { PluginStorage } from './storage'

const manifest: PluginManifest = {
  id: 'dev.example.timer',
  name: 'Timer',
  version: '1.0.0',
  kopoApi: '^1',
  main: 'main.js',
  activation: [],
  permissions: [],
  contributes: { actions: [], settings: [], tools: [], skins: [] },
}

function setUp() {
  const sent: PluginMessage[] = []
  const caller: Caller = {
    id: manifest.id,
    manifest,
    granted: new Set(['network:api.example.com']),
    page: { id: 42, send: (message) => sent.push(message) },
  }
  const storage: PluginStorage = {
    get: vi.fn(() => Promise.resolve('value')),
    set: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
  }
  const settings: SettingsStore = {
    get: vi.fn(() => Promise.resolve(25)),
    set: vi.fn(),
    forget: vi.fn(),
  }
  const secrets: SecretStore = {
    get: vi.fn(() => Promise.resolve('sk')),
    set: vi.fn(() => Promise.resolve()),
    remove: vi.fn(() => Promise.resolve()),
    removeAll: vi.fn(() => Promise.resolve()),
    has: vi.fn(() => Promise.resolve(false)),
  }
  const net: NetProxy = {
    fetch: vi.fn(() =>
      Promise.resolve({ id: '42:1', ok: true, status: 200, statusText: '', url: '', headers: {} }),
    ),
    body: vi.fn((_owner: number, _id: unknown, onChunk?: (chunk: string) => void) => {
      onChunk?.('chunk')
      return Promise.resolve(onChunk ? undefined : 'body')
    }),
    forget: vi.fn(),
  }
  let clipboardText = 'first'
  const interval = { run: undefined as (() => void) | undefined }
  const deps = {
    say: vi.fn(),
    setExpression: vi.fn(),
    setStatus: vi.fn(),
    setActivity: vi.fn(),
    notify: vi.fn(),
    clipboard: {
      readText: vi.fn(() => Promise.resolve(clipboardText)),
      writeText: vi.fn(() => Promise.resolve()),
    },
    storageFor: vi.fn(() => storage),
    settings,
    secrets,
    clipboardWatch: createClipboardWatch({
      readText: () => Promise.resolve(clipboardText),
      timers: {
        setInterval: ((run: () => void) => {
          interval.run = run
          return 1
        }) as unknown as typeof setInterval,
        clearInterval: () => {
          interval.run = undefined
        },
      },
    }),
    net,
    locale: () => 'fr-CA',
  } satisfies ApiDeps
  const { handlers, pageClosed } = createPluginApi(deps)
  const call = (method: keyof typeof handlers, ...args: unknown[]) =>
    Promise.resolve().then(() => handlers[method]!(caller, args))
  const setClipboard = (text: string) => {
    clipboardText = text
  }
  return { deps, storage, settings, secrets, net, sent, call, pageClosed, interval, setClipboard }
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof ApiError ? error.code : 'other'
  }
}

describe('API v1 handlers', () => {
  it('has a handler for every call except the two the host answers', () => {
    const { handlers } = createPluginApi(setUp().deps)
    expect(pluginMethods.filter((method) => !handlers[method])).toEqual([
      'ui.openPanel',
      'tools.result',
    ])
  })

  it('ui.say shows a bubble, timed from the text unless asked', async () => {
    const { call, deps } = setUp()
    await call('ui.say', 'Time is up!')
    expect(deps.say).toHaveBeenLastCalledWith(expect.anything(), 'Time is up!', 2500)
    await call('ui.say', 'Hi', { durationMs: 5000 })
    expect(deps.say).toHaveBeenLastCalledWith(expect.anything(), 'Hi', 5000)
    expect(await code(call('ui.say', ''))).toBe('invalid')
    expect(await code(call('ui.say', 'x'.repeat(201)))).toBe('invalid')
    expect(await code(call('ui.say', 'Hi', { durationMs: 100 }))).toBe('invalid')
  })

  it('ui.setExpression shows a known expression for a while', async () => {
    const { call, deps } = setUp()
    await call('ui.setExpression', 'happy')
    expect(deps.setExpression).toHaveBeenLastCalledWith('happy', 2000)
    await call('ui.setExpression', 'focused', 500)
    expect(deps.setExpression).toHaveBeenLastCalledWith('focused', 500)
    expect(await code(call('ui.setExpression', 'angry'))).toBe('invalid')
    expect(await code(call('ui.setExpression', 'happy', 60000))).toBe('invalid')
  })

  it('ui.setStatus takes one short line or null', async () => {
    const { call, deps } = setUp()
    await call('ui.setStatus', '24:59')
    expect(deps.setStatus).toHaveBeenLastCalledWith(expect.anything(), '24:59')
    await call('ui.setStatus', null)
    expect(deps.setStatus).toHaveBeenLastCalledWith(expect.anything(), null)
    expect(await code(call('ui.setStatus', ''))).toBe('invalid')
    expect(await code(call('ui.setStatus', 'x'.repeat(25)))).toBe('invalid')
    expect(await code(call('ui.setStatus', 'a\nb'))).toBe('invalid')
    expect(await code(call('ui.setStatus', 5))).toBe('invalid')
  })

  it('ui.setActivity takes a known activity or null', async () => {
    const { call, deps } = setUp()
    await call('ui.setActivity', 'waiting')
    expect(deps.setActivity).toHaveBeenLastCalledWith(expect.anything(), 'waiting')
    await call('ui.setActivity', 'writing')
    expect(deps.setActivity).toHaveBeenLastCalledWith(expect.anything(), 'writing')
    await call('ui.setActivity', null)
    expect(deps.setActivity).toHaveBeenLastCalledWith(expect.anything(), null)
    expect(await code(call('ui.setActivity', 'dancing'))).toBe('invalid')
  })

  it('locale.get gives the language tag', async () => {
    const { call } = setUp()
    expect(await call('locale.get')).toBe('fr-CA')
  })

  it('storage calls go to the caller own storage', async () => {
    const { call, deps, storage } = setUp()
    expect(await call('storage.get', 'k')).toBe('value')
    await call('storage.set', 'k', { a: 1 })
    await call('storage.remove', 'k')
    expect(deps.storageFor).toHaveBeenCalledWith('dev.example.timer')
    expect(storage.set).toHaveBeenCalledWith('k', { a: 1 })
    expect(storage.remove).toHaveBeenCalledWith('k')
  })

  it('settings.get reads from the caller manifest', async () => {
    const { call, settings } = setUp()
    expect(await call('settings.get', 'minutes')).toBe(25)
    expect(settings.get).toHaveBeenCalledWith(manifest, 'minutes')
  })

  it('secrets calls are namespaced by the caller id', async () => {
    const { call, secrets } = setUp()
    expect(await call('secrets.get', 'apiKey')).toBe('sk')
    await call('secrets.set', 'apiKey', 'new')
    await call('secrets.remove', 'apiKey')
    expect(secrets.get).toHaveBeenCalledWith('dev.example.timer', 'apiKey')
    expect(secrets.set).toHaveBeenCalledWith('dev.example.timer', 'apiKey', 'new')
    expect(secrets.remove).toHaveBeenCalledWith('dev.example.timer', 'apiKey')
  })

  it('notifications.show checks title and body', async () => {
    const { call, deps } = setUp()
    await call('notifications.show', 'Timer', 'Done')
    expect(deps.notify).toHaveBeenLastCalledWith('Timer', 'Done')
    await call('notifications.show', 'Timer')
    expect(deps.notify).toHaveBeenLastCalledWith('Timer', undefined)
    expect(await code(call('notifications.show', ''))).toBe('invalid')
    expect(await code(call('notifications.show', 'T', 'b'.repeat(301)))).toBe('invalid')
  })

  it('clipboard.readText and writeText use the clipboard', async () => {
    const { call, deps } = setUp()
    expect(await call('clipboard.readText')).toBe('first')
    await call('clipboard.writeText', 'copied')
    expect(deps.clipboard.writeText).toHaveBeenCalledWith('copied')
    expect(await code(call('clipboard.writeText', 5))).toBe('invalid')
  })

  it('clipboard.watch sends changes to the page until it unwatches or closes', async () => {
    const { call, sent, interval, setClipboard, pageClosed } = setUp()
    await call('clipboard.watch')
    // The text that was there before does not count as a change.
    interval.run?.()
    await Promise.resolve()
    expect(sent).toEqual([])
    setClipboard('second')
    interval.run?.()
    await vi.waitFor(() => expect(sent).toEqual([{ type: 'clipboard.changed', text: 'second' }]))
    await call('clipboard.unwatch')
    expect(interval.run).toBeUndefined()
    await call('clipboard.watch')
    pageClosed(42)
    expect(interval.run).toBeUndefined()
  })

  it('net.fetch passes the caller page, id and permissions', async () => {
    const { call, net } = setUp()
    await call('net.fetch', 'https://api.example.com/', { method: 'GET' })
    expect(net.fetch).toHaveBeenCalledWith(
      42,
      'dev.example.timer',
      new Set(['network:api.example.com']),
      'https://api.example.com/',
      { method: 'GET' },
    )
  })

  it('net.body reads whole or streams chunks to the page', async () => {
    const { call, sent, pageClosed, net } = setUp()
    expect(await call('net.body', '42:1', 'text')).toBe('body')
    await call('net.body', '42:1', 'stream')
    expect(sent).toEqual([{ type: 'net.chunk', id: '42:1', chunk: 'chunk' }])
    expect(await code(call('net.body', '42:1', 'bytes'))).toBe('invalid')
    pageClosed(42)
    expect(net.forget).toHaveBeenCalledWith(42)
  })
})
