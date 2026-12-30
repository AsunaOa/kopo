import { app, Menu, safeStorage } from 'electron'
import { join } from 'node:path'
import {
  assistantMenuKey,
  type CompanionPresence,
  type CompanionSettings,
  type MenuEntry,
} from '../shared/companion'
import { keyPress, type KeyPress } from '../shared/assistant/listen'
import type { HubChangeResult, HubState } from '../shared/hub'
import { createTranslator, type Translate } from '../shared/i18n'
import { appLocale, kopoScales, type AppLocale, type AppSettings } from '../shared/settings'
import { createArcMenuHost, type ArcMenuHost } from './arc-menu-host'
import { createAssistant, type Assistant } from './assistant'
import { assistantMenuEntry } from './assistant/menu-entry'
import { createCompanion, type Companion } from './companion-window'
import type { CoreEvents } from './core-events'
import { createEventBus } from './event-bus'
import { createHubPlugins, type HubPluginsSide } from './hub-plugins'
import { createHubWindow, type HubWindow } from './hub-window'
import { createInputService, type InputService } from './input'
import { createKopoDriver, type KopoDriver } from './kopo-driver'
import { applyLaunchAtStartup, launchAtStartupAvailable } from './launch-at-startup'
import { placeBesideKopo, startPluginSystem, type PluginSystem } from './plugin-system'
import { registerPluginScheme } from './plugins/runtime'
import { openSettingsFile } from './settings/settings-file'
import { createShortcuts, type Shortcuts } from './shortcuts'
import { createTray, type KopoTray } from './tray'

let companion: Companion | undefined
let driver: KopoDriver | undefined
// Kopo stays put while a plugin keeps it busy or a panel is open next to it.
let pluginPresence: Pick<CompanionPresence, 'status' | 'activity'> = {
  status: null,
  activity: null,
}
let panelOpen = false
let chatOpen = false
let thinking = false
// The microphone is open.
let listening = false
// Kopo's voice is heard.
let talking = false
let pluginEntries: MenuEntry[] = []
let input: InputService | undefined
let arcMenu: ArcMenuHost | undefined
let plugins: PluginSystem | undefined
let shortcuts: Shortcuts | undefined
let hub: HubWindow | undefined
let hubPlugins: HubPluginsSide | undefined
let assistant: Assistant | undefined
// Kept here so the tray icon is not garbage collected.
let tray: KopoTray | undefined

function showCompanionMenu(t: Translate): void {
  if (!companion || !driver) return
  const current = driver
  Menu.buildFromTemplate([
    { label: t('menu.openHub'), click: () => hub?.open() },
    {
      label: current.isSleeping() ? t('menu.wake') : t('menu.sleep'),
      click: () => current.setSleeping(!current.isSleeping()),
    },
    { type: 'separator' },
    { label: t('menu.quit'), click: () => app.quit() },
  ]).popup({ window: companion.window })
}

// Kopo stays put while a plugin keeps it busy, a panel or the chat is open,
// or it listens or thinks. Those two show over a plugin's activity.
function showPresence(): void {
  const activity = listening ? 'listening' : thinking ? 'thinking' : pluginPresence.activity
  companion?.showPresence({ status: pluginPresence.status, activity, talking })
  driver?.setBusy(activity !== null || panelOpen || chatOpen)
}

// The chat with Kopo comes first in the arc menu while the assistant is on.
function showMenu(t: Translate): void {
  const entries = assistant?.enabled()
    ? [assistantMenuEntry(t('assistant.menu')), ...pluginEntries]
    : pluginEntries
  companion?.showMenuEntries(entries)
}

