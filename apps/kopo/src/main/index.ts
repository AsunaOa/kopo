import { app, Menu, type Tray } from 'electron'
import { createTranslator, resolveLocale, type Translate } from '../shared/i18n'
import { createCompanion, type Companion } from './companion-window'
import { createTray } from './tray'

let companion: Companion | undefined
// Kept here so the tray icon is not garbage collected.
let tray: Tray | undefined

function showCompanionMenu(t: Translate): void {
  if (!companion) return
  const current = companion
  Menu.buildFromTemplate([
    {
      label: current.isSleeping() ? t('menu.wake') : t('menu.sleep'),
      click: () => current.setSleeping(!current.isSleeping()),
    },
    { type: 'separator' },
    { label: t('menu.quit'), click: () => app.quit() },
  ]).popup({ window: current.window })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Launching Kopo again brings the running one back instead of starting a second.
  app.on('second-instance', () => companion?.show())

  void app.whenReady().then(() => {
    const t = createTranslator(resolveLocale(app.getLocale()))
    companion = createCompanion({ onContextMenu: () => showCompanionMenu(t) })
    tray = createTray(companion, t, () => app.quit())
  })

  // Remove the icon right away so Windows does not leave a ghost in the tray.
  app.on('before-quit', () => tray?.destroy())
  app.on('window-all-closed', () => app.quit())
}
