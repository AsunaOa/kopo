// Skin preview page, for development only (served by the dev server, not
// packaged). Shows the default skin in every mode and expression, plus a live
// Kopo that follows the pointer, so a skin can be checked without the desktop.
import type { KopoExpression, KopoMode, SkinFrame } from '@kopo/plugin-api'
import {
  advanceAnimator,
  bounce,
  createAnimator,
  frameOf,
  setPointer,
  setPose,
  type AnimatorState,
} from './animation/animator'
import { createDefaultSkin } from './skins/default'
import { createStage, type Stage } from './stage'

const skin = createDefaultSkin()
const cell = { width: 150, height: 150 }
const live = { width: 640, height: 260 }

interface Tile {
  stage: Stage
  animator: AnimatorState
  expression?: KopoExpression
  // Walks back and forth inside the tile instead of standing still.
  pace?: boolean
  x: number
}

const tiles: Tile[] = []

function addTile(
  row: HTMLElement,
  label: string,
  mode: KopoMode,
  options: { facing?: -1 | 1; expression?: KopoExpression; pace?: boolean } = {},
): void {
  const figure = document.createElement('figure')
  const stage = createStage()
  stage.resize(cell.width, cell.height)
  const caption = document.createElement('figcaption')
  caption.textContent = label
  figure.append(stage.canvas, caption)
  row.append(figure)
  tiles.push({
    stage,
    animator: setPose(createAnimator(), mode, options.facing ?? 1),
    expression: options.expression,
    pace: options.pace,
    x: cell.width / 2,
  })
}

const modeRow = document.getElementById('mode-row') as HTMLElement
addTile(modeRow, 'idle', 'idle')
addTile(modeRow, 'walk', 'walk', { pace: true })
addTile(modeRow, 'sleep', 'sleep')
addTile(modeRow, 'fall', 'fall')
addTile(modeRow, 'drag', 'drag')
addTile(modeRow, 'typing', 'typing')
addTile(modeRow, 'surprised', 'surprised')
addTile(modeRow, 'petted', 'petted')

const expressionRow = document.getElementById('expression-row') as HTMLElement
for (const expression of ['neutral', 'happy', 'surprised', 'sleepy', 'focused'] as const) {
  addTile(expressionRow, expression, 'idle', { expression })
}

// The expressions again, bigger, to check the details.
const closeUpScale = 1.8
const closeUpCell = 150
const closeUp = createStage(document.getElementById('close-up') as HTMLCanvasElement)
const expressions = ['neutral', 'happy', 'surprised', 'sleepy', 'focused'] as const
closeUp.resize(closeUpCell * expressions.length, 220)
let closeUpAnimator = createAnimator()

// Live Kopo.
const liveStage = createStage(document.getElementById('live') as HTMLCanvasElement)
liveStage.resize(live.width, live.height)
let liveAnimator = createAnimator()
let liveMode: KopoMode = 'idle'
let liveX = live.width / 2
let liveFacing: -1 | 1 = 1
// Height of the body above the floor while dropped.
let liveHeight = 0
let liveFallSpeed = 0
// Pretend typing: a bounce every so often while in typing mode.
let nextBounce = 0

const modeButtons = document.getElementById('modes') as HTMLElement
const buttons = new Map<string, HTMLButtonElement>()
function setLiveMode(mode: KopoMode): void {
  liveMode = mode
  liveAnimator = setPose(liveAnimator, mode, liveFacing)
  for (const [name, button] of buttons) button.setAttribute('aria-pressed', String(name === mode))
}
for (const mode of ['idle', 'walk', 'sleep', 'drag', 'typing', 'surprised', 'petted'] as const) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = mode
  button.addEventListener('click', () => {
    liveHeight = 0
    setLiveMode(mode)
  })
  buttons.set(mode, button)
  modeButtons.append(button)
}
const drop = document.createElement('button')
drop.type = 'button'
drop.textContent = 'Drop from above'
drop.addEventListener('click', () => {
  liveHeight = live.height - skin.size.height - 10
  liveFallSpeed = 0
  setLiveMode('fall')
})
modeButtons.append(drop)
setLiveMode('idle')

liveStage.canvas.addEventListener('pointermove', (event) => {
  const rect = liveStage.canvas.getBoundingClientRect()
  const eyes = { x: liveX, y: live.height - 20 - liveHeight - skin.size.height * 0.45 }
  liveAnimator = setPointer(liveAnimator, {
    x: event.clientX - rect.left - eyes.x,
    y: event.clientY - rect.top - eyes.y,
  })
})
liveStage.canvas.addEventListener('pointerleave', () => {
  liveAnimator = setPointer(liveAnimator, undefined)
})

document.getElementById('theme')?.addEventListener('click', (event) => {
  const dark = document.body.classList.toggle('dark')
  ;(event.target as HTMLButtonElement).textContent = dark ? 'Light background' : 'Dark background'
})

function withExpression(frame: SkinFrame, expression?: KopoExpression): SkinFrame {
  return expression ? { ...frame, expression } : frame
}

function walk(x: number, facing: -1 | 1, dt: number, width: number): [number, -1 | 1] {
  const margin = skin.size.width / 2 + 6
  let next = x + facing * 40 * dt
  let nextFacing = facing
  if (next > width - margin) {
    next = width - margin
    nextFacing = -1
  } else if (next < margin) {
    next = margin
    nextFacing = 1
  }
  return [next, nextFacing]
}

let last = performance.now()
function animate(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1)
  last = now

  for (const tile of tiles) {
    if (tile.pace) {
      const [x, facing] = walk(tile.x, tile.animator.facing, dt, cell.width)
      tile.x = x
      tile.animator = setPose(tile.animator, 'walk', facing)
    }
    tile.animator = advanceAnimator(tile.animator, dt)
    tile.stage.clear()
    const frame = withExpression(frameOf(tile.animator), tile.expression)
    tile.stage.draw(skin, frame, tile.x, cell.height - 22)
  }

  closeUpAnimator = advanceAnimator(closeUpAnimator, dt)
  closeUp.clear()
  expressions.forEach((expression, i) => {
    const frame = withExpression(frameOf(closeUpAnimator), expression)
    closeUp.draw(skin, frame, closeUpCell * (i + 0.5), 200, closeUpScale)
  })

  if (liveMode === 'walk') {
    ;[liveX, liveFacing] = walk(liveX, liveFacing, dt, live.width)
    liveAnimator = setPose(liveAnimator, 'walk', liveFacing)
  }
  if (liveMode === 'typing' && now >= nextBounce) {
    liveAnimator = bounce(liveAnimator)
    nextBounce = now + 300 + Math.random() * 500
  }
  if (liveMode === 'fall') {
    liveFallSpeed += 2000 * dt
    liveHeight -= liveFallSpeed * dt
    if (liveHeight <= 0) {
      liveHeight = 0
      setLiveMode('idle')
    }
  }
  liveAnimator = advanceAnimator(liveAnimator, dt)
  liveStage.clear()
  liveStage.draw(skin, frameOf(liveAnimator), liveX, live.height - 20 - liveHeight)

  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
