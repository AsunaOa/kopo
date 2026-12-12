import { Menu, Tray } from 'electron'
import type { Translate } from '../shared/i18n'
import type { Companion } from './companion-window'
import { logoImage } from './logo-image'

export interface KopoTray {
  // Rebuilds the texts in another language.
  setTranslator(t: Translate): void
  destroy(): void
}

export interface TrayActions {
  openHub(): void
  quit(): void
}

export function createTray(
  companion: Companion,
  initial: Translate,
  actions: TrayActions,
): KopoTray {
  const tray = new Tray(logoImage(16))
  let t = initial

  function toggle(): void {
    if (companion.isVisible()) companion.hide()
    else companion.show()
    refreshMenu()
  }

  function refreshMenu(): void {
    if (tray.isDestroyed()) return
    tray.setToolTip(t('app.name'))
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: t('menu.openHub'), click: actions.openHub },
        { label: companion.isVisible() ? t('tray.hide') : t('tray.show'), click: toggle },
        { type: 'separator' },
        { label: t('menu.quit'), click: actions.quit },
      ]),
    )
  }

  tray.on('click', toggle)
  companion.window.on('show', refreshMenu)
  companion.window.on('hide', refreshMenu)
  refreshMenu()
  return {
    setTranslator(next) {
      t = next
      refreshMenu()
    },
    destroy: () => tray.destroy(),
  }
}
