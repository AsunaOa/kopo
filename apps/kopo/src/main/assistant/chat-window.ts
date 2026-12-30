// The conversation with Kopo: a small window beside it, framed as a pixel
// bubble whose tail points at Kopo, like plugin panels (panel-frame.ts). It
// takes the focus, since the user came to type, and stays open until Escape,
// the frame's cross, or the menu entry again. Opened by holding Kopo, it
// waits for the button to be let go before it takes the focus, so the
// release is not lost.

import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import type { Size } from '../../shared/geometry'
import { closeBox, panelFrameCss, type PanelPlacement } from '../plugins/panel-frame'

export const chatSize: Size = { width: 380, height: 460 }

export interface ChatWindow {
  readonly window: BrowserWindow
  // Takes the focus, now or as soon as the window shows.
  focus(): void
  close(): void
}

export function openChatWindow(
  placement: PanelPlacement,
  takesFocus: boolean,
  onClosed: () => void,
): ChatWindow {
  const { bounds, frame } = placement
  const win = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    webPreferences: {
      preload: join(__dirname, '../preload/chat.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: true,
      navigateOnDragDrop: false,
      devTools: !app.isPackaged,
    },
  })
  win.setAlwaysOnTop(true, 'pop-up-menu')
  const contents = win.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())

  // The frame goes in before the window shows, so it never shows unframed.
  let framed = false
  let painted = false
  let focused = takesFocus
  const showWhenReady = (): void => {
    if (!framed || !painted || win.isDestroyed()) return
    if (!focused) {
      win.showInactive()
      return
    }
    win.show()
    win.focus()
  }
  contents.on('dom-ready', () => {
    contents
      .insertCSS(panelFrameCss(frame, bounds.width))
      .catch((error: unknown) => console.error('Chat frame:', error))
      .finally(() => {
        framed = true
        showWhenReady()
      })
  })
  win.once('ready-to-show', () => {
    painted = true
    showWhenReady()
  })

  const focus = (): void => {
    focused = true
    if (!win.isDestroyed() && win.isVisible()) win.focus()
  }
  const close = (): void => {
    if (!win.isDestroyed()) win.destroy()
  }
  contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      close()
    }
  })
  const cross = closeBox(frame, bounds.width)
  contents.on('before-mouse-event', (event, mouse) => {
    if (mouse.type !== 'mouseDown' && mouse.type !== 'mouseUp') return
    const inside =
      mouse.x >= cross.x &&
      mouse.x < cross.x + cross.width &&
      mouse.y >= cross.y &&
      mouse.y < cross.y + cross.height
    if (!inside) return
    event.preventDefault()
    if (mouse.type === 'mouseUp') close()
  })
  win.on('closed', onClosed)

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(`${devUrl}/chat.html`)
  else void win.loadFile(join(__dirname, '../renderer/chat.html'))

  return { window: win, focus, close }
}
