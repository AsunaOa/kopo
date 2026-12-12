// API v1 wired to Electron and to files under userData.

import { clipboard, Notification, safeStorage } from 'electron'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Companion } from '../../companion-window'
import { createClipboardWatch } from './clipboard-watch'
import { createPluginApi, type PluginApi } from './handlers'
import { createJsonFile } from '../../json-file'
import { createNetProxy } from './net'
import { createPresenceTracker, type Presence } from './presence'
import { createSecretStore, type SecretStore } from './secrets'
import { sessionFetch } from './session-fetch'
import { createSettingsStore, type SettingsStore } from './settings'
import { createPluginStorage, type PluginStorage } from './storage'

export interface ElectronPluginApi {
  api: PluginApi
  settings: SettingsStore
  secrets: SecretStore
  // Deletes everything a removed plugin kept: storage, settings and secrets.
  forget(id: string): Promise<void>
  stop(): void
}

export function createElectronPluginApi(
  userData: string,
  companion: Companion,
  locale: () => string,
  // The status bubble or activity on Kopo changed.
  onPresence: (presence: Presence) => void = () => {},
): ElectronPluginApi {
  const presence = createPresenceTracker(onPresence)
  const dataDir = (id: string) => join(userData, 'plugin-data', id)
  const storages = new Map<string, PluginStorage>()
  const settings = createSettingsStore((id) => createJsonFile(join(dataDir(id), 'settings.json')))
  const clipboardWatch = createClipboardWatch({ readText: () => clipboard.readText() })

  const secrets = createSecretStore(createJsonFile(join(userData, 'secrets.json')), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plain) => safeStorage.encryptString(plain),
    decrypt: (encrypted) => safeStorage.decryptString(encrypted),
  })

  const api = createPluginApi({
    say: (_caller, text, durationMs) => companion.say(text, durationMs),
    setExpression: (expression, durationMs) => companion.showExpression({ expression, durationMs }),
    setStatus: (caller, text) => presence.setStatus(caller.page.id, text),
    setActivity: (caller, activity) => presence.setActivity(caller.page.id, activity),
    notify(title, body) {
      if (Notification.isSupported()) new Notification({ title, body }).show()
    },
    clipboard: {
      readText: () => clipboard.readText(),
      writeText: (text) => clipboard.writeText(text),
    },
    storageFor(id) {
      let storage = storages.get(id)
      if (!storage) {
        storage = createPluginStorage(createJsonFile(join(dataDir(id), 'storage.json')))
        storages.set(id, storage)
      }
      return storage
    },
    settings,
    secrets,
    clipboardWatch,
    net: createNetProxy(sessionFetch),
    locale,
  })

  return {
    api: {
      ...api,
      pageClosed(pageId) {
        api.pageClosed(pageId)
        presence.pageClosed(pageId)
      },
    },
    settings,
    secrets,
    async forget(id) {
      storages.delete(id)
      settings.forget(id)
      await secrets.removeAll(id)
      await rm(dataDir(id), { recursive: true, force: true })
    },
    stop: () => clipboardWatch.stop(),
  }
}
