// The main process side of the arc menu. The menu itself lives in the
// companion renderer, whose window never takes the keyboard focus and lets
// clicks through outside its shapes. So this side:
// - registers the global shortcut that opens and closes the menu,
// - takes Escape while the menu is open, and the arrow keys and Enter while a
//   menu opened from the keyboard is shown, and passes them on,
// - closes the menu on a click elsewhere,
// - keeps Kopo still while the menu is open.
// None of this moves the keyboard focus away from the app the user is in.

import { globalShortcut } from 'electron'
import type { MenuKey } from '../shared/companion'
import type { Companion } from './companion-window'
import type { CoreBus } from './core-events'
import type { KopoDriver } from './kopo-driver'

export interface ArcMenuHost {
  setOpen(open: boolean, keys: boolean): void
  stop(): void
}

// Configurable from the Hub later (4.1).
export const defaultMenuShortcut = 'Alt+Space'

const escape = 'Escape'
const navigation: Record<string, MenuKey> = {
  Left: 'left',
  Right: 'right',
  Up: 'up',
  Down: 'down',
  Enter: 'enter',
}

export function createArcMenuHost(
  companion: Companion,
  bus: CoreBus,
  driver: KopoDriver,
  shortcut: string = defaultMenuShortcut,
): ArcMenuHost {
  let open = false
  let keys = false

  function take(accelerator: string, run: () => void): void {
    if (globalShortcut.isRegistered(accelerator)) return
    if (!globalShortcut.register(accelerator, run)) {
      console.warn(`Could not take ${accelerator} for the arc menu.`)
    }
  }

  function release(accelerator: string): void {
    if (globalShortcut.isRegistered(accelerator)) globalShortcut.unregister(accelerator)
  }

  function setOpen(nextOpen: boolean, nextKeys: boolean): void {
    if (nextOpen !== open) {
      open = nextOpen
      driver.setMenuOpen(open)
      // Escape is only taken from the other apps while the menu is open.
      if (open) take(escape, () => companion.closeMenu('escape'))
      else release(escape)
    }
    const wantKeys = open && nextKeys
    if (wantKeys !== keys) {
      keys = wantKeys
      for (const [accelerator, key] of Object.entries(navigation)) {
        if (keys) take(accelerator, () => companion.sendMenuKey(key))
        else release(accelerator)
      }
    }
  }

  const shortcutTaken = globalShortcut.register(shortcut, () => {
    // The menu wakes Kopo up when it opens.
    if (!open && driver.isSleeping()) driver.setSleeping(false)
    companion.sendMenuKey('toggle')
  })
  if (!shortcutTaken) {
    console.warn(`Could not register ${shortcut} to open the arc menu: another app uses it.`)
  }

  const offPress = bus.on('mouse.pressed', () => {
    // A press over Kopo or an icon is the renderer's business.
    if (open && !companion.isInteractive()) companion.closeMenu('outside')
  })
  // A reloaded renderer starts with the menu closed.
  companion.window.webContents.on('did-finish-load', () => setOpen(false, false))

  return {
    setOpen,
    stop() {
      offPress()
      setOpen(false, false)
      if (shortcutTaken) globalShortcut.unregister(shortcut)
    },
  }
}