function companionSettings(settings: AppSettings, locale: AppLocale): CompanionSettings {
  return {
    locale: locale.ui,
    skin: settings.skin,
    scale: kopoScales[settings.size],
    closeMode: settings.menuCloseMode,
    listens: assistant?.listens() ?? false,
  }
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

  // Launching Kopo again brings the running one back, with the Hub, instead
  // of starting a second.
  app.on('second-instance', () => {
    companion?.show()
    hub?.open()
  })

  void app.whenReady().then(async () => {
    const settingsFile = await openSettingsFile(join(app.getPath('userData'), 'settings.json'))
    let settings = settingsFile.get()
    let locale = appLocale(settings.language, app.getLocale())
    let t = createTranslator(locale.ui)

    const bus = createEventBus<CoreEvents>()
    companion = createCompanion({
      onContextMenu: () => showCompanionMenu(t),
      onDragStart: () => bus.emit('kopo.dragStarted', { at: Date.now() }),
      onDragEnd: () => bus.emit('kopo.dragEnded', { at: Date.now() }),
      onPet: () => bus.emit('kopo.petted', { at: Date.now() }),
      onHold(step) {
        if (step === 'start') driver?.setSleeping(false)
        const type = ({ start: 'press', end: 'release', cancel: 'cancel' } as const)[step]
        assistant?.talk(type, 'kopo')
      },
      onSkinSize: (size) => driver?.setSize(size),
      onMenuOpen: (open, keys) => arcMenu?.setOpen(open, keys),
      onWake: () => driver?.setSleeping(false),
      onRunAction: (key) => {
        if (key === assistantMenuKey) {
          assistant?.toggleChat()
          return
        }
        plugins?.host
          .runAction(key)
          .catch((error: unknown) => console.error(`Action ${key} failed:`, error))
      },
    })
    const kopo = companion
    kopo.showSettings(companionSettings(settings, locale))
    input = createInputService(bus, 30, settings.keyboardActivity)
    driver = createKopoDriver({ companion, bus, input })
    driver.setWalks(settings.walks)
    arcMenu = createArcMenuHost(companion, bus, driver)

    const hubState = (): HubState => ({
      settings,
      locale: locale.ui,
      shortcuts: shortcuts?.status() ?? {
        menu: 'off',
        hub: 'off',
        chat: 'off',
        listen: 'off',
      },
      launchAtStartupAvailable: launchAtStartupAvailable(),
      activityHookAvailable: input?.activityHookAvailable() ?? false,
      version: app.getVersion(),
    })
    hub = createHubWindow({
      state: hubState,
      async change(key, value): Promise<HubChangeResult> {
        try {
          const result = await settingsFile.change(key, value)
          return result.ok ? { ok: true } : result
        } catch (error) {
          console.error('Could not save settings.json:', error)
          return { ok: false, reason: 'failed' }
        }
      },
      onCapture: (capturing) => shortcuts?.suspend(capturing),
      title: () => t('hub.title'),
      plugins: () => hubPlugins,
      assistant: () => assistant,
    })
    let listenKey: KeyPress | undefined
    shortcuts = createShortcuts({
      menu: () => arcMenu?.toggle(),
      hub: () => hub?.open(),
      chat: () => assistant?.toggleChat(),
      listen() {
        const press = keyPress(listenKey, Date.now())
        listenKey = press.last
        if (!press.pressed) return
        driver?.setSleeping(false)
        assistant?.talk('press', 'key')
      },
    })
    // The assistant's shortcuts are only taken while it can use them.
    const applyShortcuts = (): void =>
      shortcuts?.apply({
        menu: settings.menuShortcut,
        hub: settings.hubShortcut,
        chat: assistant?.enabled() ? settings.chatShortcut : '',
        listen: assistant?.listens() ? settings.listenShortcut : '',
      })
    applyShortcuts()
    shortcuts.onStatus(() => hub?.refresh())

    tray = createTray(companion, t, { openHub: () => hub?.open(), quit: () => app.quit() })
    plugins = startPluginSystem(
      companion,
      bus,
      () => locale.plugins,
      () => hub?.pluginsChanged(),
      (presence) => {
        pluginPresence = presence
        showPresence()
      },
      (open) => {
        panelOpen = open
        // One bubble beside Kopo at a time.
        if (open) assistant?.closeChat()
        showPresence()
      },
      (entries) => {
        pluginEntries = entries
        showMenu(t)
      },
    )
    const system = plugins
    assistant = createAssistant({
      userData: app.getPath('userData'),
      secrets: system.secrets,
      secureStorage: () => safeStorage.isEncryptionAvailable(),
      locale: () => locale.ui,
      place: (size) => placeBesideKopo(kopo, size),
      onChatOpen(open) {
        chatOpen = open
        if (open) system.host.openPanelOf()?.page.close()
        showPresence()
      },
      onThinking(value) {
        thinking = value
        showPresence()
      },
      onTalking(value) {
        talking = value
        showPresence()
      },
      onListening(value) {
        listening = value
        showPresence()
      },
      onAvailable() {
        showMenu(t)
        applyShortcuts()
        companion?.showSettings(companionSettings(settings, locale))
      },
      onChanged: () => hub?.assistantChanged(),
      openHub: () => hub?.open('ai'),
      tools: () => system.host.tools(),
      callTool: (pluginId, toolId, input) => system.host.callTool(pluginId, toolId, input),
    })
    assistant
      .start()
      .catch((error: unknown) => console.error('The assistant did not start:', error))
    hubPlugins = createHubPlugins({
      host: system.host,
      pluginsDir: system.pluginsDir,
      pickFolder: () => hub?.pickFolder(t('plugins.installTitle')) ?? Promise.resolve(undefined),
      forgetData: (id) => system.forgetData(id),
      secrets: system.secrets,
      onChanged: () => hub?.pluginsChanged(),
    })

    // Every setting applies right away.
    settingsFile.onChange((next, previous) => {
      settings = next
      const nextLocale = appLocale(next.language, app.getLocale())
      if (nextLocale.ui !== locale.ui) {
        t = createTranslator(nextLocale.ui)
        tray?.setTranslator(t)
        showMenu(t)
      }
      if (nextLocale.plugins !== locale.plugins) plugins?.host.localeChanged(nextLocale.plugins)
      locale = nextLocale
      companion?.showSettings(companionSettings(next, locale))
      if (
        next.menuShortcut !== previous.menuShortcut ||
        next.hubShortcut !== previous.hubShortcut ||
        next.chatShortcut !== previous.chatShortcut ||
        next.listenShortcut !== previous.listenShortcut
      ) {
        applyShortcuts()
      }
      if (next.keyboardActivity !== previous.keyboardActivity) {
        input?.setActivityHook(next.keyboardActivity)
      }
      if (next.walks !== previous.walks) driver?.setWalks(next.walks)
      if (next.launchAtStartup !== previous.launchAtStartup) {
        applyLaunchAtStartup(next.launchAtStartup)
      }
      hub?.refresh()
    })
  })

  app.on('before-quit', () => {
    // Remove the icon right away so Windows does not leave a ghost in the tray.
    tray?.destroy()
    shortcuts?.stop()
    hub?.stop()
    assistant?.stop()
    // Stop the keyboard hook, or its thread can keep the process alive.
    arcMenu?.stop()
    driver?.stop()
    input?.stop()
    plugins?.stop()
  })
  app.on('window-all-closed', () => app.quit())
}
