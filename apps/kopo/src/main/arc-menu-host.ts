// The main process side of the arc menu. The menu itself lives in the
// companion renderer; this keeps Kopo still while it is open, and closes it on
// Escape or on a click elsewhere, which the renderer cannot see: its window
// never takes the keyboard focus and lets clicks through outside its shapes.

import { globalShortcut } from 'electron'
import type { Companion } from './companion-window'
import type { CoreBus } from './core-events'
import type { KopoDriver } from './kopo-driver'

export interface ArcMenuHost {
  setOpen(open: boolean): void
  stop(): void
}

const escape = 'Escape'

export function createArcMenuHost(
  companion: Companion,
  bus: CoreBus,
  driver: KopoDriver,
): ArcMenuHost {
  let open = false

  function setOpen(next: boolean): void {
    if (next === open) return
    open = next
    driver.setMenuOpen(open)
    // Escape is only taken from the other apps while the menu is open.
    if (open) {
      if (!globalShortcut.register(escape, () => companion.closeMenu('escape'))) {
        console.warn('Could not take the Escape key while the arc menu is open.')
      }
    } else if (globalShortcut.isRegistered(escape)) {
      globalShortcut.unregister(escape)
    }
  }

  const offPress = bus.on('mouse.pressed', () => {
    // A press over Kopo or an icon is the renderer's business.
    if (open && !companion.isInteractive()) companion.closeMenu('outside')
  })
  // A reloaded renderer starts with the menu closed.
  companion.window.webContents.on('did-finish-load', () => setOpen(false))

  return {
    setOpen,
    stop() {
      offPress()
      setOpen(false)
    },
  }
}
