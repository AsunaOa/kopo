// Kopo's settings in userData/settings.json. Read once at start; each change
// from the Hub is checked, kept in memory and written (temp file, then rename).
// A broken file or one from a newer Kopo is copied to settings.json.bak
// before Kopo goes on with defaults, so nothing the user had is lost.

import { copyFile, readFile } from 'node:fs/promises'
import {
  changeSetting,
  loadSettings,
  toFile,
  type AppSettings,
  type ChangeResult,
  type LoadedSettings,
} from '../../shared/settings'
import { createJsonFile } from '../json-file'

export type SettingsListener = (settings: AppSettings, previous: AppSettings) => void

export interface SettingsFile {
  get(): AppSettings
  // How the file looked at start.
  loaded(): LoadedSettings
  // Checks and applies one change, then writes the file.
  change(key: unknown, value: unknown): Promise<ChangeResult>
  onChange(listener: SettingsListener): () => void
}

async function readRaw(path: string): Promise<{ raw: unknown; unreadable: boolean }> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return { raw: undefined, unreadable: false }
  }
  try {
    // A file saved by hand may start with a byte order mark.
    return { raw: JSON.parse(text.replace(/^\uFEFF/, '')) as unknown, unreadable: false }
  } catch {
    return { raw: undefined, unreadable: true }
  }
}

export async function openSettingsFile(path: string): Promise<SettingsFile> {
  const { raw, unreadable } = await readRaw(path)
  const loaded = loadSettings(raw, unreadable)
  if (loaded.problem === 'broken' || loaded.problem === 'newer') {
    console.warn(`settings.json could not be used (${loaded.problem}); kept as settings.json.bak.`)
    await copyFile(path, `${path}.bak`).catch(() => undefined)
  } else if (loaded.problem === 'fixed') {
    const fixed = loaded.fixedKeys.length > 0 ? loaded.fixedKeys.join(', ') : 'none'
    console.warn(`settings.json: defaults used for ${fixed}; unknown fields ignored.`)
  }

  const file = createJsonFile(path)
  const listeners = new Set<SettingsListener>()
  let settings = loaded.settings
  // Changes run one after the other, each on top of the one before.
  let queue: Promise<unknown> = Promise.resolve()

  async function apply(key: unknown, value: unknown): Promise<ChangeResult> {
    const result = changeSetting(settings, key, value)
    if (!result.ok) return result
    // Written first: a change that cannot be saved is not applied.
    await file.write(toFile(result.settings))
    const previous = settings
    settings = result.settings
    for (const listener of [...listeners]) {
      try {
        listener(settings, previous)
      } catch (error) {
        console.error('A settings listener failed:', error)
      }
    }
    return result
  }

  return {
    get: () => settings,
    loaded: () => loaded,
    change(key, value) {
      const next = queue.then(() => apply(key, value))
      queue = next.catch(() => undefined)
      return next
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
