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
  type CloseMode,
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
import { moveFocus, type FocusKey } from './focus'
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
  items?: readonly MenuItem[]
  t: Translate
  // Called when the menu leaves `closed` or gets back to it, and when it
  // starts or stops listening to the arrow keys and Enter (`keys`, only
  // while a menu opened from the keyboard is shown).
  onOpenChange(open: boolean, keys: boolean): void
  config?: MenuConfig
}

export interface ArcMenu {
  phase(): MenuState['phase']
  setTranslator(t: Translate): void
  setCloseMode(mode: CloseMode): void
  // Replaces the items. An open menu goes back to its first page.
  setItems(items: readonly MenuItem[]): void
  hasItems(): boolean
  setPlacement(placement: MenuPlacement): void
  // `client` is in window coordinates, `screen` in screen coordinates.
  // `onKopo` is true when the pointer is over Kopo and Kopo may open the menu.
  pointer(client: Vec, screen: Vec, onKopo: boolean): void
  pointerLeft(): void
  close(reason: MenuCloseReason): void
  // The global shortcut: opens the menu from the keyboard when `canOpen`,
  // closes it when it is shown.
  toggleFromKeyboard(canOpen: boolean): void
  // Arrow keys move the highlight, Enter runs the highlighted icon and
  // returns it like `activate`.
  key(key: FocusKey | 'enter'): MenuItem | undefined
  update(dt: number): void
  // Shapes that take clicks: the icons that are unfolded.
  regions(): HitRegion[]
  // Centre of the highlighted icon (hovered, or chosen with the keys).
  highlighted(): Vec | undefined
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
  let config = options.config ?? defaultMenuConfig
  let t = options.t
  let items: readonly MenuItem[] = options.items ?? []
  let state = createMenuState()
  let page = 0
  let slots = slotsOf(page)
  let motion: MenuMotion = createMenuMotion(slots.length)
  let placement: MenuPlacement | undefined
  let layout: ArcItem[] = []
  let hovered: number | undefined
  // Icon chosen with the arrow keys. The hovered icon wins while there is one.
  let focused: number | undefined
  let reported = { open: false, keys: false }

  function slotsOf(index: number): MenuItem[] {
    const shown = menuPage(items, index)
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
    focused = state.openedBy === 'keyboard' ? 0 : undefined
    relayout()
  }

  function highlight(): number | undefined {
    return isMenuShown(state) ? (hovered ?? focused) : undefined
  }

  function feed(event: MenuEvent, dt = 0): void {
    const before = state
    state = stepMenu(state, event, dt, config)
    const opened = !isMenuShown(before) && isMenuShown(state)
    // Each time the menu opens, it starts on the first page, with the first
    // icon highlighted when it was opened from the keyboard.
    if (opened) showPage(0)
    if (!isMenuShown(state)) {
      hovered = undefined
      focused = undefined
    }
    const open = state.phase !== 'closed'
    const keys = isMenuShown(state) && state.openedBy === 'keyboard'
    if (open !== reported.open || keys !== reported.keys) {
      reported = { open, keys }
      options.onOpenChange(open, keys)
    }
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

  function activate(index: number): MenuItem | undefined {
    const item = slots[index]
    if (!item || !clickable(index)) return undefined
    if (item === nextPageItem) {
      showPage(page + 1)
      return undefined
    }
    feed({ type: 'close', reason: 'activated' })
    return item
  }

  return {
    phase: () => state.phase,
    setTranslator(next) {
      t = next
    },
    setCloseMode(closeMode) {
      config = { ...config, closeMode }
    },

    setItems(next) {
      items = next
      if (isMenuShown(state)) showPage(0)
      else slots = slotsOf(0)
    },

    hasItems: () => items.length > 0,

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
      // The keys carry on from the icon the pointer was on.
      if (icon !== undefined) focused = icon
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

    toggleFromKeyboard(canOpen) {
      if (isMenuShown(state)) feed({ type: 'close', reason: 'shortcut' })
      else if (canOpen) feed({ type: 'open' })
    },

    key(key) {
      if (!isMenuShown(state)) return undefined
      if (key === 'enter') {
        const index = highlight()
        return index === undefined ? undefined : activate(index)
      }
      // The keys take over from the pointer until it moves again.
      focused = moveFocus(layout, highlight(), key)
      hovered = undefined
      return undefined
    },

    update(dt) {
      feed({ type: 'tick' }, dt)
      motion = stepMenuMotion(motion, isMenuShown(state), highlight(), dt)
    },

    regions() {
      return layout.flatMap((place, index) =>
        clickable(index)
          ? [{ kind: 'circle' as const, x: place.x, y: place.y, radius: menuStyle.itemRadius + 2 }]
          : [],
      )
    },

    highlighted() {
      const index = highlight()
      const place = index === undefined ? undefined : layout[index]
      return place ? { x: place.x, y: place.y } : undefined
    },

    iconAt,

    activate,

    draw(ctx) {
      if (!placement || (state.phase === 'closed' && isFolded(motion))) return
      const { anchor } = placement
      const highlighted = highlight()
      let label: { text: string; at: ReturnType<typeof iconPose> } | undefined
      for (const [index, place] of layout.entries()) {
        const icon = motion.icons[index]
        const item = slots[index]
        if (!icon || !item) continue
        const pose = iconPose(icon, anchor, place)
        drawIcon(ctx, { item, pose, isArrow: item === nextPageItem })
        if (index === highlighted && pose.glow > 0.05)
          label = { text: item === nextPageItem ? t('arc.next') : item.label, at: pose }
      }
      if (label) drawLabel(ctx, label.text, label.at, placement.canvas)
    },
  }
}
