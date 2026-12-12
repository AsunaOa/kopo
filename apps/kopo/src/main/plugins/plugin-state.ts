// What the user decided about each plugin: enabled or not, and which of its
// declared permissions they accepted, and the actions pinned to the front of
// the arc menu. Kept in userData/plugin-state.json, written by the Hub.

import type { Permission, PluginManifest } from '@kopo/plugin-api/manifest'
import { maxPinned } from '../../shared/pins'

export interface StoredPlugin {
  enabled: boolean
  granted: string[]
}

export interface PluginState {
  schemaVersion: 1
  plugins: Record<string, StoredPlugin>
  // Arc menu entries ("<plugin id>/<action id>") shown first, in this order.
  // Optional in the file: older files do not have it.
  pinned: string[]
}

export const emptyPluginState: PluginState = { schemaVersion: 1, plugins: {}, pinned: [] }

// A broken or unknown file counts as empty: plugins then fall back to their
// defaults (built-ins on, others off), which is the safe side.
export function parsePluginState(input: unknown): PluginState {
  if (typeof input !== 'object' || input === null) return emptyPluginState
  const { schemaVersion, plugins, pinned } = input as Record<string, unknown>
  if (schemaVersion !== 1 || typeof plugins !== 'object' || plugins === null) {
    return emptyPluginState
  }
  const result: Record<string, StoredPlugin> = {}
  for (const [id, value] of Object.entries(plugins)) {
    if (typeof value !== 'object' || value === null) continue
    const { enabled, granted } = value as Record<string, unknown>
    if (typeof enabled !== 'boolean' || !Array.isArray(granted)) continue
    result[id] = {
      enabled,
      granted: granted.filter((permission): permission is string => typeof permission === 'string'),
    }
  }
  const keys = Array.isArray(pinned)
    ? pinned.filter((key): key is string => typeof key === 'string')
    : []
  return { schemaVersion: 1, plugins: result, pinned: [...new Set(keys)].slice(0, maxPinned) }
}

// The state with the user's decision for one plugin.
export function withAccess(state: PluginState, id: string, stored: StoredPlugin): PluginState {
  return { ...state, plugins: { ...state.plugins, [id]: stored } }
}

// The state without a removed plugin and its pinned actions.
export function withoutPlugin(state: PluginState, id: string): PluginState {
  const plugins = { ...state.plugins }
  delete plugins[id]
  return { ...state, plugins, pinned: state.pinned.filter((key) => !key.startsWith(`${id}/`)) }
}

// The permissions to grant when the user accepts `requested` in the Hub, or
// undefined when it asks for one the manifest does not declare.
export function acceptedPermissions(
  manifest: PluginManifest,
  requested: unknown,
): Permission[] | undefined {
  if (!Array.isArray(requested)) return undefined
  const declared: readonly string[] = manifest.permissions
  if (
    !requested.every(
      (permission) => typeof permission === 'string' && declared.includes(permission),
    )
  ) {
    return undefined
  }
  return manifest.permissions.filter((permission) => requested.includes(permission))
}

export interface PluginAccess {
  enabled: boolean
  // Declared in the manifest and accepted. Never more than the manifest asks.
  granted: ReadonlySet<Permission>
}

// Built-in plugins come with Kopo, so they start enabled with what they
// declare. Other plugins start disabled with nothing, until the user accepts
// them. A stored entry wins in both cases, so a revoked permission stays
// revoked.
export function pluginAccess(
  manifest: PluginManifest,
  builtIn: boolean,
  stored: StoredPlugin | undefined,
): PluginAccess {
  if (!stored) {
    return { enabled: builtIn, granted: new Set(builtIn ? manifest.permissions : []) }
  }
  const accepted = new Set(stored.granted)
  return {
    enabled: stored.enabled,
    granted: new Set(manifest.permissions.filter((permission) => accepted.has(permission))),
  }
}
