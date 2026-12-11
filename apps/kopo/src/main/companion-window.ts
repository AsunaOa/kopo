import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import { companionChannels, companionSize } from '../shared/companion'
import { companionBounds } from './placement'

export interface Companion {
  readonly window: BrowserWindow
  isVisible(): boolean
  show(): void
  hide(): void
  isSleeping(): boolean
  setSleeping(sleeping: boolean): void
}

export interface CompanionOptions {
  onContextMenu(): void
}

// The companion window never takes focus, never shows in the taskbar and lets
// clicks through everywhere except over the shapes the renderer reports.
export function createCompanion(options: CompanionOptions): Companion {
  const win = new BrowserWindow({
    ...placeOnPrimaryDisplay(),
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    thickFrame: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  let sleeping = false
  let interactive = false

  win.setAlwaysOnTop(true, 'screen-saver')
  setInteractive(false)

  function setInteractive(value: boolean): void {
    interactive = value
    // While ignoring mouse events, moves are still forwarded so the renderer can
    // tell when the pointer enters a visible shape.
    win.setIgnoreMouseEvents(!value, { forward: true })
  }

  function reposition(): void {
    if (!win.isDestroyed()) win.setBounds(placeOnPrimaryDisplay())
  }

  win.once('ready-to-show', () => win.showInactive())

  // The renderer never opens new windows or navigates away.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  ipcMain.on(companionChannels.setInteractive, (event, value: unknown) => {
    if (event.sender !== win.webContents || typeof value !== 'boolean') return
    if (value !== interactive) setInteractive(value)
  })
  ipcMain.on(companionChannels.showContextMenu, (event) => {
    if (event.sender !== win.webContents || !interactive) return
    options.onContextMenu()
  })

  // Keep the window on screen when the taskbar or the displays change.
  screen.on('display-metrics-changed', reposition)
  screen.on('display-added', reposition)
  screen.on('display-removed', reposition)
  win.on('closed', () => {
    ipcMain.removeAllListeners(companionChannels.setInteractive)
    ipcMain.removeAllListeners(companionChannels.showContextMenu)
    screen.off('display-metrics-changed', reposition)
    screen.off('display-added', reposition)
    screen.off('display-removed', reposition)
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return {
    window: win,
    isVisible: () => win.isVisible(),
    show() {
      // showInactive, so the app the user is typing in keeps the focus.
      win.showInactive()
    },
    hide() {
      setInteractive(false)
      win.hide()
    },
    isSleeping: () => sleeping,
    setSleeping(value) {
      sleeping = value
      win.webContents.send(companionChannels.sleepChanged, value)
    },
  }
}

function placeOnPrimaryDisplay(): ReturnType<typeof companionBounds> {
  return companionBounds(screen.getPrimaryDisplay().workArea, companionSize)
}
