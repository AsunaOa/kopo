// Companion renderer: draws Kopo and reports when the pointer is over it, so the
// main process can stop letting clicks through.
import { kopoBody } from '../../shared/companion'
import { hitTest, type HitRegion } from '../../shared/hit-test'
import { drawPlaceholder } from './placeholder'

const bridge = window.kopoCompanion
const canvas = document.createElement('canvas')
const ctx = canvas.getContext('2d')
document.body.append(canvas)

let sleeping = false
let interactive = false
let regions: HitRegion[] = []

function kopoCentre(): { x: number; y: number } {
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
  drawPlaceholder(ctx, { ...centre, radius: kopoBody.radius, sleeping })
  regions = [{ kind: 'circle', ...centre, radius: kopoBody.radius }]
}

function setInteractive(value: boolean): void {
  if (value === interactive) return
  interactive = value
  bridge.setInteractive(value)
}

window.addEventListener('mousemove', (event) => {
  setInteractive(hitTest(regions, event.clientX, event.clientY))
})
document.addEventListener('mouseleave', () => setInteractive(false))
window.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (hitTest(regions, event.clientX, event.clientY)) bridge.showContextMenu()
})
window.addEventListener('resize', render)

bridge.onSleepChanged((value) => {
  sleeping = value
  render()
})

render()
