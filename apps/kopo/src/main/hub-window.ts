// Kopo Hub: a normal window (it takes the focus and shows in the taskbar
// while open) for Kopo's settings. One at a time: opening it again brings it
// to the front. Closing it only closes the window; Kopo keeps running.

import { app, BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { hubChannels, type HubChangeResult, type HubState } from '../shared/hub'
import { logoImage } from './logo-image'

export interface HubWindowOptions {
  state(): HubState
  change(key: unknown, value: unknown): Promise<HubChangeResult>
  // The Hub started or stopped recording a shortcut (false when it closes).
  onCapture(capturing: boolean): void
  title(): string
}

export interface HubWindow {
  open(): void
  // Sends the new state to an open Hub and updates its title.
  refresh(): void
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
  ipcMain.on(hubChannels.capture, (event, value: unknown) => {
    if (fromHub(event) && typeof value === 'boolean') setCapturing(value)
  })

  function create(): BrowserWindow {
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
    open() {
      if (!win || win.isDestroyed()) {
        win = create()
        return
      }
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    },
    refresh() {
      if (!win || win.isDestroyed()) return
      win.setTitle(options.title())
      win.webContents.send(hubChannels.state, options.state())
    },
    stop() {
      ipcMain.removeHandler(hubChannels.getState)
      ipcMain.removeHandler(hubChannels.change)
      ipcMain.removeAllListeners(hubChannels.capture)
      if (win && !win.isDestroyed()) win.destroy()
    },
  }
}
