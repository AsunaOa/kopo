// One plugin's runtime: a hidden, sandboxed window in its own session. The
// session serves only that plugin's folder over kopo-plugin://, blocks every
// other request and refuses every browser permission.

import { BrowserWindow, protocol, session, type Session, type WebContents } from 'electron'
import { readFile, realpath } from 'node:fs/promises'
import { sep } from 'node:path'
import { closeBox, panelFrameCss, type PanelPlacement } from './panel-frame'
import {
  contentType,
  isAllowedRequest,
  pluginCsp,
  pluginOrigin,
  pluginScheme,
  resolvePluginRequest,
  runtimePage,
} from './plugin-url'

// Must run before the app is ready.
export function registerPluginScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: pluginScheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ])
}

export function partitionFor(id: string): string {
  return `persist:kopo-plugin-${id}`
}

function respond(
  body: string | Uint8Array | null,
  status: number,
  type = 'text/plain; charset=utf-8',
): Response {
  return new Response(body, {
    status,
    headers: {
      'content-type': type,
      'content-security-policy': pluginCsp,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
    },
  })
}

async function serve(url: string, id: string, dir: string, main: string): Promise<Response> {
  const target = resolvePluginRequest(url, id, dir)
  if (target.kind === 'refused') return respond(null, 403)
  if (target.kind === 'runtime') return respond(runtimePage(main), 200, 'text/html; charset=utf-8')
  try {
    // A link or junction inside the folder must not lead out of it.
    const [file, root] = await Promise.all([realpath(target.path), realpath(dir)])
    if (!file.startsWith(root + sep)) return respond(null, 403)
    return respond(await readFile(file), 200, contentType(file))
  } catch {
    return respond(null, 404)
  }
}

// Listeners that are added once per session, however often the plugin starts.
const hardened = new WeakSet<Session>()

function prepareSession(id: string, dir: string, main: string): Session {
  const ses = session.fromPartition(partitionFor(id))
  // The folder may have changed since the last start, so the handler is fresh.
  if (ses.protocol.isProtocolHandled(pluginScheme)) ses.protocol.unhandle(pluginScheme)
  ses.protocol.handle(pluginScheme, (request) => serve(request.url, id, dir, main))
  if (!hardened.has(ses)) {
    hardened.add(ses)
    ses.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !isAllowedRequest(details.url, id) })
    })
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    ses.setPermissionCheckHandler(() => false)
    ses.setDevicePermissionHandler(() => false)
    ses.on('will-download', (event) => event.preventDefault())
  }
  return ses
}

export interface PageOptions {
  id: string
  dir: string
  main: string
  preload: string
  devTools: boolean
  onConsole(level: string, message: string): void
  onGone(reason: string): void
}

export interface PluginPage {
  readonly window: BrowserWindow
  readonly webContents: WebContents
  // The webContents id, still readable once the window is gone.
  readonly contentsId: number
  // Resolves once the page has loaded (for the runtime: its main script ran).
  readonly ready: Promise<void>
  close(): void
}

function openPage(
  options: PageOptions,
  path: string,
  windowOptions: Electron.BrowserWindowConstructorOptions,
): PluginPage {
  const { id, dir, main } = options
  const ses = prepareSession(id, dir, main)
  const win = new BrowserWindow({
    ...windowOptions,
    skipTaskbar: true,
    webPreferences: {
      session: ses,
      preload: options.preload,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      // Hidden windows are throttled by default; plugins keep their timers.
      backgroundThrottling: false,
      disableDialogs: true,
      spellcheck: false,
      navigateOnDragDrop: false,
      devTools: options.devTools,
    },
  })
  const contents = win.webContents

  // A page stays where it is: no new windows, no navigation, no webviews.
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.on('console-message', (event) => options.onConsole(event.level, event.message))
  contents.on('render-process-gone', (_event, details) => options.onGone(details.reason))

  const ready = new Promise<void>((resolve, reject) => {
    contents.once('did-finish-load', () => resolve())
    contents.once('did-fail-load', (_event, _code, description) => {
      reject(new Error(`A page of ${id} did not load: ${description}`))
    })
  })
  // Failures come through `ready`.
  win.loadURL(`${pluginOrigin(id)}/${path}`).catch(() => undefined)

  return {
    window: win,
    webContents: contents,
    contentsId: contents.id,
    ready,
    close() {
      if (!win.isDestroyed()) win.destroy()
    },
  }
}

// The hidden page that runs the plugin's main script.
export function startRuntime(options: PageOptions): PluginPage {
  return openPage(options, '', { show: false, width: 320, height: 240, focusable: false })
}

// A panel: a small frameless window next to Kopo with one of the plugin's
// pages, framed as a pixel bubble whose tail points at Kopo (panel-frame.ts).
// It takes the focus (the user came to type in it) and stays open until the
// user presses Escape, clicks the frame's cross or picks its action again.
export function openPanelWindow(
  options: PageOptions,
  panel: string,
  { bounds, frame }: PanelPlacement,
): PluginPage {
  const path = panel
    .split('/')
    .filter((segment) => segment !== '.')
    .map(encodeURIComponent)
    .join('/')
  const page = openPage(options, path, {
    ...bounds,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    // The window is see-through around the bubble's corners and tail.
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
  })
  const { window: win, webContents: contents } = page
  win.setAlwaysOnTop(true, 'pop-up-menu')
  // The frame goes in before the page is shown, so it never shows unframed.
  // Stylesheets added this way are not subject to the page's security policy.
  let framed = false
  let painted = false
  const showWhenReady = (): void => {
    if (!framed || !painted || win.isDestroyed()) return
    win.show()
    win.focus()
  }
  contents.on('dom-ready', () => {
    contents
      .insertCSS(panelFrameCss(frame, bounds.width))
      .catch((error: unknown) => console.error('Panel frame:', error))
      .finally(() => {
        framed = true
        showWhenReady()
      })
  })
  win.once('ready-to-show', () => {
    painted = true
    showWhenReady()
  })
  contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      page.close()
    }
  })
  // The panel stays open while the user works elsewhere. The pixel cross of
  // the frame closes it; the click never reaches the page.
  const close = closeBox(frame, bounds.width)
  contents.on('before-mouse-event', (event, mouse) => {
    if (mouse.type !== 'mouseDown' && mouse.type !== 'mouseUp') return
    const inside =
      mouse.x >= close.x &&
      mouse.x < close.x + close.width &&
      mouse.y >= close.y &&
      mouse.y < close.y + close.height
    if (!inside) return
    event.preventDefault()
    if (mouse.type === 'mouseUp') page.close()
  })
  return page
}
