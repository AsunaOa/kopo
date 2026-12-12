import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { describe, expect, it, vi } from 'vitest'
import { createHubPlugins, parsePluginCommand } from './hub-plugins'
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
      settings: [],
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
  const side = createHubPlugins({
    host,
    pluginsDir: '/data/plugins',
    pickFolder: () => Promise.resolve(undefined),
    forgetData,
  })
  return { side, host, infos, forgetData }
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
})
