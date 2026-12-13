// Starts the plugin host with API v1 and connects it to the companion: plugin
// actions in the arc menu, speech bubbles and expressions, panels next to
// Kopo, and core events passed on to plugins.

import { app, powerMonitor, screen } from 'electron'
import { join } from 'node:path'
import { kopoSize } from '../shared/companion'
import type { Companion } from './companion-window'
import type { CoreBus } from './core-events'
import { startPluginEvents } from './plugin-events'
import { createElectronPluginApi } from './plugins/api/electron'
import type { Presence } from './plugins/api/presence'
import type { SecretStore } from './plugins/api/secrets'
import { createPluginHost, type PluginHost } from './plugins/host'
import type { MenuEntry } from '../shared/companion'
import type { Size } from '../shared/geometry'
import { placePanelFrame, type PanelFrame, type PanelPlacement } from './plugins/panel-frame'

export interface PluginSystem {
  host: PluginHost
  // userData/plugins, where the Hub installs plugins.
  pluginsDir: string
  // Deletes a removed plugin's data, settings and secrets.
  forgetData(id: string): Promise<void>
  // Plugin secrets, for the settings the Hub shows.
  secrets: SecretStore
  stop(): void
}

// Built-in plugins: the repository's plugins folder in development, the
// app's resources once packaged.
function builtInPluginsDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'plugins')
    : join(app.getAppPath(), '..', '..', 'plugins')
}

// A panel of this size beside Kopo, with its pixel bubble frame.
export function placeBesideKopo(
  companion: Companion,
  size: Size,
  style: PanelFrame['style'] = 'bubble',
): PanelPlacement {
  // Kopo's feet are the bottom centre of the companion window.
  const bounds = companion.window.getBounds()
  const kopo = {
    x: bounds.x + bounds.width / 2 - kopoSize.width / 2,
    y: bounds.y + bounds.height - kopoSize.height,
    ...kopoSize,
  }
  return placePanelFrame(kopo, size, screen.getDisplayMatching(bounds).workArea, style)
}

export function startPluginSystem(
  companion: Companion,
  bus: CoreBus,
  locale: () => string,
  // Plugins were added, removed, enabled or pinned.
  onChanged?: () => void,
  // A plugin's status bubble or activity on Kopo changed.
  onPresence?: (presence: Presence) => void,
  // A plugin panel opened, or the last one closed.
  onPanelOpen?: (open: boolean) => void,
  // The plugin actions for the arc menu changed.
  onMenu: (entries: MenuEntry[]) => void = (entries) => companion.showMenuEntries(entries),
): PluginSystem {
  const userData = app.getPath('userData')
  const pluginsDir = join(userData, 'plugins')
  const api = createElectronPluginApi(userData, companion, locale, onPresence)
  const host = createPluginHost({
    sources: [
      { dir: builtInPluginsDir(), builtIn: true },
      { dir: pluginsDir, builtIn: false },
    ],
    statePath: join(userData, 'plugin-state.json'),
    preload: join(__dirname, '../preload/plugin.js'),
    devTools: !app.isPackaged,
    api: api.api,
    settings: api.settings,
    placePanel: (size, style) => placeBesideKopo(companion, size, style),
    onMenuChanged: onMenu,
    onChanged,
    onPanelOpen,
  })
  host.start().catch((error: unknown) => console.error('Plugins did not start:', error))
  const stopEvents = startPluginEvents({
    bus,
    systemIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    send: (name, payload) => host.broadcast(name, payload),
  })

  return {
    host,
    pluginsDir,
    forgetData: (id) => api.forget(id),
    secrets: api.secrets,
    stop() {
      stopEvents()
      host.stop()
      api.stop()
    },
  }
}
