// "Start Kopo with Windows": a login item for the installed app. In
// development it would register the Electron binary of the repository, so
// the setting is kept but not applied.

import { app } from 'electron'

export const launchAtStartupAvailable = (): boolean => app.isPackaged

export function applyLaunchAtStartup(enabled: boolean): void {
  if (!launchAtStartupAvailable()) {
    console.info(`Launch at startup ${enabled ? 'on' : 'off'} (not applied in development).`)
    return
  }
  app.setLoginItemSettings({ openAtLogin: enabled })
}
