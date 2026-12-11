// What the user decided about each plugin: enabled or not, and which of its
// declared permissions they accepted. Kept in userData/plugin-state.json. The
// Hub writes it (4.2); until then it is only read.

import type { Permission, PluginManifest } from '@kopo/plugin-api/manifest'

export interface StoredPlugin {
  enabled: boolean
  granted: string[]
}

export interface PluginState {
  schemaVersion: 1
  plugins: Record<string, StoredPlugin>
}

export const emptyPluginState: PluginState = { schemaVersion: 1, plugins: {} }

// A broken or unknown file counts as empty: plugins then fall back to their
// defaults (built-ins on, others off), which is the safe side.
export function parsePluginState(input: unknown): PluginState {
  if (typeof input !== 'object' || input === null) return emptyPluginState
  const { schemaVersion, plugins } = input as Record<string, unknown>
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
  return { schemaVersion: 1, plugins: result }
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
