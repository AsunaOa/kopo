// Companion renderer: animates and draws Kopo with the current skin and the
// arc menu, reports when the pointer is over one of them so the main process
// can stop letting clicks through, and tells it when a drag starts and ends.
// The main process moves the window; this side only draws.
import type { KopoMode, Skin } from '@kopo/plugin-api'
import { holdMs, holdSlack } from '../../shared/assistant/listen'
import type { Mode } from '../../shared/behaviour'
import { isDrag } from '../../shared/drag'
import type { Rect, Size, Vec } from '../../shared/geometry'
import { hitTest, type HitRegion } from '../../shared/hit-test'
import { createTranslator, resolveLocale } from '../../shared/i18n'
import { defaultSettings, kopoScales } from '../../shared/settings'
import {
  advanceAnimator,
  bounce,
  createAnimator,
  frameOf,
  setPointer,
  setPose,
  setScreenPosition,
  setActivity,
  setLean,
  setTalking,
  showExpression,
  type AnimatorState,
} from './animation/animator'
import { drawListening } from './listening'
import { createArcMenu } from './menu/controller'
import { menuItemsFrom, type MenuItem } from './menu/items'
import { builtInSkins } from './skins'
import { drawBubble, showBubble, stepBubble, type Bubble } from './speech-bubble'
import { drawThinking } from './thinking'
import { drawWriting } from './writing'
import { createStage } from './stage'

const bridge = window.kopoCompanion
const stage = createStage()
document.body.append(stage.canvas)

// The skin and its size come from the settings, which the main process
// sends right after load.
let skin: Skin = builtInSkins[defaultSettings.skin]()
let scale = kopoScales[defaultSettings.size]

// Kopo's box on screen: the skin's size times the size setting.
function kopoSize(): Size {
  return { width: skin.size.width * scale, height: skin.size.height * scale }
}
bridge.setSkinSize(kopoSize())

let animator: AnimatorState = createAnimator()
let lastBounces: number | undefined
let interactive = false
// Screen position where the left button went down on Kopo, until it is released.
let pressedAt: Vec | undefined
let dragging = false
// The user lets Kopo listen: holding it without moving talks to it.
let listens = false
// Runs out when Kopo has been held still long enough.
let holdTimer: ReturnType<typeof setTimeout> | undefined
let holding = false
// Icon of the arc menu the left button went down on.
let pressedIcon: number | undefined
// Last pointer position in window coordinates, undefined when unknown.
let pointer: Vec | undefined
// Where the arc menu may draw. The whole window until the main process says.
// The speech bubble a plugin asked for, if any.
let bubble: Bubble | undefined
// The status bubble a plugin keeps on Kopo (ui.setStatus). A speech bubble
// shows over it for its time.
let status: Bubble | undefined
let menuArea: Rect = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }

const menu = createArcMenu({
  // Until the settings arrive.
  t: createTranslator(resolveLocale(navigator.language)),
  onOpenChange(open, keys) {
    bridge.setMenuOpen(open, keys)
    // Resting the pointer on a sleeping Kopo wakes it up. The shortcut wakes
    // it from the main process.
    if (open && !keys && animator.mode === 'sleep') bridge.wake()
  },
})

// Every engine mode must be one the public skin interface knows about.
function toSkinMode(mode: Mode): KopoMode {
  return mode
}

// Kopo's feet are the bottom centre of the window.
function feet(): Vec {
  return { x: window.innerWidth / 2, y: window.innerHeight }
}

function kopoRegion(): HitRegion {
  const { width, height } = kopoSize()
  const radius = Math.min(width, height) / 2
  return { kind: 'circle', x: feet().x, y: feet().y - height / 2, radius }
}

function regions(): HitRegion[] {
  return [kopoRegion(), ...menu.regions()]
}

function onKopo(x: number, y: number): boolean {
  return hitTest([kopoRegion()], x, y)
}

// Kopo can open the menu unless it is held, falling or being pressed, or no
// plugin has an action to show.
function canOpenMenu(): boolean {
  return (
    menu.hasItems() &&
    !pressedAt &&
    !dragging &&
    animator.mode !== 'drag' &&
    animator.mode !== 'fall'
  )
}

function placeMenu(): void {
  const { width, height } = kopoSize()
  menu.setPlacement({
    anchor: { x: feet().x, y: feet().y - height / 2 },
    kopoRadius: Math.max(width, height) / 2,
    area: menuArea,
    canvas: { width: window.innerWidth, height: window.innerHeight },
  })
}

