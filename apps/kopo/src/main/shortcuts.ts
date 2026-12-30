// The global shortcuts from the settings: the arc menu, the Hub, the chat
// with Kopo and talking to it. Registration can fail when another app holds
// the keys (PowerToys Run takes Alt+Space), so each has a status the Hub shows.

import { globalShortcut } from 'electron'
import type { ShortcutStatus, ShortcutStatuses } from '../shared/hub'

export interface ShortcutActions {
  menu(): void
  hub(): void
  chat(): void
  // Fires again and again while the keys are held.
  listen(): void
}

type Name = keyof ShortcutActions
const names: readonly Name[] = ['menu', 'hub', 'chat', 'listen']

export interface Shortcuts {
  // Registers these accelerators ('' for none) in place of the current ones.
  apply(accelerators: Record<Name, string>): void
  status(): ShortcutStatuses
  // While the Hub records a new shortcut, the current ones are let go so
  // the keys reach the Hub.
  suspend(suspended: boolean): void
  onStatus(listener: (statuses: ShortcutStatuses) => void): void
  stop(): void
}

export function createShortcuts(actions: ShortcutActions): Shortcuts {
  const wanted: Record<Name, string> = { menu: '', hub: '', chat: '', listen: '' }
  const held: Record<Name, string | undefined> = {
    menu: undefined,
    hub: undefined,
    chat: undefined,
    listen: undefined,
  }
  const statuses: ShortcutStatuses = {
    menu: 'off',
    hub: 'off',
    chat: 'off',
    listen: 'off',
  }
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
    names.forEach(release)
    if (suspended) return
    const next: ShortcutStatuses = {
      menu: take('menu'),
      hub: take('hub'),
      chat: take('chat'),
      listen: take('listen'),
    }
    if (names.every((name) => next[name] === statuses[name])) return
    Object.assign(statuses, next)
    for (const listener of listeners) listener({ ...statuses })
  }

  return {
    apply(accelerators) {
      Object.assign(wanted, accelerators)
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
      names.forEach(release)
    },
  }
}
