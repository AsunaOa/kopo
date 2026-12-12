// kopo.storage: JSON values by key, one file per plugin
// (userData/plugin-data/<id>/storage.json).

import type { Json } from '@kopo/plugin-api/api'
import { isJson, key as checkKey } from './args'
import { ApiError, invalid } from './errors'
import type { JsonFile } from '../../json-file'

export interface StorageLimits {
  // Size of one value once written as JSON, in characters.
  value: number
  // Size of all the plugin's values together.
  total: number
}

export const defaultStorageLimits: StorageLimits = { value: 1_000_000, total: 10_000_000 }

export interface PluginStorage {
  get(key: unknown): Promise<Json | undefined>
  set(key: unknown, value: unknown): Promise<void>
  remove(key: unknown): Promise<void>
}

export function createPluginStorage(
  file: JsonFile,
  limits: StorageLimits = defaultStorageLimits,
): PluginStorage {
  let loaded: Promise<Map<string, Json>> | undefined

  function data(): Promise<Map<string, Json>> {
    loaded ??= file.read().then((stored) => {
      const values = new Map<string, Json>()
      if (typeof stored === 'object' && stored !== null && !Array.isArray(stored)) {
        for (const [name, value] of Object.entries(stored)) {
          if (isJson(value)) values.set(name, value)
        }
      }
      return values
    })
    return loaded
  }

  function save(values: Map<string, Json>): Promise<void> {
    return file.write(Object.fromEntries(values))
  }

  return {
    async get(rawKey) {
      const name = checkKey(rawKey)
      return (await data()).get(name)
    },
    async set(rawKey, value) {
      const name = checkKey(rawKey)
      if (value === undefined) throw invalid('The value is missing. Use remove to delete a key.')
      if (!isJson(value)) throw invalid('The value must be plain JSON.')
      const size = JSON.stringify(value).length
      if (size > limits.value) throw invalid(`The value is too large (${size} characters).`)
      const values = await data()
      const previous = values.get(name)
      const total =
        JSON.stringify(Object.fromEntries(values)).length -
        (previous === undefined ? 0 : JSON.stringify(previous).length) +
        size
      if (total > limits.total) throw new ApiError('failed', 'The plugin storage is full.')
      values.set(name, value)
      await save(values)
    },
    async remove(rawKey) {
      const name = checkKey(rawKey)
      const values = await data()
      if (values.delete(name)) await save(values)
    },
  }
}
