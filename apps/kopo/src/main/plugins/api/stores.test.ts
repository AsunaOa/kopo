import type { PluginManifest } from '@kopo/plugin-api/manifest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isJson, key, optionalNumber, text } from './args'
import { ApiError } from './errors'
import { createJsonFile, type JsonFile } from '../../json-file'
import { createSecretStore, type Cipher } from './secrets'
import { acceptsValue, createSettingsStore, defaultValue, settingValue } from './settings'
import { createPluginStorage } from './storage'

let base: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'kopo-api-'))
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

// A file kept in memory.
function memoryFile(initial?: unknown): JsonFile & { value: unknown } {
  const file = {
    value: initial,
    read: () => Promise.resolve(file.value),
    write: (value: unknown) => {
      file.value = JSON.parse(JSON.stringify(value))
      return Promise.resolve()
    },
  }
  return file
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
    return 'ok'
  } catch (error) {
    return error instanceof ApiError ? error.code : 'other'
  }
}

describe('args', () => {
  it('checks text', () => {
    expect(text('hi', 'x', 5)).toBe('hi')
    expect(() => text('', 'x', 5)).toThrow(ApiError)
    expect(text('', 'x', 5, true)).toBe('')
    expect(() => text('toolong', 'x', 5)).toThrow('at most 5')
    expect(() => text(3, 'x', 5)).toThrow('must be a string')
  })

  it('checks numbers and keys', () => {
    expect(optionalNumber(undefined, 'n', 0, 1)).toBeUndefined()
    expect(optionalNumber(0.5, 'n', 0, 1)).toBe(0.5)
    expect(() => optionalNumber(2, 'n', 0, 1)).toThrow('between')
    expect(() => optionalNumber(Number.NaN, 'n', 0, 1)).toThrow('a number')
    expect(key('notes')).toBe('notes')
    expect(() => key('k'.repeat(201))).toThrow(ApiError)
  })

  it('accepts plain JSON only', () => {
    expect(isJson({ a: [1, 'x', null, true, { b: 2 }] })).toBe(true)
    expect(isJson(Object.create(null))).toBe(true)
    for (const value of [
      undefined,
      Number.NaN,
      Infinity,
      new Date(),
      new Map(),
      () => 1,
      [undefined],
    ]) {
      expect(isJson(value), String(value)).toBe(false)
    }
    let deep: unknown = 1
    for (let i = 0; i < 70; i++) deep = [deep]
    expect(isJson(deep)).toBe(false)
  })
})

describe('createJsonFile', () => {
  it('writes atomically and reads back', async () => {
    const file = createJsonFile(join(base, 'a', 'b.json'))
    expect(await file.read()).toBeUndefined()
    await Promise.all([file.write({ n: 1 }), file.write({ n: 2 })])
    expect(await file.read()).toEqual({ n: 2 })
    expect(JSON.parse(await readFile(join(base, 'a', 'b.json'), 'utf8'))).toEqual({ n: 2 })
  })
})

