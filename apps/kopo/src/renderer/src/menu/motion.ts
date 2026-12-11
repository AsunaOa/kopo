// How the arc menu's icons move: they unfold one after the other on a bouncy
// spring, fold back quickly, and grow a little while hovered. Pure, so it can
// be tested without a canvas.

import type { Vec } from '../../../shared/geometry'
import { stepSpring, type Spring } from '../animation/spring'

export interface IconMotion {
  // 0 folded into Kopo, 1 in place. Overshoots a little when unfolding.
  open: Spring
  // 0 to 1, how hovered the icon looks.
  hover: Spring
}

export interface MenuMotion {
  // Seconds since the icons started unfolding.
  clock: number
  icons: IconMotion[]
}

export interface IconPose extends Vec {
  scale: number
  // 0 to 1.
  glow: number
}

// Seconds between two icons starting to unfold.
export const stagger = 0.045
// How much bigger a hovered icon is.
export const hoverGrowth = 0.25
// Bouncy, so the icons pop into place.
const unfold = { stiffness: 380, damping: 20 }
// Critically damped and quick: folded in well under the menu's close time.
const fold = { stiffness: 1600, damping: 80 }
const hover = { stiffness: 500, damping: 32 }

const rest: Spring = { value: 0, velocity: 0 }

export function createMenuMotion(count: number): MenuMotion {
  return { clock: 0, icons: Array.from({ length: count }, () => ({ open: rest, hover: rest })) }
}

// `shown` is true while the menu is opening or open. `hovered` is the index
// of the hovered icon, if any.
export function stepMenuMotion(
  motion: MenuMotion,
  shown: boolean,
  hovered: number | undefined,
  dt: number,
): MenuMotion {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0
  const clock = shown ? motion.clock + step : 0
  return {
    clock,
    icons: motion.icons.map((icon, i) => {
      const target = shown && clock >= i * stagger ? 1 : 0
      return {
        open: stepSpring(icon.open, target, step, shown ? unfold : fold),
        hover: stepSpring(icon.hover, shown && i === hovered ? 1 : 0, step, hover),
      }
    }),
  }
}

// Where an icon is drawn: on its way from the anchor to its place.
export function iconPose(icon: IconMotion, anchor: Vec, place: Vec): IconPose {
  const open = icon.open.value
  const hovered = clamp(icon.hover.value, 0, 1)
  return {
    x: anchor.x + (place.x - anchor.x) * open,
    y: anchor.y + (place.y - anchor.y) * open,
    scale: clamp(open, 0, 1.2) * (1 + hoverGrowth * icon.hover.value),
    glow: hovered,
  }
}

// True once every icon is back inside Kopo and still.
export function isFolded(motion: MenuMotion): boolean {
  return motion.icons.every(
    ({ open }) => Math.abs(open.value) < 0.01 && Math.abs(open.velocity) < 0.25,
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
