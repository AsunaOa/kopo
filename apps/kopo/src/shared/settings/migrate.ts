// Brings a settings file written by an older Kopo up to the current schema.
// A migration takes the object of one version and returns the object of the
// next. Version 1 is the first, so there is nothing to migrate yet: the next
// schema change adds `2: (v1) => ...` to `migrations`.

import { settingsSchemaVersion } from './schema'

export type Migration = (from: Record<string, unknown>) => Record<string, unknown>

// migrations[n] turns version n into version n + 1.
export const migrations: Readonly<Record<number, Migration>> = {}

export type MigrationResult =
  | { ok: true; value: Record<string, unknown> }
  // `newer`: written by a newer Kopo. `invalid`: not a settings object, or
  // a version this Kopo cannot read.
  | { ok: false; reason: 'newer' | 'invalid' }

export function migrateSettings(
  raw: unknown,
  target: number = settingsSchemaVersion,
  steps: Readonly<Record<number, Migration>> = migrations,
): MigrationResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid' }
  }
  let value = raw as Record<string, unknown>
  const version = value['schemaVersion']
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid' }
  }
  if (version > target) return { ok: false, reason: 'newer' }
  for (let from = version; from < target; from++) {
    const migrate = steps[from]
    if (!migrate) return { ok: false, reason: 'invalid' }
    value = { ...migrate(value), schemaVersion: from + 1 }
  }
  return { ok: true, value }
}