describe('plugin storage', () => {
  it('gets, sets and removes JSON values, and keeps them on disk', async () => {
    const path = join(base, 'storage.json')
    const storage = createPluginStorage(createJsonFile(path))
    expect(await storage.get('notes')).toBeUndefined()
    await storage.set('notes', [{ text: 'hi' }])
    expect(await storage.get('notes')).toEqual([{ text: 'hi' }])
    const again = createPluginStorage(createJsonFile(path))
    expect(await again.get('notes')).toEqual([{ text: 'hi' }])
    await again.remove('notes')
    expect(await again.get('notes')).toBeUndefined()
  })

  it('refuses what is not JSON or too large', async () => {
    const storage = createPluginStorage(memoryFile(), { value: 20, total: 35 })
    expect(await code(storage.set('a', new Date()))).toBe('invalid')
    expect(await code(storage.set('a', undefined))).toBe('invalid')
    expect(await code(storage.set('a', 'x'.repeat(30)))).toBe('invalid')
    expect(await code(storage.set('', 1))).toBe('invalid')
    await storage.set('a', 'x'.repeat(15))
    expect(await code(storage.set('b', 'y'.repeat(15)))).toBe('failed')
    // Replacing a value counts only the new one.
    expect(await code(storage.set('a', 'z'.repeat(15)))).toBe('ok')
  })

  it('does not let keys reach the prototype', async () => {
    const storage = createPluginStorage(memoryFile())
    await storage.set('__proto__', { polluted: true })
    expect(await storage.get('__proto__')).toEqual({ polluted: true })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

const manifest: PluginManifest = {
  id: 'dev.example.timer',
  name: 'Timer',
  version: '1.0.0',
  kopoApi: '^1',
  main: 'main.js',
  activation: [],
  permissions: [],
  contributes: {
    actions: [],
    settings: [
      { key: 'minutes', type: 'number', label: 'Minutes', default: 25, min: 1, max: 240 },
      { key: 'sound', type: 'boolean', label: 'Sound' },
      { key: 'name', type: 'string', label: 'Name' },
      {
        key: 'style',
        type: 'select',
        label: 'Style',
        options: [
          { value: 'bubble', label: 'Bubble' },
          { value: 'quiet', label: 'Quiet' },
        ],
      },
      { key: 'apiKey', type: 'secret', label: 'API key' },
    ],
    tools: [],
    skins: [],
  },
}

describe('settings', () => {
  const [minutes, sound, name, style] = manifest.contributes.settings as [
    Parameters<typeof defaultValue>[0],
    Parameters<typeof defaultValue>[0],
    Parameters<typeof defaultValue>[0],
    Parameters<typeof defaultValue>[0],
  ]

  it('falls back to defaults', () => {
    expect([minutes, sound, name, style].map(defaultValue)).toEqual([25, false, '', 'bubble'])
    expect(defaultValue({ key: 'n', type: 'number', label: 'N', min: 5 })).toBe(5)
    expect(defaultValue({ key: 'n', type: 'number', label: 'N', max: -3 })).toBe(-3)
  })

  it('checks stored values against the manifest', () => {
    expect(acceptsValue(minutes, 300)).toBe(false)
    expect(acceptsValue(style, 'loud')).toBe(false)
    expect(settingValue(minutes, 30)).toBe(30)
    expect(settingValue(minutes, 'thirty')).toBe(25)
  })

  it('reads values, and the Hub sets them', async () => {
    const files = new Map<string, JsonFile>()
    const store = createSettingsStore((id) => {
      let file = files.get(id)
      if (!file) files.set(id, (file = memoryFile({ minutes: 999, sound: true })))
      return file
    })
    expect(await store.get(manifest, 'minutes')).toBe(25)
    expect(await store.get(manifest, 'sound')).toBe(true)
    expect(await store.set(manifest, 'minutes', 10)).toBe(10)
    expect(await store.get(manifest, 'minutes')).toBe(10)
    expect(await code(store.set(manifest, 'minutes', 0))).toBe('invalid')
    expect(await code(store.get(manifest, 'missing'))).toBe('invalid')
    expect(await code(store.get(manifest, 'apiKey'))).toBe('invalid')
  })
})

describe('secrets', () => {
  // Reverses the text: enough to tell plain from "encrypted".
  const cipher = (available = true): Cipher => ({
    available: () => available,
    encrypt: (plain) => Buffer.from([...plain].reverse().join('')),
    decrypt: (encrypted) => [...encrypted.toString()].reverse().join(''),
  })

  it('stores secrets encrypted, per plugin', async () => {
    const file = memoryFile()
    const secrets = createSecretStore(file, cipher())
    await secrets.set('dev.a', 'apiKey', 'sk-123')
    expect(await secrets.get('dev.a', 'apiKey')).toBe('sk-123')
    expect(await secrets.get('dev.b', 'apiKey')).toBeUndefined()
    expect(JSON.stringify(file.value)).not.toContain('sk-123')
    await secrets.remove('dev.a', 'apiKey')
    expect(await secrets.get('dev.a', 'apiKey')).toBeUndefined()
  })

  it('never writes a secret without secure storage', async () => {
    const file = memoryFile()
    const secrets = createSecretStore(file, cipher(false))
    expect(await code(secrets.set('dev.a', 'apiKey', 'sk-123'))).toBe('failed')
    expect(file.value).toBeUndefined()
  })

  it('removes every secret of one plugin only', async () => {
    const file = memoryFile()
    const secrets = createSecretStore(file, cipher())
    await secrets.set('dev.a', 'one', '1')
    await secrets.set('dev.a', 'two', '2')
    await secrets.set('dev.ab', 'one', '3')
    expect(await secrets.has('dev.a', 'one')).toBe(true)
    expect(await secrets.has('dev.a', 'nope')).toBe(false)
    await secrets.removeAll('dev.a')
    expect(await secrets.get('dev.a', 'one')).toBeUndefined()
    expect(await secrets.get('dev.a', 'two')).toBeUndefined()
    expect(await secrets.get('dev.ab', 'one')).toBe('3')
  })

  it('checks keys and values', async () => {
    const secrets = createSecretStore(memoryFile(), cipher())
    expect(await code(secrets.set('dev.a', '', 'x'))).toBe('invalid')
    expect(await code(secrets.set('dev.a', 'k', 42))).toBe('invalid')
  })
})
