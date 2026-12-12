// Runs the behaviour engine against the real world: feeds it time, input and
// the work area of the display Kopo is on, and moves the companion window to
// follow it. The decisions themselves stay in the pure engine.

import { screen } from 'electron'
import { arcBounds } from '../shared/arc-layout'
import {
  createBehaviourState,
  defaultBehaviourConfig,
  step,
  type BehaviourConfig,
  type BehaviourEvent,
} from '../shared/behaviour'
import { companionSize, kopoSize } from '../shared/companion'
import type { Rect, Size, Vec } from '../shared/geometry'
import type { Companion } from './companion-window'
import type { CoreBus } from './core-events'
import type { InputService } from './input'
import { feetOfWindow, sameRect, windowBoundsForFeet } from './placement'
import { cursorRate, frameRate } from './rates'

export interface KopoDriver {
  // Asleep, or asked to sleep and about to (while held or falling).
  isSleeping(): boolean
  setSleeping(sleeping: boolean): void
  // Size of the skin the renderer draws.
  setSize(size: Size): void
  // Kopo stands still while the arc menu is open.
  setMenuOpen(open: boolean): void
  // Off: Kopo no longer starts walking on its own (the "walks" setting).
  setWalks(walks: boolean): void
  // A plugin keeps Kopo busy: it stays put and awake.
  setBusy(busy: boolean): void
  stop(): void
}

export interface KopoDriverOptions {
  companion: Companion
  bus: CoreBus
  input: InputService
}

export function createKopoDriver({ companion, bus, input }: KopoDriverOptions): KopoDriver {
  let bounds = companion.window.getBounds()
  const feet = feetOfWindow(bounds)
  let state = createBehaviourState({
    workArea: workAreaAt({ x: feet.x, y: feet.y - kopoSize.height / 2 }),
    size: kopoSize,
    position: feet,
    seed: Math.floor(Math.random() * 2 ** 32),
  })
  let lastStep = performance.now()
  let menuArea: Rect | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let config: BehaviourConfig = defaultBehaviourConfig

  function feed(event: BehaviourEvent): void {
    if (stopped) return
    const now = performance.now()
    const previous = state.mode
    const previousFacing = state.facing
    const previousBounces = state.bounces
    state = step(state, event, (now - lastStep) / 1000, config)
    lastStep = now

    const next = windowBoundsForFeet(state.position, companionSize)
    if (!sameRect(next, bounds)) {
      bounds = next
      companion.setBounds(next)
    }
    showMenuArea()
    if (
      state.mode !== previous ||
      state.facing !== previousFacing ||
      state.bounces !== previousBounces
    ) {
      showPose()
    }
    if (state.mode !== previous) {
      input.setCursorRate(cursorRate(state.mode))
      bus.emit('kopo.modeChanged', { mode: state.mode, previous, at: Date.now() })
      schedule()
    }
  }

  // Only changes near the edges of the work area, so it is sent only then.
  function showMenuArea(force = false): void {
    const area = arcBounds(bounds, state.workArea)
    if (!force && menuArea && sameRect(area, menuArea)) return
    menuArea = area
    companion.showMenuArea(area)
  }

  function showPose(): void {
    companion.showPose({ mode: state.mode, facing: state.facing, bounces: state.bounces })
  }

  // The work area of the display under Kopo's body. Picked from the body
  // centre rather than the feet, which sit exactly on the display's bottom edge.
  function syncWorkArea(): void {
    const centre = { x: state.position.x, y: state.position.y - state.size.height / 2 }
    const workArea = workAreaAt(centre)
    if (!sameRect(workArea, state.workArea)) feed({ type: 'workArea.changed', workArea })
  }

  function frame(): void {
    syncWorkArea()
    feed({ type: 'tick' })
    schedule()
  }

  function schedule(): void {
    clearTimeout(timer)
    if (!stopped) timer = setTimeout(frame, 1000 / frameRate(state.mode))
  }

  const unsubscribe = [
    bus.on('cursor.moved', ({ x, y }) => {
      if (state.mode === 'drag') feed({ type: 'drag.move', pointer: { x, y } })
      else feed({ type: 'cursor', pointer: { x, y } })
      companion.showPointer({ x, y })
    }),
    bus.on('key.pressed', () => feed({ type: 'key' })),
    bus.on('kopo.petted', () => feed({ type: 'pet' })),
    bus.on('kopo.dragStarted', () => {
      feed({ type: 'drag.start', pointer: screen.getCursorScreenPoint() })
    }),
    bus.on('kopo.dragEnded', () => {
      // Land on the display it was dropped on.
      syncWorkArea()
      feed({ type: 'drag.end' })
    }),
  ]

  // Also after a reload of the renderer, which forgets everything.
  companion.window.webContents.on('did-finish-load', () => {
    showPose()
    showMenuArea(true)
    companion.showPointer(input.cursor())
  })
  input.setCursorRate(cursorRate(state.mode))
  schedule()

  return {
    isSleeping: () => state.mode === 'sleep' || state.sleepRequested,
    setSleeping(sleeping) {
      feed({ type: sleeping ? 'sleep' : 'wake' })
    },
    setMenuOpen(open) {
      if (open !== state.menuOpen) feed({ type: 'menu', open })
    },
    setBusy(busy) {
      if (busy !== state.busy) feed({ type: 'busy', busy })
    },
    setWalks(walks) {
      config = walks ? defaultBehaviourConfig : { ...defaultBehaviourConfig, walkChance: 0 }
    },
    setSize(size) {
      if (size.width !== state.size.width || size.height !== state.size.height) {
        feed({ type: 'size.changed', size })
      }
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      for (const off of unsubscribe) off()
    },
  }
}

function workAreaAt(point: Vec): Rect {
  return screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) }).workArea
}
