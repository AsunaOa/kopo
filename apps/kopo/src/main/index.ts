import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { createTranslator, resolveLocale, type Translate } from '../shared/i18n'

function createMainWindow(t: Translate): BrowserWindow {
  const win = new BrowserWindow({
    width: 480,
    height: 320,
    show: false,
    title: t('app.name'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Keep the translated title instead of the page title.
  win.on('page-title-updated', (event) => event.preventDefault())
  win.once('ready-to-show', () => win.show())

  // The renderer never opens new windows or navigates away.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

void app.whenReady().then(() => {
  const t = createTranslator(resolveLocale(app.getLocale()))
  createMainWindow(t)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(t)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
