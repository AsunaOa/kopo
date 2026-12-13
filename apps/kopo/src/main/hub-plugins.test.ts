import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { describe, expect, it, vi } from 'vitest'
import { createHubPlugins, parsePluginCommand } from './hub-plugins'
import { ApiError } from './plugins/api/errors'
import type { PluginHost, PluginInfo } from './plugins/host'

vi.mock('./plugins/install', () => ({
  installPlugin: vi.fn(),
  removePluginFolder: vi.fn(() => Promise.resolve()),
}))

const manifest = (id: string, permissions: string[] = []): PluginManifest =>
  ({
    id,
    name: id,
    version: '1.0.0',
    kopoApi: '^1',
    main: 'main.js',
    activation: [],
    permissions,
    contributes: {
      actions: [{ id: 'go', title: 'Go', icon: 'go.svg', kind: 'instant' }],
      settings: [
        { key: 'name', type: 'string', label: 'Name', default: '' },
        { key: 'count', type: 'number', label: 'Count', default: 3, min: 1, max: 10 },
        { key: 'apiKey', type: 'secret', label: 'API key' },
      ],
      tools: [],
      skins: [],
    },
  }) as PluginManifest

function setUp() {
  const infos: PluginInfo[] = [
    {
      id: 'kopo.hello',
      dir: '/builtin/hello',
      builtIn: true,
      enabled: true,
      granted: [],
      running: false,
      manifest: manifest('kopo.hello'),
    },
    {
      id: 'dev.example.clip',
      dir: '/data/plugins/dev.example.clip',
      builtIn: false,
      enabled: false,
      granted: [],
      running: false,
      manifest: manifest('dev.example.clip', ['clipboard.read', 'notifications']),
    },
  ]
  const host = {
    list: () => infos,
    problems: () => [],
    icons: () => Promise.resolve({ go: 'data:image/svg+xml;base64,' }),
    settingValues: () => Promise.resolve({ name: 'Asuna', count: 3 }),
    setSetting: vi.fn(() => Promise.resolve()),
    pinned: () => ['kopo.hello/go', 'gone/go'],
    setAccess: vi.fn((id: string, enabled: boolean, granted: string[]) => {
      const info = infos.find((i) => i.id === id)!
      info.enabled = enabled
      info.granted = [...granted]
      return Promise.resolve()
    }),
    setPinned: vi.fn(() => Promise.resolve()),
    forget: vi.fn(() => Promise.resolve()),
    add: vi.fn(),
    dropProblem: vi.fn(),
  } as unknown as PluginHost
  const forgetData = vi.fn(() => Promise.resolve())
  const saved = new Map<string, string>()
  let secureStorage = true
  const secrets = {
    has: (id: string, key: unknown) => Promise.resolve(saved.has(`${id}/${String(key)}`)),
    set: vi.fn((id: string, key: unknown, value: unknown) => {
      if (!secureStorage) return Promise.reject(new ApiError('failed', 'no secure storage'))
      saved.set(`${id}/${String(key)}`, String(value))
      return Promise.resolve()
    }),
    remove: vi.fn((id: string, key: unknown) => {
      saved.delete(`${id}/${String(key)}`)
      return Promise.resolve()
    }),
  }
  const onChanged = vi.fn()
  const side = createHubPlugins({
    host,
    pluginsDir: '/data/plugins',
    pickFolder: () => Promise.resolve(undefined),
    forgetData,
    secrets,
    onChanged,
  })
  const noSecureStorage = () => {
    secureStorage = false
  }
  return { side, host, infos, forgetData, saved, noSecureStorage, onChanged }
}

describe('parsePluginCommand', () => {
  it('reads each command', () => {
    expect(parsePluginCommand({ type: 'enable', id: 'a.b', granted: ['notifications'] })).toEqual({
      type: 'enable',
      id: 'a.b',
      granted: ['notifications'],
    })
    expect(parsePluginCommand({ type: 'install', extra: 1 })).toEqual({ type: 'install' })
    expect(parsePluginCommand({ type: 'pin', keys: [] })).toEqual({ type: 'pin', keys: [] })
  })

  it('refuses anything else', () => {
    for (const raw of [
      null,
      'install',
      { type: 'nope' },
      { type: 'enable', id: 'a.b' },
      { type: 'enable', id: 'a.b', granted: [3] },
      { type: 'remove', id: '' },
      { type: 'grant', id: 'a.b', permission: 'notifications', granted: 'yes' },
      { type: 'pin', keys: 'a/b' },
      { type: 'removeFolder', folder: 'x'.repeat(500) },
    ]) {
      expect(parsePluginCommand(raw)).toBeUndefined()
    }
  })
})

