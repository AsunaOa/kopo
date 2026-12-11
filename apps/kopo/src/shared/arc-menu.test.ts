import { describe, expect, it } from 'vitest'
import {
  createMenuState,
  defaultMenuConfig,
  isMenuShown,
  menuPage,
  stepMenu,
  type MenuConfig,
  type MenuEvent,
  type MenuState,
  type PointerZone,
} from './arc-menu'
import type { Vec } from './geometry'

// Fake time: 60 steps per second, fed by hand.
const frame = 1 / 60
const tick: MenuEvent = { type: 'tick' }
const onKopo = { x: 500, y: 900 }

function pointer(zone: PointerZone, position: Vec = onKopo): MenuEvent {
  return { type: 'pointer', zone, position }
}

function wait(state: MenuState, seconds: number, config?: MenuConfig): MenuState {
  let next = state
  for (let t = 0; t < seconds - 1e-9; t += frame) next = stepMenu(next, tick, frame, config)
  return next
}

// The pointer comes to rest on Kopo and stays until the menu is fully open.
function opened(config?: MenuConfig): MenuState {
  const resting = stepMenu(createMenuState(), pointer('kopo'), 0, config)
  return wait(resting, 1, config)
}

describe('opening', () => {
  it('starts closed', () => {
    const state = createMenuState()
    expect(state.phase).toBe('closed')
    expect(isMenuShown(state)).toBe(false)
  })

  it('opens after the pointer rests on Kopo for 0.3 s, then finishes unfolding', () => {
    let state = stepMenu(createMenuState(), pointer('kopo'), 0)
    state = wait(state, 0.28)
    expect(state.phase).toBe('closed')
    state = wait(state, 0.04)
    expect(state.phase).toBe('opening')
    expect(isMenuShown(state)).toBe(true)
    state = wait(state, defaultMenuConfig.openDuration)
    expect(state.phase).toBe('open')
  })

  it('does not open when the pointer only crosses Kopo', () => {
    let state = createMenuState()
    // 300 px/s across Kopo for a whole second: never still for long enough.
    for (let t = 0; t < 1; t += frame) {
      const x = 400 + t * 300
      state = stepMenu(state, pointer('kopo', { x, y: 900 }), frame)
    }
    expect(state.phase).toBe('closed')
  })

  it('opens despite a little hand jitter', () => {
    let state = createMenuState()
    for (let t = 0; t < 0.35; t += frame) {
      const jitter = Math.sin(t * 80) * 4
      state = stepMenu(state, pointer('kopo', { x: 500 + jitter, y: 900 - jitter }), frame)
    }
    expect(state.phase).toBe('opening')
  })

  it('starts the wait again when the pointer leaves Kopo', () => {
    let state = stepMenu(createMenuState(), pointer('kopo'), 0)
    state = wait(state, 0.2)
    state = stepMenu(state, pointer('away', { x: 700, y: 900 }), frame)
    state = stepMenu(state, pointer('kopo'), frame)
    state = wait(state, 0.2)
    expect(state.phase).toBe('closed')
    state = wait(state, 0.12)
    expect(state.phase).toBe('opening')
  })

  it('does not open while the pointer is away or unknown', () => {
    let state = stepMenu(createMenuState(), pointer('away'), 0)
    state = wait(state, 2)
    expect(state.phase).toBe('closed')
    state = stepMenu(state, { type: 'pointer.left' }, frame)
    state = wait(state, 2)
    expect(state.phase).toBe('closed')
  })

  it('follows a custom delay', () => {
    const slow = { ...defaultMenuConfig, openDelay: 1 }
    let state = stepMenu(createMenuState(), pointer('kopo'), 0, slow)
    state = wait(state, 0.9, slow)
    expect(state.phase).toBe('closed')
    state = wait(state, 0.15, slow)
    expect(state.phase).toBe('opening')
  })
})

