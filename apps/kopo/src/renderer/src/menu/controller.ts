// The arc menu in the companion window: runs the state machine, lays out the
// current page, tells which icon the pointer is on, and draws it all.
// Kopo's own hit testing, drag and petting stay in main.ts.

import { layoutArc, type ArcItem } from '../../../shared/arc-layout'
import {
  createMenuState,
  defaultMenuConfig,
  isMenuShown,
  menuPage,
  stepMenu,
  type MenuCloseReason,
  type MenuConfig,
  type MenuEvent,
  type MenuState,
  type PointerZone,
} from '../../../shared/arc-menu'
import type { Rect, Size, Vec } from '../../../shared/geometry'
import type { HitRegion } from '../../../shared/hit-test'
import type { Translate } from '../../../shared/i18n'
import { drawIcon, drawLabel, menuStyle } from './draw'
import { nextPageItem, type MenuItem } from './items'
import {
  createMenuMotion,
  hoverGrowth,
  iconPose,
  isFolded,
  stepMenuMotion,
  type MenuMotion,
} from './motion'

// Where the menu goes, all in window coordinates.
export interface MenuPlacement {
  // Centre of Kopo's body: the icons fan out around it.
  anchor: Vec
  // Roughly Kopo's half size: the arc starts outside it.
  kopoRadius: number
  // Where icons may be drawn (the work area, clipped to the window).
  area: Rect
  canvas: Size
}

export interface ArcMenuOptions {
  items: readonly MenuItem[]
  t: Translate
  // Called when the menu leaves `closed` and when it gets back to it.
  onOpenChange(open: boolean): void
  config?: MenuConfig
}

export interface ArcMenu {
  phase(): MenuState['phase']
  setPlacement(placement: MenuPlacement): void
  // `client` is in window coordinates, `screen` in screen coordinates.
  // `onKopo` is true when the pointer is over Kopo and Kopo may open the menu.
  pointer(client: Vec, screen: Vec, onKopo: boolean): void
  pointerLeft(): void
  close(reason: MenuCloseReason): void
  update(dt: number): void
  // Shapes that take clicks: the icons that are unfolded.
  regions(): HitRegion[]
  hovered(): Vec | undefined
  iconAt(point: Vec): number | undefined
  // Runs an icon: the arrow shows the next page, anything else closes the
  // menu. Returns the item that was run, or undefined for the arrow.
  activate(index: number): MenuItem | undefined
  draw(ctx: CanvasRenderingContext2D): void
}

// Gap between Kopo's body and the icons.
const clearance = 14
// Past the icons, the pointer still counts as on the menu (auto close).
const nearMargin = 18
// An icon takes clicks once it is this far unfolded.
const clickableFrom = 0.5

