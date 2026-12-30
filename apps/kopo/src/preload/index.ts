// Bridge between the main process and the companion renderer.
import { contextBridge, ipcRenderer } from 'electron'
import {
  companionChannels,
  type CompanionBridge,
  type CompanionPose,
  type CompanionPresence,
  type CompanionSettings,
  type ExpressionRequest,
  type MenuEntry,
  menuKeys,
  type MenuCloseCommand,
  type MenuKey,
  type SpeechBubble,
} from '../shared/companion'
import type { Rect } from '../shared/geometry'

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
  hold(step) {
    ipcRenderer.send(companionChannels.hold, step)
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
  setMenuOpen(open, keys) {
    ipcRenderer.send(companionChannels.setMenuOpen, open, keys)
  },
  wake() {
    ipcRenderer.send(companionChannels.wake)
  },
  onCloseMenu(handler) {
    ipcRenderer.on(companionChannels.closeMenu, (_event, reason: unknown) => {
      if (reason === 'escape' || reason === 'outside') handler(reason satisfies MenuCloseCommand)
    })
  },
  onMenuKey(handler) {
    ipcRenderer.on(companionChannels.menuKey, (_event, key: unknown) => {
      if (menuKeys.includes(key as MenuKey)) handler(key as MenuKey)
    })
  },
  onMenuArea(handler) {
    ipcRenderer.on(companionChannels.menuArea, (_event, area: unknown) => {
      if (isRect(area)) handler(area)
    })
  },
  onMenuEntries(handler) {
    ipcRenderer.on(companionChannels.menuEntries, (_event, entries: unknown) => {
      if (Array.isArray(entries)) handler(entries as MenuEntry[])
    })
  },
  runAction(key) {
    ipcRenderer.send(companionChannels.runAction, key)
  },
  onSay(handler) {
    ipcRenderer.on(companionChannels.say, (_event, bubble: SpeechBubble) => handler(bubble))
  },
  onExpression(handler) {
    ipcRenderer.on(companionChannels.expression, (_event, request: ExpressionRequest) =>
      handler(request),
    )
  },
  onPresence(handler) {
    ipcRenderer.on(companionChannels.presence, (_event, presence: CompanionPresence) =>
      handler(presence),
    )
  },
  onSettings(handler) {
    ipcRenderer.on(companionChannels.settings, (_event, settings: CompanionSettings) =>
      handler(settings),
    )
  },
}

function isRect(value: unknown): value is Rect {
  if (typeof value !== 'object' || value === null) return false
  const { x, y, width, height } = value as Record<string, unknown>
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))
}

function isPose(value: unknown): value is CompanionPose {
  if (typeof value !== 'object' || value === null) return false
  const { mode, facing, bounces } = value as Record<string, unknown>
  return typeof mode === 'string' && (facing === 1 || facing === -1) && typeof bounces === 'number'
}

contextBridge.exposeInMainWorld('kopoCompanion', bridge)