describe('closing in auto mode', () => {
  it('stays open while the pointer is on Kopo or the menu', () => {
    let state = opened()
    state = stepMenu(state, pointer('menu', { x: 520, y: 800 }), frame)
    state = wait(state, 3)
    expect(state.phase).toBe('open')
  })

  it('closes 0.4 s after the pointer leaves, then finishes folding', () => {
    let state = stepMenu(opened(), pointer('away', { x: 900, y: 500 }), frame)
    state = wait(state, 0.38)
    expect(state.phase).toBe('open')
    state = wait(state, 0.04)
    expect(state.phase).toBe('closing')
    expect(isMenuShown(state)).toBe(false)
    state = wait(state, defaultMenuConfig.closeDuration)
    expect(state.phase).toBe('closed')
  })

  it('forgives a short trip away, for example between Kopo and an icon', () => {
    let state = stepMenu(opened(), pointer('away', { x: 560, y: 840 }), frame)
    state = wait(state, 0.3)
    state = stepMenu(state, pointer('menu', { x: 580, y: 800 }), frame)
    state = wait(state, 0.3)
    state = stepMenu(state, pointer('away', { x: 560, y: 840 }), frame)
    state = wait(state, 0.3)
    expect(state.phase).toBe('open')
  })

  it('counts the pointer leaving the window as away', () => {
    let state = stepMenu(opened(), { type: 'pointer.left' }, frame)
    state = wait(state, 0.45)
    expect(state.phase).toBe('closing')
  })

  it('can close while still opening', () => {
    let state = stepMenu(createMenuState(), pointer('kopo'), 0)
    state = wait(state, 0.32)
    expect(state.phase).toBe('opening')
    state = stepMenu(state, pointer('away', { x: 900, y: 500 }), frame)
    state = wait(state, 0.45)
    expect(state.phase).toBe('closing')
  })
})

describe('closing in sticky mode', () => {
  const sticky: MenuConfig = { ...defaultMenuConfig, closeMode: 'sticky' }

  it('stays open when the pointer leaves', () => {
    let state = stepMenu(opened(sticky), pointer('away', { x: 900, y: 500 }), frame, sticky)
    state = wait(state, 5, sticky)
    expect(state.phase).toBe('open')
  })

  it('closes on a click elsewhere', () => {
    let state = stepMenu(opened(sticky), pointer('away', { x: 900, y: 500 }), frame, sticky)
    state = stepMenu(state, { type: 'close', reason: 'outside' }, frame, sticky)
    expect(state.phase).toBe('closing')
  })
})

describe('closing on events', () => {
  it.each(['escape', 'outside', 'activated', 'drag'] as const)('closes on %s', (reason) => {
    const state = stepMenu(opened(), { type: 'close', reason }, frame)
    expect(state.phase).toBe('closing')
  })

  it('ignores close events while closed or closing', () => {
    const closed = stepMenu(createMenuState(), { type: 'close', reason: 'escape' }, frame)
    expect(closed.phase).toBe('closed')
    const closing = stepMenu(opened(), { type: 'close', reason: 'escape' }, frame)
    const again = stepMenu(closing, { type: 'close', reason: 'escape' }, frame)
    expect(again.phaseTime).toBeGreaterThan(closing.phaseTime)
  })

  it('does not open again while the pointer stays on Kopo', () => {
    let state = stepMenu(opened(), { type: 'close', reason: 'escape' }, frame)
    state = wait(state, 3)
    expect(state.phase).toBe('closed')
  })

  it('opens again once the pointer has left Kopo and come back', () => {
    let state = stepMenu(opened(), { type: 'close', reason: 'activated' }, frame)
    state = wait(state, 0.5)
    state = stepMenu(state, pointer('away', { x: 900, y: 500 }), frame)
    state = stepMenu(state, pointer('kopo'), frame)
    state = wait(state, 0.35)
    expect(state.phase).toBe('opening')
  })

  it('remembers a trip away made while closing', () => {
    let state = stepMenu(opened(), { type: 'close', reason: 'escape' }, frame)
    state = stepMenu(state, pointer('away', { x: 900, y: 500 }), frame)
    state = stepMenu(state, pointer('kopo'), frame)
    state = wait(state, 0.6)
    expect(isMenuShown(state)).toBe(true)
  })
})

