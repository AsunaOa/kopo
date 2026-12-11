// The arc menu's state machine: when it opens, when it closes. Pure, no clock:
// the caller feeds time and pointer events in. Drawing and hit testing live in
// the companion renderer.
//
// closed -> opening: the pointer rests on Kopo for `openDelay`, or the
//   global shortcut is pressed (also from closing).
// opening -> open: after `openDuration`, the time the icons take to unfold.
// opening/open -> closing: Escape, the shortcut again, a click elsewhere, an
//   item activated, a drag, or (auto mode, opened with the pointer) the
//   pointer away from Kopo and the arc for `closeGrace`.
// closing -> closed: after `closeDuration`.

import type { Vec } from './geometry'

export type MenuPhase = 'closed' | 'opening' | 'open' | 'closing'

// auto: closes shortly after the pointer leaves. sticky: stays open until a
// click elsewhere, Escape or an action.
export type CloseMode = 'auto' | 'sticky'

// How the menu was opened. A menu opened from the keyboard does not close
// because the pointer is away: the pointer is usually somewhere else.
export type MenuOpener = 'pointer' | 'keyboard'

// Where the pointer is: over Kopo, over the open menu (an icon or the area
// around the arc), or anywhere else.
export type PointerZone = 'kopo' | 'menu' | 'away'

export interface MenuConfig {
  // Seconds the pointer must rest on Kopo before the menu opens.
  openDelay: number
  // Seconds the pointer may be away before the menu closes, in auto mode.
  closeGrace: number
  openDuration: number
  closeDuration: number
  // Moving more than this (px) while resting on Kopo starts the wait again,
  // so a pointer that only crosses Kopo never opens the menu.
  restSlop: number
  closeMode: CloseMode
}

export const defaultMenuConfig: MenuConfig = {
  openDelay: 0.3,
  closeGrace: 0.4,
  openDuration: 0.45,
  closeDuration: 0.2,
  restSlop: 12,
  closeMode: 'auto',
}

export interface MenuState {
  phase: MenuPhase
  // Seconds in the current phase.
  phaseTime: number
  zone: PointerZone
  // While closed: how long the pointer has rested on Kopo, and from where.
  rest: number
  restFrom: Vec | undefined
  // While open: how long the pointer has been away.
  away: number
  // False after the menu closed with the pointer still on Kopo. The pointer
  // has to leave Kopo once before resting on it opens the menu again.
  armed: boolean
  // How the menu was last opened.
  openedBy: MenuOpener
}

export type MenuCloseReason = 'escape' | 'shortcut' | 'outside' | 'activated' | 'drag'

export type MenuEvent =
  | { type: 'tick' }
  // `position` is in screen coordinates, so Kopo walking under a still
  // pointer does not count as the pointer moving.
  | { type: 'pointer'; zone: PointerZone; position: Vec }
  // The pointer left the window or is unknown.
  | { type: 'pointer.left' }
  | { type: 'close'; reason: MenuCloseReason }
  // The global shortcut opened the menu.
  | { type: 'open' }

export function createMenuState(): MenuState {
  return {
    phase: 'closed',
    phaseTime: 0,
    zone: 'away',
    rest: 0,
    restFrom: undefined,
    away: 0,
    armed: true,
    openedBy: 'pointer',
  }
}

export function isMenuShown(state: MenuState): boolean {
  return state.phase === 'opening' || state.phase === 'open'
}

// Advances time by `dt` seconds, then applies the event.
export function stepMenu(
  state: MenuState,
  event: MenuEvent,
  dt: number,
  config: MenuConfig = defaultMenuConfig,
): MenuState {
  const elapsed = Number.isFinite(dt) && dt > 0 ? dt : 0
  return applyEvent(advance(state, elapsed, config), event, config)
}

function advance(state: MenuState, dt: number, config: MenuConfig): MenuState {
  const timed = { ...state, phaseTime: state.phaseTime + dt }
  switch (timed.phase) {
    case 'closed': {
      if (timed.zone !== 'kopo' || !timed.armed) return timed
      const rest = timed.rest + dt
      if (rest >= config.openDelay) return { ...enter(timed, 'opening'), openedBy: 'pointer' }
      return { ...timed, rest }
    }
    case 'opening':
    case 'open': {
      const shown =
        timed.phase === 'opening' && timed.phaseTime >= config.openDuration
          ? { ...timed, phase: 'open' as const, phaseTime: timed.phaseTime - config.openDuration }
          : timed
      const stays = config.closeMode === 'sticky' || shown.openedBy === 'keyboard'
      if (stays || shown.zone !== 'away') return shown
      const away = shown.away + dt
      if (away >= config.closeGrace) return enter(shown, 'closing')
      return { ...shown, away }
    }
    case 'closing':
      if (timed.phaseTime >= config.closeDuration) return enter(timed, 'closed')
      return timed
  }
}

function applyEvent(state: MenuState, event: MenuEvent, config: MenuConfig): MenuState {
  switch (event.type) {
    case 'tick':
      return state
    case 'pointer':
      return onPointer(state, event.zone, event.position, config)
    case 'pointer.left':
      return onPointer(state, 'away', undefined, config)
    case 'close':
      if (!isMenuShown(state)) return state
      return enter(state, 'closing')
    case 'open':
      if (isMenuShown(state)) return state
      return { ...enter(state, 'opening'), openedBy: 'keyboard' }
  }
}

function onPointer(
  state: MenuState,
  zone: PointerZone,
  position: Vec | undefined,
  config: MenuConfig,
): MenuState {
  const next = { ...state, zone, armed: state.armed || zone !== 'kopo' }
  if (next.phase === 'closed') {
    if (zone !== 'kopo' || !position) return { ...next, rest: 0, restFrom: undefined }
    const from = next.restFrom
    if (from && Math.hypot(position.x - from.x, position.y - from.y) <= config.restSlop) return next
    return { ...next, rest: 0, restFrom: position }
  }
  if (isMenuShown(next) && zone !== 'away') return { ...next, away: 0 }
  return next
}

function enter(state: MenuState, phase: MenuPhase): MenuState {
  return {
    ...state,
    phase,
    phaseTime: 0,
    rest: 0,
    restFrom: undefined,
    away: 0,
    // Closing with the pointer on Kopo must not open the menu again right away.
    armed: phase === 'closing' ? state.zone !== 'kopo' : state.armed,
  }
}

// Six pinned icons are shown at a time. When there are more, a seventh slot
// is an arrow to the next page, and the last page wraps around to the first.
export const iconsPerPage = 6

export interface MenuPage<T> {
  items: T[]
  // Index of the page shown, after wrapping.
  page: number
  pages: number
  // True when the arrow to the next page is shown after `items`.
  hasNext: boolean
}

export function menuPage<T>(
  items: readonly T[],
  page: number,
  perPage = iconsPerPage,
): MenuPage<T> {
  const pages = Math.max(1, Math.ceil(items.length / perPage))
  const index = ((Math.floor(page) % pages) + pages) % pages
  return {
    items: items.slice(index * perPage, (index + 1) * perPage),
    page: index,
    pages,
    hasNext: pages > 1,
  }
}
