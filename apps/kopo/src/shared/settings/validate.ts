// Turns whatever is in settings.json into settings Kopo can use, and checks
// each change the Hub asks for. Nothing here throws: bad input gives defaults.

import { migrateSettings } from './migrate'
import {
  closeModes,
  defaultSettings,
  kopoSizes,
  languages,
  settingKeys,
  skinIds,
  type AppSettings,
  type SettingKey,
} from './schema'
import { normalizeShortcut } from './shortcut'

type Check<K extends SettingKey> = (value: unknown) => AppSettings[K] | undefined

const oneOf =
  <T extends string>(options: readonly T[]) =>
  (value: unknown): T | undefined =>
    options.includes(value as T) ? (value as T) : undefined

const boolean = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined

const shortcut = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length <= 60 ? normalizeShortcut(value) : undefined

const checks: { [K in SettingKey]: Check<K> } = {
  language: oneOf(languages),
  launchAtStartup: boolean,
  menuShortcut: shortcut,
  hubShortcut: shortcut,
  chatShortcut: shortcut,
  listenShortcut: shortcut,
  menuCloseMode: oneOf(closeModes),
  keyboardActivity: boolean,
  skin: oneOf(skinIds),
  size: oneOf(kopoSizes),
  walks: boolean,
}

export function isSettingKey(value: unknown): value is SettingKey {
  return (settingKeys as readonly unknown[]).includes(value)
}

// The value to store for `key`, or undefined when it is not allowed.
export function checkSetting<K extends SettingKey>(
  key: K,
  value: unknown,
): AppSettings[K] | undefined {
  return checks[key](value)
}

export type ChangeResult =
  | { ok: true; settings: AppSettings }
  // `invalid`: not a known setting or not an allowed value. `sameShortcut`:
  // two global shortcuts cannot be the same.
  | { ok: false; reason: 'invalid' | 'sameShortcut' }

// Applies one change from the Hub. `key` and `value` come from a renderer, so
// both are checked.
export function changeSetting(settings: AppSettings, key: unknown, value: unknown): ChangeResult {
  if (!isSettingKey(key)) return { ok: false, reason: 'invalid' }
  const checked = checkSetting(key, value)
  if (checked === undefined) return { ok: false, reason: 'invalid' }
  const next = { ...settings, [key]: checked }
  const shortcuts = [
    next.menuShortcut,
    next.hubShortcut,
    next.chatShortcut,
    next.listenShortcut,
  ].filter(Boolean)
  if (new Set(shortcuts).size !== shortcuts.length) return { ok: false, reason: 'sameShortcut' }
  return { ok: true, settings: next }
}

export interface LoadedSettings {
  settings: AppSettings
  // Why the file could not be used as it is:
  //   missing  no file (first start)
  //   broken   not JSON or not a settings object
  //   newer    written by a newer Kopo
  //   fixed    some values were wrong or unknown and were replaced by defaults
  problem?: 'missing' | 'broken' | 'newer' | 'fixed'
  // Keys whose stored value was replaced by the default.
  fixedKeys: SettingKey[]
}

// `raw` is the parsed file, or undefined when it is missing. `unreadable`
// says the file exists but is not valid JSON.
export function loadSettings(raw: unknown, unreadable = false): LoadedSettings {
  if (unreadable) return { settings: { ...defaultSettings }, problem: 'broken', fixedKeys: [] }
  if (raw === undefined)
    return { settings: { ...defaultSettings }, problem: 'missing', fixedKeys: [] }
  const migrated = migrateSettings(raw)
  if (!migrated.ok) {
    return {
      settings: { ...defaultSettings },
      problem: migrated.reason === 'newer' ? 'newer' : 'broken',
      fixedKeys: [],
    }
  }
  const settings = { ...defaultSettings }
  const fixedKeys: SettingKey[] = []
  for (const key of settingKeys) {
    if (!(key in migrated.value)) continue
    const value = checks[key](migrated.value[key])
    if (value === undefined) fixedKeys.push(key)
    else (settings as Record<SettingKey, unknown>)[key] = value
  }
  const unknown = Object.keys(migrated.value).some(
    (key) => key !== 'schemaVersion' && !isSettingKey(key),
  )
  const problem = fixedKeys.length > 0 || unknown ? 'fixed' : undefined
  return problem ? { settings, problem, fixedKeys } : { settings, fixedKeys }
}