// Where the eyes roughly are, to aim the gaze from.
function eyes(): Vec {
  return { x: feet().x, y: feet().y - kopoSize().height * 0.45 }
}

function resize(): void {
  stage.resize(window.innerWidth, window.innerHeight)
}

let last = performance.now()
let lastDrawn = 0

function animate(now: number): void {
  // Asked first, so an error in this frame cannot stop the next ones.
  requestAnimationFrame(animate)
  const dt = (now - last) / 1000
  last = now
  // The window moves with Kopo, so its position tells how Kopo moves on screen.
  animator = setScreenPosition(animator, { x: window.screenX, y: window.screenY })
  placeMenu()
  menu.update(dt)
  aimGaze()
  animator = setLean(animator, animator.activity === 'listening' ? roomSide() : 0)
  animator = advanceAnimator(animator, dt)
  bubble = stepBubble(bubble, dt)
  if (status) status = { ...status, shownFor: status.shownFor + dt }
  // Icons unfold and fold, so the shapes that take clicks change under a
  // still pointer.
  if (pointer) updateInteractive(pointer.x, pointer.y)
  // Asleep, Kopo barely moves: about 20 frames per second is plenty.
  if (
    animator.mode !== 'sleep' ||
    menu.phase() !== 'closed' ||
    bubble ||
    status ||
    now - lastDrawn > 50
  ) {
    lastDrawn = now
    stage.clear()
    stage.draw(skin, frameOf(animator), feet().x, feet().y, scale)
    stage.paint((ctx) => {
      // Also while Kopo reacts to the keyboard: writing is typing.
      if (
        animator.activity === 'writing' &&
        (animator.mode === 'idle' || animator.mode === 'typing')
      ) {
        drawWriting(ctx, feet(), kopoSize().width, animator.facing, animator.time, 3)
      }
      // The menu takes the space above Kopo while it is open.
      if (menu.phase() === 'closed') {
        const head = { x: feet().x, y: feet().y - kopoSize().height }
        const canvas = { width: window.innerWidth, height: window.innerHeight }
        const shown = bubble ?? status
        const box = shown && drawBubble(ctx, shown, head, canvas)
        // The cloud goes beside the bubble: a timer stays in sight while
        // Kopo thinks.
        if (animator.activity === 'thinking') {
          const { width } = kopoSize()
          drawThinking(ctx, head, width, roomSide(), animator.time, 3, box)
        }
        if (animator.activity === 'listening') {
          const { width, height } = kopoSize()
          const side = roomSide()
          const ear = { x: feet().x + side * width * 0.5, y: feet().y - height * 0.62 }
          drawListening(ctx, ear, side, animator.time, 3)
        }
      }
      menu.draw(ctx)
    })
  }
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
  pointer = { x, y }
  const screen = { x: x + window.screenX, y: y + window.screenY }
  menu.pointer(pointer, screen, canOpenMenu() && onKopo(x, y))
  aimGaze()
}

// The side with more room on the screen: the thought cloud goes there, and
// Kopo leans that way to listen.
function roomSide(): -1 | 1 {
  return window.screenX + window.innerWidth / 2 > window.screen.availWidth / 2 ? -1 : 1
}

// Kopo looks at the hovered icon, otherwise at the pointer.
// While waiting, Kopo glances up at its status bubble now and then.
const glance = { every: 6, for: 2.2 } as const

function aimGaze(): void {
  const glancing =
    animator.activity === 'waiting' &&
    status !== undefined &&
    bubble === undefined &&
    menu.phase() === 'closed' &&
    animator.time % glance.every < glance.for
  const statusPoint = { x: feet().x, y: feet().y - kopoSize().height - 24 }
  // While writing, Kopo looks down at its notepad.
  const notepad = { x: feet().x + animator.facing * kopoSize().width, y: feet().y + 10 }
  const writing = animator.activity === 'writing' && menu.phase() === 'closed'
  // While thinking, Kopo looks up at its thought cloud.
  const thinking = animator.activity === 'thinking' && menu.phase() === 'closed'
  const cloud = {
    x: feet().x + roomSide() * kopoSize().width,
    y: feet().y - kopoSize().height - 30,
  }
  // While listening, towards where the sound comes in.
  const sound = { x: feet().x + roomSide() * kopoSize().width, y: eyes().y }
  const target =
    animator.activity === 'listening'
      ? sound
      : (menu.highlighted() ??
        (writing ? notepad : thinking ? cloud : glancing ? statusPoint : pointer))
  const from = eyes()
  animator = setPointer(animator, target && { x: target.x - from.x, y: target.y - from.y })
}

