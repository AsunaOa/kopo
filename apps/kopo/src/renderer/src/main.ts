// Companion renderer: draws Kopo, reports when the pointer is over it so the
// main process can stop letting clicks through, and tells it when a drag
// starts and ends. The main process moves the window during the drag.
import type { Mode } from '../../shared/behaviour'
import { kopoBody } from '../../shared/companion'
import { isDrag } from '../../shared/drag'
import type { Vec } from '../../shared/geometry'
import { hitTest, type HitRegion } from '../../shared/hit-test'
import { drawPlaceholder } from './placeholder'

const bridge = window.kopoCompanion
const canvas = document.createElement('canvas')
const ctx = canvas.getContext('2d')
document.body.append(canvas)

let mode: Mode = 'idle'
let interactive = false
let regions: HitRegion[] = []
// Screen position where the left button went down on Kopo, until it is released.
let pressedAt: Vec | undefined
let dragging = false

function kopoCentre(): Vec {
  return {
    x: window.innerWidth / 2,
    y: window.innerHeight - kopoBody.radius - kopoBody.bottomMargin,
  }
}

function render(): void {
  if (!ctx) return
  const ratio = window.devicePixelRatio
  const width = window.innerWidth
  const height = window.innerHeight
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const centre = kopoCentre()
  drawPlaceholder(ctx, { ...centre, radius: kopoBody.radius, sleeping: mode === 'sleep' })
  regions = [{ kind: 'circle', ...centre, radius: kopoBody.radius }]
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
  setInteractive(hitTest(regions, x, y))
}

function release(event: PointerEvent): void {
  if (!pressedAt) return
  pressedAt = undefined
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  if (dragging) {
    dragging = false
    bridge.dragEnd()
  }
  updateInteractive(event.clientX, event.clientY)
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !hitTest(regions, event.clientX, event.clientY)) return
  pressedAt = { x: event.screenX, y: event.screenY }
  // Keeps pointer events coming even if the pointer outruns the window.
  canvas.setPointerCapture(event.pointerId)
})

window.addEventListener('pointermove', (event) => {
  if (pressedAt && !dragging && isDrag(pressedAt, { x: event.screenX, y: event.screenY })) {
    dragging = true
    bridge.dragStart()
  }
  updateInteractive(event.clientX, event.clientY)
})

canvas.addEventListener('pointerup', release)
canvas.addEventListener('pointercancel', release)
canvas.addEventListener('lostpointercapture', release)

document.addEventListener('mouseleave', () => {
  if (!pressedAt) setInteractive(false)
})
window.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (!dragging && hitTest(regions, event.clientX, event.clientY)) bridge.showContextMenu()
})
window.addEventListener('resize', render)

bridge.onModeChanged((next) => {
  mode = next
  render()
})
bridge.onPointerMoved(updateInteractive)

render()
