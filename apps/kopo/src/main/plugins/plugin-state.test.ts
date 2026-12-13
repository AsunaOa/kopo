import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { describe, expect, it } from 'vitest'
import {
  acceptedPermissions,
  emptyPluginState,
  parsePluginState,
  pluginAccess,
  withAccess,
  withoutPlugin,
} from './plugin-state'

const manifest: PluginManifest = {
  id: 'dev.example.timer',
  name: 'Timer',
  version: '1.0.0',
  kopoApi: '^1',
  main: 'main.js',
  activation: [],
  permissions: ['notifications', 'clipboard.read'],
  contributes: { actions: [], settings: [], tools: [], skins: [] },
}

describe('parsePluginState', () => {
  it('reads a valid file', () => {
    const state = {
      schemaVersion: 1,
      plugins: { 'dev.example.timer': { enabled: true, granted: ['notifications'] } },
    }
    expect(parsePluginState(state)).toEqual({ ...state, pinned: [] })
    const pinned = { ...state, pinned: ['dev.example.timer/start'] }
    expect(parsePluginState(pinned)).toEqual(pinned)
  })

  it('keeps only distinct string pins, at most six', () => {
    const state = parsePluginState({
      schemaVersion: 1,
      plugins: {},
      pinned: ['a/1', 'a/1', 3, 'b/1', 'c/1', 'd/1', 'e/1', 'f/1', 'g/1'],
    })
    expect(state.pinned).toEqual(['a/1', 'b/1', 'c/1', 'd/1', 'e/1', 'f/1'])
    expect(parsePluginState({ schemaVersion: 1, plugins: {}, pinned: 'a/1' }).pinned).toEqual([])
  })

  it('treats anything broken as empty', () => {
    for (const input of [
      null,
      'x',
      [],
      {},
      { schemaVersion: 2, plugins: {} },
      { schemaVersion: 1 },
    ]) {
      expect(parsePluginState(input)).toEqual(emptyPluginState)
    }
  })

  it('skips broken entries and non-string permissions', () => {
    const state = parsePluginState({
      schemaVersion: 1,
      plugins: {
        a: { enabled: 'yes', granted: [] },
        b: { enabled: true },
        c: { enabled: false, granted: ['notifications', 3, null] },
        d: null,
      },
    })
    expect(state.plugins).toEqual({ c: { enabled: false, granted: ['notifications'] } })
  })
})

describe('pluginAccess', () => {
  it('enables built-in plugins with what they declare', () => {
    const access = pluginAccess(manifest, true, undefined)
    expect(access.enabled).toBe(true)
    expect([...access.granted]).toEqual(['notifications', 'clipboard.read'])
  })

  it('keeps other plugins off with nothing until the user accepts them', () => {
    const access = pluginAccess(manifest, false, undefined)
    expect(access.enabled).toBe(false)
    expect([...access.granted]).toEqual([])
  })

  it('follows what the user stored, for built-in plugins too', () => {
    const access = pluginAccess(manifest, true, { enabled: true, granted: ['clipboard.read'] })
    expect([...access.granted]).toEqual(['clipboard.read'])
    expect(pluginAccess(manifest, true, { enabled: false, granted: [] }).enabled).toBe(false)
  })

  it('never grants more than the manifest declares', () => {
    const access = pluginAccess(manifest, false, {
      enabled: true,
      granted: ['notifications', 'clipboard.write', 'network:example.com'],
    })
    expect([...access.granted]).toEqual(['notifications'])
  })
})

describe('state changes', () => {
  it('stores a decision and forgets a removed plugin with its pins', () => {
    const state = withAccess(emptyPluginState, 'dev.example.timer', {
      enabled: true,
      granted: ['notifications'],
    })
    const pinned = { ...state, pinned: ['dev.example.timer/start', 'kopo.hello/hello'] }
    expect(withoutPlugin(pinned, 'dev.example.timer')).toEqual({
      schemaVersion: 1,
      plugins: {},
      pinned: ['kopo.hello/hello'],
    })
  })

  it('accepts only declared permissions, in the manifest order', () => {
    expect(acceptedPermissions(manifest, ['clipboard.read', 'notifications'])).toEqual([
      'notifications',
      'clipboard.read',
    ])
    expect(acceptedPermissions(manifest, [])).toEqual([])
    expect(acceptedPermissions(manifest, ['network:evil.example'])).toBeUndefined()
    expect(acceptedPermissions(manifest, 'notifications')).toBeUndefined()
    expect(acceptedPermissions(manifest, [3])).toBeUndefined()
  })
})
