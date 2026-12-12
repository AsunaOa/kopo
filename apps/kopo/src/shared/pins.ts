// The actions pinned to the front of the arc menu. The first page of the
// menu shows the pinned actions, in the user's order; everything else follows
// in its usual order. Shared by the core (which orders the menu and checks
// what the Hub sends) and the Hub.

import { iconsPerPage } from './arc-menu'

// As many as fit on the first page.
export const maxPinned = iconsPerPage

// `entries` in menu order: pinned ones first (those that still exist), then
// the others as they came.
export function orderMenu<T extends { key: string }>(
  entries: readonly T[],
  pinned: readonly string[],
): T[] {
  const byKey = new Map(entries.map((entry) => [entry.key, entry]))
  const first = pinned.flatMap((key) => byKey.get(key) ?? [])
  const taken = new Set(first.map((entry) => entry.key))
  return [...first, ...entries.filter((entry) => !taken.has(entry.key))]
}

// A pinned list from the Hub, or undefined when it is not one: a list of at
// most `maxPinned` different keys, each an existing action.
export function checkPinned(value: unknown, keys: readonly string[]): string[] | undefined {
  if (!Array.isArray(value) || value.length > maxPinned) return undefined
  if (!value.every((key) => typeof key === 'string' && keys.includes(key))) return undefined
  if (new Set(value).size !== value.length) return undefined
  return [...(value as string[])]
}

// Moves a pinned key one step (-1 earlier, 1 later). Unchanged at the ends.
export function movePinned(pinned: readonly string[], key: string, step: -1 | 1): string[] {
  const from = pinned.indexOf(key)
  const to = from + step
  if (from < 0 || to < 0 || to >= pinned.length) return [...pinned]
  const next = [...pinned]
  next[from] = next[to]!
  next[to] = key
  return next
}

// Pins at the end, or unpins. Pinning past `maxPinned` does nothing.
export function togglePinned(pinned: readonly string[], key: string): string[] {
  if (pinned.includes(key)) return pinned.filter((k) => k !== key)
  return pinned.length < maxPinned ? [...pinned, key] : [...pinned]
}
