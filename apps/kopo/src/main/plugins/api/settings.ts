// Values of the settings a plugin declares in its manifest. The Hub sets them;
// plugins only read them. Stored in userData/plugin-data/<id>/settings.json.

import type { SettingValue } from '@kopo/plugin-api/api'
import type { PluginManifest, SettingContribution } from '@kopo/plugin-api/manifest'
import { invalid } from './errors'
import type { JsonFile } from '../../json-file'

export type ValueSetting = Exclude<SettingContribution, { type: 'secret' }>

// The value when the user never set one: the manifest's default, or false,
// "", min (or 0), the first option.
export function defaultValue(setting: ValueSetting): SettingValue {
  switch (setting.type) {
    case 'boolean':
      return setting.default ?? false
    case 'string':
      return setting.default ?? ''
    case 'number':
      return setting.default ?? setting.min ?? Math.min(0, setting.max ?? 0)
    case 'select':
      return setting.default ?? setting.options[0]?.value ?? ''
  }
}

export function acceptsValue(setting: ValueSetting, value: unknown): value is SettingValue {
  switch (setting.type) {
    case 'boolean':
      return typeof value === 'boolean'
    case 'string':
      return typeof value === 'string' && value.length <= 10000
    case 'number':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        (setting.min === undefined || value >= setting.min) &&
        (setting.max === undefined || value <= setting.max)
      )
    case 'select':
      return setting.options.some((option) => option.value === value)
  }
}

// A stored value that no longer fits the manifest (after an update, say)
// counts as not set.
export function settingValue(setting: ValueSetting, stored: unknown): SettingValue {
  return acceptsValue(setting, stored) ? stored : defaultValue(setting)
}

function findSetting(manifest: PluginManifest, key: unknown): ValueSetting {
  const setting = manifest.contributes.settings.find((item) => item.key === key)
  if (!setting) throw invalid(`There is no setting "${String(key)}" in the manifest.`)
  if (setting.type === 'secret') {
    throw invalid(`"${setting.key}" is a secret setting: read it with kopo.secrets.get.`)
  }
  return setting
}

export interface SettingsStore {
  get(manifest: PluginManifest, key: unknown): Promise<SettingValue>
  // For the Hub. Returns the value that was stored.
  set(manifest: PluginManifest, key: string, value: unknown): Promise<SettingValue>
  // Drops what is kept in memory for a removed plugin.
  forget(id: string): void
}

export function createSettingsStore(fileFor: (id: string) => JsonFile): SettingsStore {
  const cache = new Map<string, Promise<Record<string, unknown>>>()

  function values(id: string): Promise<Record<string, unknown>> {
    let loaded = cache.get(id)
    if (!loaded) {
      loaded = fileFor(id)
        .read()
        .then((stored) =>
          typeof stored === 'object' && stored !== null && !Array.isArray(stored)
            ? { ...(stored as Record<string, unknown>) }
            : {},
        )
      cache.set(id, loaded)
    }
    return loaded
  }

  return {
    async get(manifest, key) {
      const setting = findSetting(manifest, key)
      const stored = await values(manifest.id)
      return settingValue(
        setting,
        Object.hasOwn(stored, setting.key) ? stored[setting.key] : undefined,
      )
    },
    async set(manifest, key, value) {
      const setting = findSetting(manifest, key)
      if (!acceptsValue(setting, value)) throw invalid(`Not a valid value for "${key}".`)
      const stored = await values(manifest.id)
      stored[setting.key] = value
      await fileFor(manifest.id).write(stored)
      return value
    },
    forget(id) {
      cache.delete(id)
    },
  }
}
