// Bridge between the main process and the companion renderer.
import { contextBridge, ipcRenderer } from 'electron'
import { companionChannels, type CompanionBridge, type CompanionPose } from '../shared/companion'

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
  pet() {
    ipcRenderer.send(companionChannels.pet)
  },
  setSkinSize(size) {
    ipcRenderer.send(companionChannels.setSkinSize, size.width, size.height)
  },
  onPoseChanged(handler) {
    ipcRenderer.on(companionChannels.poseChanged, (_event, pose: unknown) => {
      if (isPose(pose)) handler(pose)
    })
  },
  onPointerMoved(handler) {
    ipcRenderer.on(companionChannels.pointerMoved, (_event, x: unknown, y: unknown) => {
      if (typeof x === 'number' && typeof y === 'number') handler(x, y)
    })
  },
}

function isPose(value: unknown): value is CompanionPose {
  if (typeof value !== 'object' || value === null) return false
  const { mode, facing, bounces } = value as Record<string, unknown>
  return typeof mode === 'string' && (facing === 1 || facing === -1) && typeof bounces === 'number'
}

contextBridge.exposeInMainWorld('kopoCompanion', bridge)
