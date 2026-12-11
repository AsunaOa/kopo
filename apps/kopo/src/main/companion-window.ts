import { app, BrowserWindow, ipcMain, screen, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import type { Mode } from '../shared/behaviour'
import { companionChannels, companionSize } from '../shared/companion'
import type { Rect } from '../shared/geometry'
import { companionBounds, isInsideRect } from './placement'

export interface Companion {
  readonly window: BrowserWindow
  isVisible(): boolean
  show(): void
  hide(): void
  // Moves the window. Always `setBounds`, never `setPosition` (DPI bug on Windows).
  setBounds(bounds: Rect): void
  showMode(mode: Mode): void
}

export interface CompanionOptions {
  onContextMenu(): void
  onDragStart(): void
  onDragEnd(): void
}

// The companion window never takes focus, never shows in the taskbar and lets
// clicks through everywhere except over the shapes the renderer reports.
export function createCompanion(options: CompanionOptions): Companion {
  const win = new BrowserWindow({
    ...companionBounds(screen.getPrimaryDisplay().workArea, companionSize),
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

  let interactive = false
  let dragging = false

  win.setAlwaysOnTop(true, 'screen-saver')
  setInteractive(false)

  function setInteractive(value: boolean): void {
    interactive = value
    // While ignoring mouse events, moves are still forwarded so the renderer can
    // tell when the pointer enters a visible shape.
    win.setIgnoreMouseEvents(!value, { forward: true })
  }

  win.once('ready-to-show', () => win.showInactive())

  // The renderer never opens new windows or navigates away.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const fromCompanion = (event: IpcMainEvent): boolean => event.sender === win.webContents

  ipcMain.on(companionChannels.setInteractive, (event, value: unknown) => {
    if (!fromCompanion(event) || typeof value !== 'boolean') return
    if (value !== interactive) setInteractive(value)
  })
  ipcMain.on(companionChannels.showContextMenu, (event) => {
    if (!fromCompanion(event) || !interactive || dragging) return
    options.onContextMenu()
  })
  ipcMain.on(companionChannels.dragStart, (event) => {
    if (!fromCompanion(event) || !interactive || dragging) return
    dragging = true
    options.onDragStart()
  })
  ipcMain.on(companionChannels.dragEnd, (event) => {
    if (!fromCompanion(event) || !dragging) return
    dragging = false
    options.onDragEnd()
  })

  win.on('closed', () => {
    for (const channel of [
      companionChannels.setInteractive,
      companionChannels.showContextMenu,
      companionChannels.dragStart,
      companionChannels.dragEnd,
    ]) {
      ipcMain.removeAllListeners(channel)
    }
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
      if (dragging) {
        dragging = false
        options.onDragEnd()
      }
      setInteractive(false)
      win.hide()
    },
    setBounds(bounds) {
      if (win.isDestroyed()) return
      win.setBounds(bounds)
      // The renderer gets no mouse event when the window moves under a still
      // pointer, so tell it where the pointer is now. Without this, Kopo could
      // walk away and leave a patch of window that blocks clicks.
      const cursor = screen.getCursorScreenPoint()
      if (interactive || isInsideRect(bounds, cursor)) {
        win.webContents.send(
          companionChannels.pointerMoved,
          cursor.x - bounds.x,
          cursor.y - bounds.y,
        )
      }
    },
    showMode(mode) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.modeChanged, mode)
    },
  }
}
