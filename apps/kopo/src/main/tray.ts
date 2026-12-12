import { Menu, nativeImage, Tray, type NativeImage } from 'electron'
import type { Translate } from '../shared/i18n'
import { circleBitmap } from './circle-bitmap'
import type { Companion } from './companion-window'

const iconColor = { r: 126, g: 206, b: 190 }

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
  const tray = new Tray(trayIcon())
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

// A plain circle drawn in code, at 1x and 2x, until Kopo has a real icon.
function trayIcon(): NativeImage {
  const image = nativeImage.createFromBitmap(circleBitmap(16, iconColor), {
    width: 16,
    height: 16,
    scaleFactor: 1,
  })
  image.addRepresentation({
    buffer: circleBitmap(32, iconColor),
    width: 32,
    height: 32,
    scaleFactor: 2,
  })
  return image
}
