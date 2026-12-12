// Skin preview page, for development only (served by the dev server, not
// packaged). Shows a skin in every mode and expression, plus a live Kopo that
// follows the pointer and can be grabbed and thrown, so a skin can be checked
// and tuned without the desktop.
import type { KopoExpression, KopoMode, Skin, SkinFrame } from '@kopo/plugin-api'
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
import { defaultSettings } from '../../shared/settings'
import { builtInSkins, type BuiltInSkinId } from './skins'
import { createStage, type Stage } from './stage'

const cell = { width: 150, height: 150 }
const live = { width: 640, height: 300 }
const floorY = live.height - 20
const expressions = ['neutral', 'happy', 'surprised', 'sleepy', 'focused'] as const
const tileModes = [
  'idle',
  'walk',
  'sleep',
  'fall',
  'drag',
  'typing',
  'surprised',
  'petted',
] as const

let skinId: BuiltInSkinId = defaultSettings.skin
const makeSkin = (): Skin => builtInSkins[skinId]()

interface Tile {
  stage: Stage
  // Each tile has its own skin object: a skin may keep state for its Kopo.
  skin: Skin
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
  options: { expression?: KopoExpression; pace?: boolean } = {},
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
    skin: makeSkin(),
    animator: setPose(createAnimator(), mode, 1),
    expression: options.expression,
    pace: options.pace,
    x: cell.width / 2,
  })
}

const modeRow = document.getElementById('mode-row') as HTMLElement
for (const mode of tileModes) addTile(modeRow, mode, mode, { pace: mode === 'walk' })
const expressionRow = document.getElementById('expression-row') as HTMLElement
for (const expression of expressions) addTile(expressionRow, expression, 'idle', { expression })

// The expressions again, bigger, to check the details.
const closeUpScale = 1.8
const closeUpCell = 150
const closeUp = createStage(document.getElementById('close-up') as HTMLCanvasElement)
closeUp.resize(closeUpCell * expressions.length, 220)
let closeUpSkins = expressions.map(makeSkin)
let closeUpAnimator = createAnimator()

// Live Kopo. Its feet are at (liveX, floorY - liveHeight).
const liveStage = createStage(document.getElementById('live') as HTMLCanvasElement)
liveStage.resize(live.width, live.height)
let liveSkin = makeSkin()
let liveAnimator = createAnimator()
let liveMode: KopoMode = 'idle'
let liveX = live.width / 2
let liveFacing: -1 | 1 = 1
let liveHeight = 0
let liveFallSpeed = 0
// Pretend typing: a bounce every so often while in typing mode.
let nextBounce = 0
// Where the pointer holds Kopo, relative to its feet, while dragging.
let grab: { x: number; y: number } | undefined

const modeButtons = document.getElementById('modes') as HTMLElement
const buttons = new Map<string, HTMLButtonElement>()
function setLiveMode(mode: KopoMode): void {
  liveMode = mode
  liveAnimator = setPose(liveAnimator, mode, liveFacing)
  for (const [name, button] of buttons) button.setAttribute('aria-pressed', String(name === mode))
}
for (const mode of ['idle', 'walk', 'sleep', 'typing', 'surprised', 'petted'] as const) {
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
  liveHeight = live.height - 120
  liveFallSpeed = 0
  setLiveMode('fall')
})
modeButtons.append(drop)
setLiveMode('idle')

// Skin switcher.
const skinButtons = document.getElementById('skins') as HTMLElement
for (const id of Object.keys(builtInSkins) as BuiltInSkinId[]) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = id.replace('kopo.', '')
  button.setAttribute('aria-pressed', String(id === skinId))
  button.addEventListener('click', () => {
    skinId = id
    for (const tile of tiles) tile.skin = makeSkin()
    closeUpSkins = expressions.map(makeSkin)
    liveSkin = makeSkin()
    for (const other of skinButtons.querySelectorAll('button')) {
      other.setAttribute('aria-pressed', String(other === button))
    }
  })
  skinButtons.append(button)
}

function canvasPoint(event: PointerEvent): { x: number; y: number } {
  const rect = liveStage.canvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

liveStage.canvas.addEventListener('pointerdown', (event) => {
  const p = canvasPoint(event)
  const feet = { x: liveX, y: floorY - liveHeight }
  const { width, height } = liveSkin.size
  if (Math.abs(p.x - feet.x) > width / 2 || p.y < feet.y - height || p.y > feet.y) return
  grab = { x: p.x - feet.x, y: p.y - feet.y }
  setLiveMode('drag')
  // Synthetic events (scripts driving the page) have no pointer to capture.
  try {
    liveStage.canvas.setPointerCapture(event.pointerId)
  } catch {
    // Dragging still works while the pointer stays over the canvas.
  }
})

liveStage.canvas.addEventListener('pointermove', (event) => {
  const p = canvasPoint(event)
  if (grab) {
    liveX = p.x - grab.x
    liveHeight = Math.max(0, floorY - (p.y - grab.y))
  }
  const eyes = { x: liveX, y: floorY - liveHeight - liveSkin.size.height * 0.45 }
  liveAnimator = setPointer(liveAnimator, { x: p.x - eyes.x, y: p.y - eyes.y })
})

function release(): void {
  if (!grab) return
  grab = undefined
  liveFallSpeed = 0
  setLiveMode(liveHeight > 0 ? 'fall' : 'idle')
}
liveStage.canvas.addEventListener('pointerup', release)
liveStage.canvas.addEventListener('pointercancel', release)
liveStage.canvas.addEventListener('pointerleave', () => {
  if (!grab) liveAnimator = setPointer(liveAnimator, undefined)
})

document.getElementById('theme')?.addEventListener('click', (event) => {
  const dark = document.body.classList.toggle('dark')
  ;(event.target as HTMLButtonElement).textContent = dark ? 'Light background' : 'Dark background'
})

function withExpression(frame: SkinFrame, expression?: KopoExpression): SkinFrame {
  return expression ? { ...frame, expression } : frame
}

function walk(x: number, facing: -1 | 1, dt: number, width: number): [number, -1 | 1] {
  const margin = 46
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
    tile.animator = setScreenPosition(tile.animator, { x: tile.x, y: 0 })
    tile.animator = advanceAnimator(tile.animator, dt)
    tile.stage.clear()
    const frame = withExpression(frameOf(tile.animator), tile.expression)
    tile.stage.draw(tile.skin, frame, tile.x, cell.height - 22)
  }

  closeUpAnimator = advanceAnimator(closeUpAnimator, dt)
  closeUp.clear()
  expressions.forEach((expression, i) => {
    const frame = withExpression(frameOf(closeUpAnimator), expression)
    closeUp.draw(closeUpSkins[i] as Skin, frame, closeUpCell * (i + 0.5), 200, closeUpScale)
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
  liveAnimator = setScreenPosition(liveAnimator, { x: liveX, y: floorY - liveHeight })
  liveAnimator = advanceAnimator(liveAnimator, dt)
  liveStage.clear()
  liveStage.draw(liveSkin, frameOf(liveAnimator), liveX, floorY - liveHeight)

  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
