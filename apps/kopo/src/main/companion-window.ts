import { app, BrowserWindow, ipcMain, screen, type IpcMainEvent } from 'electron'
import { join } from 'node:path'
import {
  companionChannels,
  companionSize,
  holdSteps,
  skinSizeLimits,
  type CompanionPose,
  type CompanionPresence,
  type CompanionSettings,
  type ExpressionRequest,
  type HoldStep,
  type MenuEntry,
  type MenuCloseCommand,
  type MenuKey,
} from '../shared/companion'
import type { Rect, Size, Vec } from '../shared/geometry'
import { companionBounds } from './placement'

export interface Companion {
  readonly window: BrowserWindow
  isVisible(): boolean
  show(): void
  hide(): void
  // Moves the window. Always `setBounds`, never `setPosition` (DPI bug on Windows).
  setBounds(bounds: Rect): void
  showPose(pose: CompanionPose): void
  // Tells the renderer where the cursor is, for the gaze and hit testing.
  showPointer(cursor: Vec): void
  // True while the pointer is over Kopo or an icon of the arc menu.
  isInteractive(): boolean
  closeMenu(reason: MenuCloseCommand): void
  sendMenuKey(key: MenuKey): void
  // Where the arc menu may draw, in window coordinates.
  showMenuArea(area: Rect): void
  // The plugin actions for the arc menu. Sent again after a reload.
  showMenuEntries(entries: MenuEntry[]): void
  say(text: string, durationMs: number): void
  showExpression(request: ExpressionRequest): void
  // The status bubble and activity plugins keep on Kopo. Sent again after a reload.
  showPresence(presence: CompanionPresence): void
  // Language, skin, size and menu close mode. Sent again after a reload.
  showSettings(settings: CompanionSettings): void
}

export interface CompanionOptions {
  onContextMenu(): void
  onDragStart(): void
  onDragEnd(): void
  onPet(): void
  onHold(step: HoldStep): void
  onSkinSize(size: Size): void
  onMenuOpen(open: boolean, keys: boolean): void
  onWake(): void
  // The user picked a plugin action in the arc menu.
  onRunAction(key: string): void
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
  let bounds = win.getBounds()
  let menuEntries: MenuEntry[] = []
  let settings: CompanionSettings | undefined
  let presence: CompanionPresence = { status: null, activity: null, talking: false }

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

  ipcMain.on(companionChannels.pet, (event) => {
    if (!fromCompanion(event) || !interactive || dragging) return
    options.onPet()
  })
  ipcMain.on(companionChannels.hold, (event, step: unknown) => {
    if (!fromCompanion(event) || !holdSteps.includes(step as HoldStep)) return
    // Only a pointer on Kopo starts it; letting go counts from anywhere.
    if (step === 'start' && (!interactive || dragging)) return
    options.onHold(step as HoldStep)
  })
  ipcMain.on(companionChannels.setMenuOpen, (event, open: unknown, keys: unknown) => {
    if (!fromCompanion(event) || typeof open !== 'boolean' || typeof keys !== 'boolean') return
    options.onMenuOpen(open, open && keys)
  })
  // Only from a pointer resting on Kopo.
  ipcMain.on(companionChannels.wake, (event) => {
    if (!fromCompanion(event) || !interactive || dragging) return
    options.onWake()
  })
  ipcMain.on(companionChannels.runAction, (event, key: unknown) => {
    if (!fromCompanion(event) || typeof key !== 'string') return
    // Only an entry the menu was given: an action, or an action of a group
    // (a group itself runs nothing).
    const runnable = menuEntries.flatMap((entry) =>
      entry.children ? entry.children.map((child) => child.key) : [entry.key],
    )
    if (runnable.includes(key)) options.onRunAction(key)
  })
  win.webContents.on('did-finish-load', () => {
    win.webContents.send(companionChannels.menuEntries, menuEntries)
    if (settings) win.webContents.send(companionChannels.settings, settings)
    win.webContents.send(companionChannels.presence, presence)
  })
  ipcMain.on(companionChannels.setSkinSize, (event, width: unknown, height: unknown) => {
    if (!fromCompanion(event) || !isSkinLength(width) || !isSkinLength(height)) return
    options.onSkinSize({ width, height })
  })

  function showPointer(cursor: Vec): void {
    if (win.isDestroyed()) return
    win.webContents.send(companionChannels.pointerMoved, cursor.x - bounds.x, cursor.y - bounds.y)
  }

  win.on('closed', () => {
    for (const channel of [
      companionChannels.setInteractive,
      companionChannels.showContextMenu,
      companionChannels.dragStart,
      companionChannels.dragEnd,
      companionChannels.pet,
      companionChannels.hold,
      companionChannels.setSkinSize,
      companionChannels.setMenuOpen,
      companionChannels.wake,
      companionChannels.runAction,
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
    setBounds(next) {
      if (win.isDestroyed()) return
      win.setBounds(next)
      bounds = next
      // The renderer gets no mouse event when the window moves under a still
      // pointer, so tell it where the pointer is now. Without this, Kopo could
      // walk away and leave a patch of window that blocks clicks.
      showPointer(screen.getCursorScreenPoint())
    },
    showPose(pose) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.poseChanged, pose)
    },
    showPointer,
    isInteractive: () => interactive,
    closeMenu(reason) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.closeMenu, reason)
    },
    sendMenuKey(key) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.menuKey, key)
    },
    showMenuArea(area) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.menuArea, area)
    },
    showMenuEntries(entries) {
      menuEntries = entries
      if (!win.isDestroyed()) win.webContents.send(companionChannels.menuEntries, entries)
    },
    say(text, durationMs) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.say, { text, durationMs })
    },
    showExpression(request) {
      if (!win.isDestroyed()) win.webContents.send(companionChannels.expression, request)
    },
    showPresence(next) {
      presence = next
      if (!win.isDestroyed()) win.webContents.send(companionChannels.presence, next)
    },
    showSettings(next) {
      settings = next
      if (!win.isDestroyed()) win.webContents.send(companionChannels.settings, next)
    },
  }
}

function isSkinLength(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= skinSizeLimits.min &&
    value <= skinSizeLimits.max
  )
}
