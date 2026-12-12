// Checks for the arguments plugins send. Everything from a plugin is unknown
// until checked here.

import type { Json } from '@kopo/plugin-api/api'
import { invalid } from './errors'

export function text(value: unknown, name: string, max: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw invalid(`${name} must be a string.`)
  if (!allowEmpty && value.trim() === '') throw invalid(`${name} must not be empty.`)
  if (value.length > max) throw invalid(`${name} must be at most ${max} characters.`)
  return value
}

export function optionalText(value: unknown, name: string, max: number): string | undefined {
  return value === undefined ? undefined : text(value, name, max, true)
}

export function optionalNumber(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalid(`${name} must be a number.`)
  }
  if (value < min || value > max) throw invalid(`${name} must be between ${min} and ${max}.`)
  return value
}

export function optionalObject(value: unknown, name: string): Record<string, unknown> | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw invalid(`${name} must be an object.`)
  }
  return value as Record<string, unknown>
}

// Keys used by storage and secrets.
export function key(value: unknown): string {
  return text(value, 'The key', 200)
}

// Plain JSON only: what IPC lets through also includes dates, maps, typed
// arrays and so on, which would not survive the trip to disk.
export function isJson(value: unknown, depth = 0): value is Json {
  if (depth > 64) return false
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every((item) => isJson(item, depth + 1))
  if (typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value) as unknown
  if (prototype !== Object.prototype && prototype !== null) return false
  return Object.values(value).every((item) => isJson(item, depth + 1))
}
