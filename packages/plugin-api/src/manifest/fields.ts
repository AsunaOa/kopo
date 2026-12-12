// Small helpers the validator uses to read fields and record problems.

import type { ManifestIssue, ManifestIssueCode } from './issues'
import { checkRelativePath } from './paths'

export type Obj = Record<string, unknown>

export class Issues {
  readonly list: ManifestIssue[] = []

  add(path: string, code: ManifestIssueCode, params?: ManifestIssue['params']): void {
    this.list.push(params ? { path, code, params } : { path, code })
  }
}

export function field(path: string, key: string): string {
  return path ? `${path}.${key}` : key
}

export function index(path: string, i: number): string {
  return `${path}[${i}]`
}

export function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Reports keys that are not in `allowed`. Keys in `elsewhere` exist in the
// schema but not in this variant (a `panel` on an instant action), so they get
// "not allowed here" rather than "unknown".
export function checkKeys(
  issues: Issues,
  obj: Obj,
  path: string,
  allowed: readonly string[],
  elsewhere: readonly string[] = [],
): void {
  for (const key of Object.keys(obj)) {
    if (allowed.includes(key)) continue
    issues.add(field(path, key), elsewhere.includes(key) ? 'field.notAllowed' : 'field.unknown')
  }
}

export function has(obj: Obj, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

interface StringRules {
  required?: boolean
  max: number
}

export function readString(
  issues: Issues,
  obj: Obj,
  key: string,
  path: string,
  { required = false, max }: StringRules,
): string | undefined {
  const at = field(path, key)
  if (!has(obj, key)) {
    if (required) issues.add(at, 'field.missing')
    return undefined
  }
  const value = obj[key]
  if (typeof value !== 'string') {
    issues.add(at, 'expected.string')
    return undefined
  }
  if (value.trim() === '') {
    issues.add(at, 'string.empty')
    return undefined
  }
  if (value.length > max) {
    issues.add(at, 'string.tooLong', { max })
    return undefined
  }
  return value
}

export function readNumber(
  issues: Issues,
  obj: Obj,
  key: string,
  path: string,
): number | undefined {
  if (!has(obj, key)) return undefined
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.add(field(path, key), 'expected.number')
    return undefined
  }
  return value
}

export function readBoolean(
  issues: Issues,
  obj: Obj,
  key: string,
  path: string,
): boolean | undefined {
  if (!has(obj, key)) return undefined
  const value = obj[key]
  if (typeof value !== 'boolean') {
    issues.add(field(path, key), 'expected.boolean')
    return undefined
  }
  return value
}

// Missing means an empty list. A value that is not an array is reported and
// also read as empty, so the rest of the file is still checked.
export function readArray(issues: Issues, obj: Obj, key: string, path: string): unknown[] {
  if (!has(obj, key)) return []
  const value = obj[key]
  if (!Array.isArray(value)) {
    issues.add(field(path, key), 'expected.array')
    return []
  }
  return value
}

// Reports a value already seen in the same list.
export function checkUnique(issues: Issues, seen: Set<string>, value: string, path: string): void {
  if (seen.has(value)) issues.add(path, 'value.duplicate', { value })
  seen.add(value)
}

// A file path inside the plugin folder with one of the given extensions.
export function readPath(
  issues: Issues,
  obj: Obj,
  key: string,
  path: string,
  extensions: readonly string[],
): string | undefined {
  const value = readString(issues, obj, key, path, { required: true, max: 200 })
  if (value === undefined) return undefined
  const at = field(path, key)
  const problem = checkRelativePath(value)
  if (problem) {
    issues.add(at, problem)
    return undefined
  }
  if (!extensions.some((extension) => value.endsWith(extension))) {
    issues.add(at, 'path.extension', { expected: extensions.join(', ') })
    return undefined
  }
  return value
}

// A copy without the keys whose value is undefined, for optional fields.
export function withoutUndefined(obj: Obj): Obj {
  return Object.fromEntries(Object.entries(obj).filter(([, value]) => value !== undefined))
}

// Action ids, setting keys.
export const namePattern = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/