describe('createHubPlugins', () => {
  it('lists plugins with their permissions and only live pins', async () => {
    const { side } = setUp()
    const view = await side.view()
    expect(view.plugins.map((p) => p.id)).toEqual(['kopo.hello', 'dev.example.clip'])
    expect(view.plugins[1]?.permissions).toEqual([
      { name: 'clipboard.read', granted: false },
      { name: 'notifications', granted: false },
    ])
    expect(view.pinned).toEqual(['kopo.hello/go'])
  })

  it('enables with the accepted permissions only', async () => {
    const { side, host } = setUp()
    expect(
      await side.run({ type: 'enable', id: 'dev.example.clip', granted: ['notifications'] }),
    ).toEqual({ ok: true })
    expect(host.setAccess).toHaveBeenCalledWith('dev.example.clip', true, ['notifications'])
    expect(
      await side.run({ type: 'enable', id: 'dev.example.clip', granted: ['network:evil.example'] }),
    ).toEqual({ ok: false, reason: 'invalid' })
    expect(await side.run({ type: 'enable', id: 'dev.nope', granted: [] })).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('grants and revokes one declared permission, keeping the rest', async () => {
    const { side, infos } = setUp()
    await side.run({ type: 'enable', id: 'dev.example.clip', granted: ['notifications'] })
    await side.run({
      type: 'grant',
      id: 'dev.example.clip',
      permission: 'clipboard.read',
      granted: true,
    })
    expect(infos[1]?.granted).toEqual(['clipboard.read', 'notifications'])
    await side.run({
      type: 'grant',
      id: 'dev.example.clip',
      permission: 'notifications',
      granted: false,
    })
    expect(infos[1]?.granted).toEqual(['clipboard.read'])
    expect(infos[1]?.enabled).toBe(true)
    expect(
      await side.run({
        type: 'grant',
        id: 'kopo.hello',
        permission: 'notifications',
        granted: true,
      }),
    ).toEqual({ ok: false, reason: 'invalid' })
  })

  it('removes installed plugins with their data, never built-in ones', async () => {
    const { side, host, forgetData } = setUp()
    expect(await side.run({ type: 'remove', id: 'kopo.hello' })).toEqual({
      ok: false,
      reason: 'invalid',
    })
    expect(await side.run({ type: 'remove', id: 'dev.example.clip' })).toEqual({ ok: true })
    expect(host.forget).toHaveBeenCalledWith('dev.example.clip')
    expect(forgetData).toHaveBeenCalledWith('dev.example.clip')
  })

  it('pins only actions of enabled plugins', async () => {
    const { side, host } = setUp()
    expect(await side.run({ type: 'pin', keys: ['kopo.hello/go'] })).toEqual({ ok: true })
    expect(host.setPinned).toHaveBeenCalledWith(['kopo.hello/go'])
    expect(await side.run({ type: 'pin', keys: ['dev.example.clip/go'] })).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('reports a cancelled folder choice', async () => {
    const { side } = setUp()
    expect(await side.run({ type: 'install' })).toEqual({ ok: false, reason: 'cancelled' })
  })

  it('shows setting values and defaults, and only whether a secret is saved', async () => {
    const { side, saved } = setUp()
    saved.set('kopo.hello/apiKey', 'sk-secret')
    const view = await side.view()
    const settings = view.plugins[0]?.settings
    expect(settings?.[0]).toMatchObject({ value: 'Asuna', defaultValue: '' })
    expect(settings?.[1]).toMatchObject({ value: 3, defaultValue: 3 })
    expect(settings?.[2]).toEqual({
      definition: { key: 'apiKey', type: 'secret', label: 'API key' },
      saved: true,
    })
    expect(JSON.stringify(view)).not.toContain('sk-secret')
  })

  it('sets a setting only with a value the manifest accepts', async () => {
    const { side, host, onChanged } = setUp()
    expect(await side.run({ type: 'setting', id: 'kopo.hello', key: 'count', value: 5 })).toEqual({
      ok: true,
    })
    expect(host.setSetting).toHaveBeenCalledWith('kopo.hello', 'count', 5)
    expect(onChanged).toHaveBeenCalled()
    for (const command of [
      { type: 'setting', id: 'kopo.hello', key: 'count', value: 50 },
      { type: 'setting', id: 'kopo.hello', key: 'count', value: '5' },
      { type: 'setting', id: 'kopo.hello', key: 'apiKey', value: 'x' },
      { type: 'setting', id: 'kopo.hello', key: 'nope', value: 'x' },
      { type: 'setting', id: 'dev.nope', key: 'name', value: 'x' },
    ]) {
      expect(await side.run(command), JSON.stringify(command)).toEqual({
        ok: false,
        reason: 'invalid',
      })
    }
  })

  it('saves and forgets secrets, and says when secure storage is missing', async () => {
    const { side, saved, noSecureStorage } = setUp()
    const set = (value: string | null) =>
      side.run({ type: 'secret', id: 'kopo.hello', key: 'apiKey', value })
    expect(await set('sk-1')).toEqual({ ok: true })
    expect(saved.get('kopo.hello/apiKey')).toBe('sk-1')
    expect(await set(null)).toEqual({ ok: true })
    expect(saved.has('kopo.hello/apiKey')).toBe(false)
    expect(await side.run({ type: 'secret', id: 'kopo.hello', key: 'name', value: 'x' })).toEqual({
      ok: false,
      reason: 'invalid',
    })
    noSecureStorage()
    expect(await set('sk-2')).toEqual({ ok: false, reason: 'noSecureStorage' })
  })
})
