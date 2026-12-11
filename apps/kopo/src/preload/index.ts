// Bridge between the main process and the companion renderer.
import { contextBridge, ipcRenderer } from 'electron'
import type { Mode } from '../shared/behaviour'
import { companionChannels, type CompanionBridge } from '../shared/companion'

const bridge: CompanionBridge = {
  setInteractive(interactive) {
    ipcRenderer.send(companionChannels.setInteractive, interactive)
  },
  showContextMenu() {
    ipcRenderer.send(companionChannels.showContextMenu)
  },
  dragStart() {
    ipcRenderer.send(companionChannels.dragStart)
  },
  dragEnd() {
    ipcRenderer.send(companionChannels.dragEnd)
  },
  onModeChanged(handler) {
    ipcRenderer.on(companionChannels.modeChanged, (_event, mode: unknown) => {
      if (typeof mode === 'string') handler(mode as Mode)
    })
  },
  onPointerMoved(handler) {
    ipcRenderer.on(companionChannels.pointerMoved, (_event, x: unknown, y: unknown) => {
      if (typeof x === 'number' && typeof y === 'number') handler(x, y)
    })
  },
}

contextBridge.exposeInMainWorld('kopoCompanion', bridge)