describe('opening from the keyboard', () => {
  const open: MenuEvent = { type: 'open' }

  it('opens right away, without the pointer', () => {
    const state = stepMenu(createMenuState(), open, 0)
    expect(state.phase).toBe('opening')
    expect(state.openedBy).toBe('keyboard')
  })

  it('stays open with the pointer away, even in auto mode', () => {
    let state = stepMenu(createMenuState(), pointer('away', { x: 100, y: 100 }), 0)
    state = stepMenu(state, open, frame)
    state = wait(state, 5)
    expect(state.phase).toBe('open')
  })

  it('closes on Escape, the shortcut, a click elsewhere or an action', () => {
    for (const reason of ['escape', 'shortcut', 'outside', 'activated'] as const) {
      const shown = wait(stepMenu(createMenuState(), open, 0), 1)
      expect(stepMenu(shown, { type: 'close', reason }, frame).phase).toBe('closing')
    }
  })

  it('opens again while still closing', () => {
    let state = stepMenu(opened(), { type: 'close', reason: 'escape' }, frame)
    state = stepMenu(state, open, frame)
    expect(state.phase).toBe('opening')
  })

  it('does nothing when already shown', () => {
    const shown = opened()
    const state = stepMenu(shown, open, 0)
    expect(state.phase).toBe('open')
    expect(state.openedBy).toBe('pointer')
  })

  it('goes back to auto closing when next opened with the pointer', () => {
    let state = wait(stepMenu(createMenuState(), open, 0), 1)
    state = stepMenu(state, { type: 'close', reason: 'escape' }, frame)
    state = wait(state, 0.5)
    state = stepMenu(state, pointer('kopo'), frame)
    state = wait(state, 0.5)
    expect(state.openedBy).toBe('pointer')
    state = stepMenu(state, pointer('away', { x: 900, y: 500 }), frame)
    state = wait(state, 0.45)
    expect(state.phase).toBe('closing')
  })
})

describe('time', () => {
  it('ignores negative and broken time steps', () => {
    const state = stepMenu(createMenuState(), pointer('kopo'), 0)
    expect(stepMenu(state, tick, -1)).toEqual(state)
    expect(stepMenu(state, tick, Number.NaN)).toEqual(state)
  })

  it('handles one long step like many short ones', () => {
    const resting = stepMenu(createMenuState(), pointer('kopo'), 0)
    expect(stepMenu(resting, tick, 0.5).phase).toBe('opening')
  })
})

describe('menuPage', () => {
  const nine = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']

  it('shows up to six items and no arrow when they all fit', () => {
    expect(menuPage(['a', 'b'], 0)).toEqual({
      items: ['a', 'b'],
      page: 0,
      pages: 1,
      hasNext: false,
    })
    const six = nine.slice(0, 6)
    expect(menuPage(six, 0)).toEqual({ items: six, page: 0, pages: 1, hasNext: false })
  })

  it('pages by six with an arrow, wrapping around', () => {
    expect(menuPage(nine, 0)).toEqual({ items: nine.slice(0, 6), page: 0, pages: 2, hasNext: true })
    expect(menuPage(nine, 1)).toEqual({ items: ['g', 'h', 'i'], page: 1, pages: 2, hasNext: true })
    expect(menuPage(nine, 2).page).toBe(0)
    expect(menuPage(nine, -1).page).toBe(1)
  })

  it('has one empty page with no items', () => {
    expect(menuPage([], 3)).toEqual({ items: [], page: 0, pages: 1, hasNext: false })
  })
})
