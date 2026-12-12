import { app, Menu, type Tray } from 'electron'
import { createTranslator, resolveLocale, type Translate } from '../shared/i18n'
import { createArcMenuHost, type ArcMenuHost } from './arc-menu-host'
import { createCompanion, type Companion } from './companion-window'
import type { CoreEvents } from './core-events'
import { createEventBus } from './event-bus'
import { createInputService, type InputService } from './input'
import { createKopoDriver, type KopoDriver } from './kopo-driver'
import { startPluginSystem, type PluginSystem } from './plugin-system'
import { registerPluginScheme } from './plugins/runtime'
import { createTray } from './tray'

let companion: Companion | undefined
let driver: KopoDriver | undefined
let input: InputService | undefined
let arcMenu: ArcMenuHost | undefined
let plugins: PluginSystem | undefined
// Kept here so the tray icon is not garbage collected.
let tray: Tray | undefined

function showCompanionMenu(t: Translate): void {
  if (!companion || !driver) return
  const current = driver
  Menu.buildFromTemplate([
    {
      label: current.isSleeping() ? t('menu.wake') : t('menu.sleep'),
      click: () => current.setSleeping(!current.isSleeping()),
    },
    { type: 'separator' },
    { label: t('menu.quit'), click: () => app.quit() },
  ]).popup({ window: companion.window })
}

// In development, KOPO_USER_DATA points Kopo at another profile (to try
// plugins without touching your own). Must be set before anything reads it.
const devUserData = process.env['KOPO_USER_DATA']
if (!app.isPackaged && devUserData) app.setPath('userData', devUserData)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // Before ready: kopo-plugin:// must be known as a secure, standard scheme.
  registerPluginScheme()

  // Launching Kopo again brings the running one back instead of starting a second.
  app.on('second-instance', () => companion?.show())

  void app.whenReady().then(() => {
    const t = createTranslator(resolveLocale(app.getLocale()))
    const bus = createEventBus<CoreEvents>()
    companion = createCompanion({
      onContextMenu: () => showCompanionMenu(t),
      onDragStart: () => bus.emit('kopo.dragStarted', { at: Date.now() }),
      onDragEnd: () => bus.emit('kopo.dragEnded', { at: Date.now() }),
      onPet: () => bus.emit('kopo.petted', { at: Date.now() }),
      onSkinSize: (size) => driver?.setSize(size),
      onMenuOpen: (open, keys) => arcMenu?.setOpen(open, keys),
      onWake: () => driver?.setSleeping(false),
      onRunAction: (key) => {
        plugins?.host
          .runAction(key)
          .catch((error: unknown) => console.error(`Action ${key} failed:`, error))
      },
    })
    input = createInputService(bus, 30)
    driver = createKopoDriver({ companion, bus, input })
    arcMenu = createArcMenuHost(companion, bus, driver)
    tray = createTray(companion, t, () => app.quit())
    plugins = startPluginSystem(companion, bus, () => app.getLocale())
  })

  app.on('before-quit', () => {
    // Remove the icon right away so Windows does not leave a ghost in the tray.
    tray?.destroy()
    // Stop the keyboard hook, or its thread can keep the process alive.
    arcMenu?.stop()
    driver?.stop()
    input?.stop()
    plugins?.stop()
  })
  app.on('window-all-closed', () => app.quit())
}
