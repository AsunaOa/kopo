import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../../shared/settings'
import { openSettingsFile } from './settings-file'

let base: string
let path: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'kopo-settings-'))
  path = join(base, 'settings.json')
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(base, { recursive: true, force: true })
})

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(file, 'utf8')) as unknown

describe('openSettingsFile', () => {
  it('starts with defaults and writes nothing until a change', async () => {
    const file = await openSettingsFile(path)
    expect(file.get()).toEqual(defaultSettings)
    expect(file.loaded().problem).toBe('missing')
    expect(await readdir(base)).toEqual([])
  })

  it('writes changes with the schema version, and reads them back', async () => {
    const file = await openSettingsFile(path)
    const seen: string[] = []
    file.onChange((settings, previous) => seen.push(`${previous.language}>${settings.language}`))
    expect((await file.change('language', 'fr')).ok).toBe(true)
    expect(seen).toEqual(['system>fr'])
    expect(await readJson(path)).toEqual({ schemaVersion: 1, ...defaultSettings, language: 'fr' })
    // No temp file left behind.
    expect(await readdir(base)).toEqual(['settings.json'])

    const again = await openSettingsFile(path)
    expect(again.get().language).toBe('fr')
  })

  it('applies quick changes in order without losing one', async () => {
    const file = await openSettingsFile(path)
    await Promise.all([file.change('language', 'fr'), file.change('walks', false)])
    expect(file.get()).toMatchObject({ language: 'fr', walks: false })
    expect(await readJson(path)).toMatchObject({ language: 'fr', walks: false })
  })

  it('refuses bad changes without writing or telling listeners', async () => {
    const file = await openSettingsFile(path)
    const listener = vi.fn()
    file.onChange(listener)
    expect(await file.change('language', 'xx')).toEqual({ ok: false, reason: 'invalid' })
    expect(listener).not.toHaveBeenCalled()
    expect(await readdir(base)).toEqual([])
  })

  it('reads a file saved with a byte order mark', async () => {
    await writeFile(path, '\uFEFF' + JSON.stringify({ schemaVersion: 1, language: 'fr' }))
    const file = await openSettingsFile(path)
    expect(file.loaded().problem).toBeUndefined()
    expect(file.get().language).toBe('fr')
  })

  it('keeps a broken file as .bak and uses defaults', async () => {
    await writeFile(path, '{ not json')
    const file = await openSettingsFile(path)
    expect(file.loaded().problem).toBe('broken')
    expect(file.get()).toEqual(defaultSettings)
    expect(await readFile(`${path}.bak`, 'utf8')).toBe('{ not json')
  })

  it('keeps a file from a newer Kopo as .bak', async () => {
    await writeFile(path, JSON.stringify({ schemaVersion: 7, language: 'fr' }))
    const file = await openSettingsFile(path)
    expect(file.loaded().problem).toBe('newer')
    expect(file.get().language).toBe('system')
    expect(await readJson(`${path}.bak`)).toEqual({ schemaVersion: 7, language: 'fr' })
  })
})
