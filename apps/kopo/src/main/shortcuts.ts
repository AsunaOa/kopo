// The two global shortcuts from the settings: one opens the arc menu, the
// other the Hub. Registration can fail when another app holds the keys
// (PowerToys Run takes Alt+Space), so each has a status the Hub shows.

import { globalShortcut } from 'electron'
import type { ShortcutStatus, ShortcutStatuses } from '../shared/hub'

export interface ShortcutActions {
  menu(): void
  hub(): void
}

export interface Shortcuts {
  // Registers these accelerators ('' for none) in place of the current ones.
  apply(menu: string, hub: string): void
  status(): ShortcutStatuses
  // While the Hub records a new shortcut, the current ones are let go so
  // the keys reach the Hub.
  suspend(suspended: boolean): void
  onStatus(listener: (statuses: ShortcutStatuses) => void): void
  stop(): void
}

type Name = keyof ShortcutActions

export function createShortcuts(actions: ShortcutActions): Shortcuts {
  const wanted: Record<Name, string> = { menu: '', hub: '' }
  const held: Record<Name, string | undefined> = { menu: undefined, hub: undefined }
  const statuses: ShortcutStatuses = { menu: 'off', hub: 'off' }
  const listeners = new Set<(statuses: ShortcutStatuses) => void>()
  let suspended = false

  function release(name: Name): void {
    const accelerator = held[name]
    if (accelerator) globalShortcut.unregister(accelerator)
    held[name] = undefined
  }

  function take(name: Name): ShortcutStatus {
    const accelerator = wanted[name]
    if (!accelerator) return 'off'
    let ok: boolean
    try {
      ok = globalShortcut.register(accelerator, () => actions[name]())
    } catch {
      ok = false
    }
    if (!ok) {
      console.warn(`Could not register ${accelerator} (${name}): another app uses it.`)
      return 'taken'
    }
    held[name] = accelerator
    return 'ok'
  }

  function refresh(): void {
    release('menu')
    release('hub')
    if (suspended) return
    const next: ShortcutStatuses = { menu: take('menu'), hub: take('hub') }
    if (next.menu === statuses.menu && next.hub === statuses.hub) return
    Object.assign(statuses, next)
    for (const listener of listeners) listener({ ...statuses })
  }

  return {
    apply(menu, hub) {
      wanted.menu = menu
      wanted.hub = hub
      refresh()
    },
    status: () => ({ ...statuses }),
    suspend(value) {
      if (value === suspended) return
      suspended = value
      refresh()
    },
    onStatus(listener) {
      listeners.add(listener)
    },
    stop() {
      listeners.clear()
      release('menu')
      release('hub')
    },
  }
}