// A plugin action was picked: Kopo hops and the core runs it. The arrow
// only turns the page, so it gives no item.
function runItem(item: MenuItem | undefined): void {
  if (!item) return
  animator = bounce(animator)
  bridge.runAction(item.id)
}

// Kopo has been held still: it listens until it is let go.
function startHold(): void {
  if (!listens || !pressedAt || dragging) return
  holding = true
  menu.close('activated')
  bridge.hold('start')
}

function release(event: PointerEvent): void {
  if (!pressedAt) return
  pressedAt = undefined
  clearTimeout(holdTimer)
  const { canvas } = stage
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  if (pressedIcon !== undefined) {
    const icon = pressedIcon
    pressedIcon = undefined
    if (
      event.type === 'pointerup' &&
      menu.iconAt({ x: event.clientX, y: event.clientY }) === icon
    ) {
      runItem(menu.activate(icon))
    }
  } else if (holding) {
    holding = false
    bridge.hold('end')
  } else if (dragging) {
    dragging = false
    bridge.dragEnd()
  } else if (event.type === 'pointerup' && hitTest(regions(), event.clientX, event.clientY)) {
    // Pressed and released on Kopo without moving: a pet.
    bridge.pet()
  }
  updateInteractive(event.clientX, event.clientY)
}

stage.canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  const icon = menu.iconAt({ x: event.clientX, y: event.clientY })
  if (icon !== undefined) {
    pressedIcon = icon
    pressedAt = { x: event.screenX, y: event.screenY }
    stage.canvas.setPointerCapture(event.pointerId)
    return
  }
  if (!onKopo(event.clientX, event.clientY)) return
  pressedAt = { x: event.screenX, y: event.screenY }
  // Keeps pointer events coming even if the pointer outruns the window.
  stage.canvas.setPointerCapture(event.pointerId)
  clearTimeout(holdTimer)
  if (listens) holdTimer = setTimeout(startHold, holdMs)
})

window.addEventListener('pointermove', (event) => {
  // A hand is never quite still while its owner talks.
  const slack = holding ? holdSlack : undefined
  const moved = pressedAt && isDrag(pressedAt, { x: event.screenX, y: event.screenY }, slack)
  if (moved && pressedIcon === undefined && !dragging) {
    clearTimeout(holdTimer)
    if (holding) bridge.hold('cancel')
    holding = false
    dragging = true
    menu.close('drag')
    bridge.dragStart()
  }
  updatePointer(event.clientX, event.clientY)
  updateInteractive(event.clientX, event.clientY)
})

stage.canvas.addEventListener('pointerup', release)
stage.canvas.addEventListener('pointercancel', release)
stage.canvas.addEventListener('lostpointercapture', release)

document.addEventListener('mouseleave', () => {
  if (pressedAt) return
  setInteractive(false)
  pointer = undefined
  menu.pointerLeft()
})
window.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  if (!dragging && onKopo(event.clientX, event.clientY)) bridge.showContextMenu()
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
bridge.onCloseMenu((reason) => menu.close(reason))
bridge.onMenuKey((key) => {
  if (key === 'toggle') {
    // Not while Kopo is held or falling.
    menu.toggleFromKeyboard(
      menu.hasItems() && !dragging && animator.mode !== 'drag' && animator.mode !== 'fall',
    )
  } else {
    runItem(menu.key(key))
  }
  aimGaze()
})
bridge.onMenuArea((area) => {
  menuArea = area
})
bridge.onMenuEntries((entries) => menu.setItems(menuItemsFrom(entries)))
bridge.onSay(({ text, durationMs }) => {
  bubble = showBubble(text, durationMs)
})
bridge.onPresence((presence) => {
  animator = setTalking(setActivity(animator, presence.activity), presence.talking)
  if (!presence.status) status = undefined
  // The same bubble with new text: it does not fade in again each second.
  else if (status) status = { ...status, text: presence.status }
  else status = { text: presence.status, left: Infinity, shownFor: 0 }
})
bridge.onExpression(({ expression, durationMs }) => {
  animator = showExpression(animator, expression, durationMs / 1000)
})
bridge.onSettings((settings) => {
  menu.setTranslator(createTranslator(settings.locale))
  menu.setCloseMode(settings.closeMode)
  const id = settings.skin in builtInSkins ? settings.skin : defaultSettings.skin
  if (id !== skin.id) skin = builtInSkins[id]()
  listens = settings.listens === true
  if (Number.isFinite(settings.scale) && settings.scale > 0) scale = settings.scale
  bridge.setSkinSize(kopoSize())
})

resize()
requestAnimationFrame(animate)
