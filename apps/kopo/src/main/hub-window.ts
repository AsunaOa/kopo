// Kopo Hub: a normal window (it takes the focus and shows in the taskbar
// while open) for Kopo's settings. One at a time: opening it again brings it
// to the front. Closing it only closes the window; Kopo keeps running.

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import { join } from 'node:path'
import { hubChannels, type HubChangeResult, type HubPage, type HubState } from '../shared/hub'
import type { Assistant } from './assistant'
import type { HubPluginsSide } from './hub-plugins'
import { logoImage } from './logo-image'

export interface HubWindowOptions {
  state(): HubState
  change(key: unknown, value: unknown): Promise<HubChangeResult>
  // The Hub started or stopped recording a shortcut (false when it closes).
  onCapture(capturing: boolean): void
  title(): string
  // The Plugins page, once the plugin system runs.
  plugins(): HubPluginsSide | undefined
  // The AI page.
  assistant(): Assistant | undefined
}

export interface HubWindow {
  // Opens the Hub, on `page` when given.
  open(page?: HubPage): void
  // Sends the new state to an open Hub and updates its title.
  refresh(): void
  // Tells an open Hub to read the plugins again.
  pluginsChanged(): void
  // Tells an open Hub to read the assistant again.
  assistantChanged(): void
  // Asks for a folder, in a dialog over the Hub.
  pickFolder(title: string): Promise<string | undefined>
  stop(): void
}

export function createHubWindow(options: HubWindowOptions): HubWindow {
  let win: BrowserWindow | undefined
  let capturing = false

  const fromHub = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
    win !== undefined && !win.isDestroyed() && event.sender === win.webContents

  function setCapturing(value: boolean): void {
    if (value === capturing) return
    capturing = value
    options.onCapture(value)
  }

  ipcMain.handle(hubChannels.getState, (event) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    return options.state()
  })
  ipcMain.handle(hubChannels.change, async (event, key: unknown, value: unknown) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    return options.change(key, value)
  })
  ipcMain.handle(hubChannels.getPlugins, (event) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    const plugins = options.plugins()
    return plugins ? plugins.view() : { plugins: [], problems: [], pinned: [] }
  })
  ipcMain.handle(hubChannels.pluginCommand, (event, command: unknown) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    return options.plugins()?.run(command) ?? { ok: false, reason: 'failed' }
  })
  ipcMain.handle(hubChannels.getAssistant, async (event) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    const assistant = options.assistant()
    if (!assistant) throw new Error('The assistant is not ready')
    return assistant.hubView()
  })
  ipcMain.handle(hubChannels.assistantCommand, async (event, command: unknown) => {
    if (!fromHub(event)) throw new Error('Not the Hub')
    return options.assistant()?.runHubCommand(command) ?? { ok: false, reason: 'failed' }
  })
  ipcMain.on(hubChannels.capture, (event, value: unknown) => {
    if (fromHub(event) && typeof value === 'boolean') setCapturing(value)
  })

  function create(page?: HubPage): BrowserWindow {
    const next = new BrowserWindow({
      width: 860,
      height: 640,
      minWidth: 640,
      minHeight: 440,
      show: false,
      title: options.title(),
      icon: logoImage(32),
      backgroundColor: '#fbf8ff',
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/hub.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    })
    next.setMenu(null)
    next.once('ready-to-show', () => {
      next.show()
      next.focus()
    })
    if (page) {
      next.webContents.once('did-finish-load', () => {
        next.webContents.send(hubChannels.showPage, page)
      })
    }
    // The page sets no title of its own; the main process keeps it translated.
    next.on('page-title-updated', (event) => event.preventDefault())
    next.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    next.webContents.on('will-navigate', (event) => event.preventDefault())
    next.on('closed', () => {
      win = undefined
      setCapturing(false)
    })

    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (!app.isPackaged && devUrl) void next.loadURL(`${devUrl}/hub.html`)
    else void next.loadFile(join(__dirname, '../renderer/hub.html'))
    return next
  }

  return {
    open(page) {
      if (!win || win.isDestroyed()) {
        win = create(page)
        return
      }
      if (page) win.webContents.send(hubChannels.showPage, page)
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    },
    refresh() {
      if (!win || win.isDestroyed()) return
      win.setTitle(options.title())
      win.webContents.send(hubChannels.state, options.state())
    },
    pluginsChanged() {
      if (win && !win.isDestroyed()) win.webContents.send(hubChannels.pluginsChanged)
    },
    assistantChanged() {
      if (win && !win.isDestroyed()) win.webContents.send(hubChannels.assistantChanged)
    },
    async pickFolder(title) {
      const options = { title, properties: ['openDirectory' as const] }
      const result =
        win && !win.isDestroyed()
          ? await dialog.showOpenDialog(win, options)
          : await dialog.showOpenDialog(options)
      return result.canceled ? undefined : result.filePaths[0]
    },
    stop() {
      ipcMain.removeHandler(hubChannels.getPlugins)
      ipcMain.removeHandler(hubChannels.pluginCommand)
      ipcMain.removeHandler(hubChannels.getState)
      ipcMain.removeHandler(hubChannels.change)
      ipcMain.removeHandler(hubChannels.getAssistant)
      ipcMain.removeHandler(hubChannels.assistantCommand)
      ipcMain.removeAllListeners(hubChannels.capture)
      if (win && !win.isDestroyed()) win.destroy()
    },
  }
}
