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
import { createPluginHost, type PluginHost } from './plugins/host'
import { panelBounds } from './plugins/panel-bounds'

export interface PluginSystem {
  host: PluginHost
  stop(): void
}

// Built-in plugins: the repository's plugins folder in development, the
// app's resources once packaged.
function builtInPluginsDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'plugins')
    : join(app.getAppPath(), '..', '..', 'plugins')
}

export function startPluginSystem(
  companion: Companion,
  bus: CoreBus,
  locale: () => string,
): PluginSystem {
  const userData = app.getPath('userData')
  const api = createElectronPluginApi(userData, companion, locale)
  const host = createPluginHost({
    sources: [
      { dir: builtInPluginsDir(), builtIn: true },
      { dir: join(userData, 'plugins'), builtIn: false },
    ],
    statePath: join(userData, 'plugin-state.json'),
    preload: join(__dirname, '../preload/plugin.js'),
    devTools: !app.isPackaged,
    api: api.api,
    settings: api.settings,
    placePanel(size) {
      // Kopo's feet are the bottom centre of the companion window.
      const bounds = companion.window.getBounds()
      const kopo = {
        x: bounds.x + bounds.width / 2 - kopoSize.width / 2,
        y: bounds.y + bounds.height - kopoSize.height,
        ...kopoSize,
      }
      return panelBounds(kopo, size, screen.getDisplayMatching(bounds).workArea)
    },
    onMenuChanged: (entries) => companion.showMenuEntries(entries),
  })
  host.start().catch((error: unknown) => console.error('Plugins did not start:', error))
  const stopEvents = startPluginEvents({
    bus,
    systemIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    send: (name, payload) => host.broadcast(name, payload),
  })

  return {
    host,
    stop() {
      stopEvents()
      host.stop()
      api.stop()
    },
  }
}
