// Companion renderer: animates and draws Kopo with the current skin, reports
// when the pointer is over it so the main process can stop letting clicks
// through, and tells it when a drag starts and ends. The main process moves
// the window; this side only draws.
import type { KopoMode, Skin } from '@kopo/plugin-api'
import type { Mode } from '../../shared/behaviour'
import { isDrag } from '../../shared/drag'
import type { Vec } from '../../shared/geometry'
import { hitTest, type HitRegion } from '../../shared/hit-test'
import {
  advanceAnimator,
  bounce,
  createAnimator,
  frameOf,
  setPointer,
  setPose,
  setScreenPosition,
  type AnimatorState,
} from './animation/animator'
import { builtInSkins, companionSkin } from './skins'
import { createStage } from './stage'

const bridge = window.kopoCompanion
const stage = createStage()
document.body.append(stage.canvas)

const skin: Skin = builtInSkins[companionSkin]()
bridge.setSkinSize(skin.size)

let animator: AnimatorState = createAnimator()
let lastBounces: number | undefined
let interactive = false
// Screen position where the left button went down on Kopo, until it is released.
let pressedAt: Vec | undefined
let dragging = false

// Every engine mode must be one the public skin interface knows about.
function toSkinMode(mode: Mode): KopoMode {
  return mode
}

// Kopo's feet are the bottom centre of the window.
function feet(): Vec {
  return { x: window.innerWidth / 2, y: window.innerHeight }
}

function regions(): HitRegion[] {
  const { width, height } = skin.size
  const radius = Math.min(width, height) / 2
  return [{ kind: 'circle', x: feet().x, y: feet().y - height / 2, radius }]
}

// Where the eyes roughly are, to aim the gaze from.
function eyes(): Vec {
  return { x: feet().x, y: feet().y - skin.size.height * 0.45 }
}

function resize(): void {
  stage.resize(window.innerWidth, window.innerHeight)
}

let last = performance.now()
let lastDrawn = 0

function animate(now: number): void {
  const dt = (now - last) / 1000
  last = now
  // The window moves with Kopo, so its position tells how Kopo moves on screen.
  animator = setScreenPosition(animator, { x: window.screenX, y: window.screenY })
  animator = advanceAnimator(animator, dt)
  // Asleep, Kopo barely moves: about 20 frames per second is plenty.
  if (animator.mode !== 'sleep' || now - lastDrawn > 50) {
    lastDrawn = now
    stage.clear()
    stage.draw(skin, frameOf(animator), feet().x, feet().y)
  }
  requestAnimationFrame(animate)
}

function setInteractive(value: boolean): void {
  if (value === interactive) return
  interactive = value
  bridge.setInteractive(value)
}

// While the button is held on Kopo, the window keeps taking the mouse so the
// release is not lost to the app below.
function updateInteractive(x: number, y: number): void {
  if (pressedAt) return
  setInteractive(hitTest(regions(), x, y))
}

function updatePointer(x: number, y: number): void {
  const from = eyes()
  animator = setPointer(animator, { x: x - from.x, y: y - from.y })
}

function release(event: PointerEvent): void {
  if (!pressedAt) return
  pressedAt = undefined
  const { canvas } = stage
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  if (dragging) {
    dragging = false
    bridge.dragEnd()
  } else if (event.type === 'pointerup' && hitTest(regions(), event.clientX, event.clientY)) {
    // Pressed and released on Kopo without moving: a pet.
    bridge.pet()
  }
  updateInteractive(event.clientX, event.clientY)
}

stage.canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !hitTest(regions(), event.clientX, event.clientY)) return
  pressedAt = { x: event.screenX, y: event.screenY }
  // Keeps pointer events coming even if the pointer outruns the window.
  stage.canvas.setPointerCapture(event.pointerId)
})

window.addEventListener('pointermove', (event) => {
  if (pressedAt && !dragging && isDrag(pressedAt, { x: event.screenX, y: event.screenY })) {
    dragging = true
    bridge.dragStart()
  }
  updatePointer(event.clientX, event.clientY)
  updateInteractive(event.clientX, event.clientY)
})

stage.canvas.addEventListener('pointerup', release)
stage.canvas.addEventListener('pointercancel', release)
stage.canvas.addEventListener('lostpointercapture', release)

document.addEventListener('mouseleave', () => {
  if (!pressedAt) setInteractive(false)
})
window.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (!dragging && hitTest(regions(), event.clientX, event.clientY)) bridge.showContextMenu()
})
window.addEventListener('resize', resize)

bridge.onPoseChanged(({ mode, facing, bounces }) => {
  animator = setPose(animator, toSkinMode(mode), facing)
  if (lastBounces !== undefined && bounces > lastBounces) animator = bounce(animator)
  lastBounces = bounces
})
bridge.onPointerMoved((x, y) => {
  updatePointer(x, y)
  updateInteractive(x, y)
})

resize()
requestAnimationFrame(animate)
