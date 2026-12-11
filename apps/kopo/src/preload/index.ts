// Bridge between the main process and the companion renderer.
import { contextBridge, ipcRenderer } from 'electron'
import { companionChannels, type CompanionBridge } from '../shared/companion'

const bridge: CompanionBridge = {
  setInteractive(interactive) {
    ipcRenderer.send(companionChannels.setInteractive, interactive)
  },
  showContextMenu() {
    ipcRenderer.send(companionChannels.showContextMenu)
  },
  onSleepChanged(handler) {
    ipcRenderer.on(companionChannels.sleepChanged, (_event, sleeping: unknown) => {
      if (typeof sleeping === 'boolean') handler(sleeping)
    })
  },
}

contextBridge.exposeInMainWorld('kopoCompanion', bridge)