export function createArcMenu(options: ArcMenuOptions): ArcMenu {
  const config = options.config ?? defaultMenuConfig
  let state = createMenuState()
  let page = 0
  let slots = slotsOf(page)
  let motion: MenuMotion = createMenuMotion(slots.length)
  let placement: MenuPlacement | undefined
  let layout: ArcItem[] = []
  let hovered: number | undefined

  function slotsOf(index: number): MenuItem[] {
    const shown = menuPage(options.items, index)
    page = shown.page
    return shown.hasNext ? [...shown.items, nextPageItem] : shown.items
  }

  function relayout(): void {
    if (!placement) return
    const { anchor, kopoRadius, area } = placement
    const grow = Math.ceil(menuStyle.itemRadius * hoverGrowth)
    layout = layoutArc({
      count: slots.length,
      radius: kopoRadius + menuStyle.itemRadius + clearance,
      startAngle: -Math.PI,
      endAngle: 0,
      anchor,
      // Room for a hovered icon to grow without being cut off.
      bounds: {
        x: area.x + grow,
        y: area.y + grow,
        width: Math.max(0, area.width - 2 * grow),
        height: Math.max(0, area.height - 2 * grow),
      },
      itemRadius: menuStyle.itemRadius,
      gap: menuStyle.gap,
    })
  }

  function showPage(index: number): void {
    slots = slotsOf(index)
    motion = createMenuMotion(slots.length)
    hovered = undefined
    relayout()
  }

  function feed(event: MenuEvent, dt = 0): void {
    const wasClosed = state.phase === 'closed'
    state = stepMenu(state, event, dt, config)
    const isClosed = state.phase === 'closed'
    if (!isMenuShown(state)) hovered = undefined
    if (wasClosed === isClosed) return
    // Each time the menu opens, it starts on the first page.
    if (!isClosed && page !== 0) showPage(0)
    options.onOpenChange(!isClosed)
  }

  function clickable(index: number): boolean {
    const icon = motion.icons[index]
    return isMenuShown(state) && icon !== undefined && icon.open.value >= clickableFrom
  }

  function iconAt(point: Vec): number | undefined {
    for (const [index, place] of layout.entries()) {
      if (!clickable(index)) continue
      if (Math.hypot(point.x - place.x, point.y - place.y) <= menuStyle.itemRadius + 2) return index
    }
    return undefined
  }

  function nearArc(point: Vec): boolean {
    if (!placement) return false
    const { anchor } = placement
    const reach = Math.max(
      0,
      ...layout.map((place) => Math.hypot(place.x - anchor.x, place.y - anchor.y)),
    )
    const limit = reach + menuStyle.itemRadius * (1 + hoverGrowth) + nearMargin
    return Math.hypot(point.x - anchor.x, point.y - anchor.y) <= limit
  }

  return {
    phase: () => state.phase,

    setPlacement(next) {
      const same =
        placement &&
        placement.anchor.x === next.anchor.x &&
        placement.anchor.y === next.anchor.y &&
        placement.kopoRadius === next.kopoRadius &&
        placement.area.x === next.area.x &&
        placement.area.y === next.area.y &&
        placement.area.width === next.area.width &&
        placement.area.height === next.area.height
      placement = next
      if (!same) relayout()
    },

    pointer(client, screen, onKopo) {
      const icon = iconAt(client)
      hovered = icon
      let zone: PointerZone = 'away'
      if (onKopo) zone = 'kopo'
      else if (isMenuShown(state) && (icon !== undefined || nearArc(client))) zone = 'menu'
      feed({ type: 'pointer', zone, position: screen })
    },

    pointerLeft() {
      hovered = undefined
      feed({ type: 'pointer.left' })
    },

    close(reason) {
      feed({ type: 'close', reason })
    },

    update(dt) {
      feed({ type: 'tick' }, dt)
      motion = stepMenuMotion(motion, isMenuShown(state), hovered, dt)
    },

    regions() {
      return layout.flatMap((place, index) =>
        clickable(index)
          ? [{ kind: 'circle' as const, x: place.x, y: place.y, radius: menuStyle.itemRadius + 2 }]
          : [],
      )
    },

    hovered() {
      if (hovered === undefined) return undefined
      const place = layout[hovered]
      return place ? { x: place.x, y: place.y } : undefined
    },

    iconAt,

    activate(index) {
      const item = slots[index]
      if (!item || !clickable(index)) return undefined
      if (item === nextPageItem) {
        showPage(page + 1)
        return undefined
      }
      feed({ type: 'close', reason: 'activated' })
      return item
    },

    draw(ctx) {
      if (!placement || (state.phase === 'closed' && isFolded(motion))) return
      const { anchor } = placement
      let label: { text: string; at: ReturnType<typeof iconPose> } | undefined
      for (const [index, place] of layout.entries()) {
        const icon = motion.icons[index]
        const item = slots[index]
        if (!icon || !item) continue
        const pose = iconPose(icon, anchor, place)
        drawIcon(ctx, { item, pose, isArrow: item === nextPageItem })
        if (index === hovered && pose.glow > 0.05) label = { text: options.t(item.label), at: pose }
      }
      if (label) drawLabel(ctx, label.text, label.at, placement.canvas)
    },
  }
}
