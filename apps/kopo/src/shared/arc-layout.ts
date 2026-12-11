// Where the arc menu's icons go around an anchor (usually Kopo's body centre).
// Pure: no Electron, no DOM. Positions are in window coordinates, y down.
//
// The preferred arc is used as is when it fits. Otherwise, in this order:
// turn it or flip it (smallest turn first), bring the icons closer together,
// then move them further from the anchor. Icons never overlap and never leave
// `bounds`, unless `bounds` is too small to hold them at all (see the end).

import type { Rect, Vec } from './geometry'

export interface ArcLayoutInput {
  count: number
  // Preferred distance from the anchor to each icon centre. It only grows.
  radius: number
  // Preferred arc in radians. 0 points right and -PI/2 points up (y goes down).
  // Icons go from startAngle towards endAngle, spread evenly with half a step
  // of margin at each end, so a single icon sits in the middle.
  startAngle: number
  endAngle: number
  anchor: Vec
  // Where icons may be drawn, in window coordinates. See `arcBounds`.
  bounds: Rect
  // Icons are circles of this radius.
  itemRadius: number
  // Smallest space between two icons. Defaults to 0 (icons may touch).
  gap?: number
}

export interface ArcItem {
  x: number
  y: number
  // Direction from the anchor to the icon, in radians, in (-PI, PI].
  angle: number
}

const turnStep = Math.PI / 180
const maxTurn = Math.PI / 2
const tightenLevels = 8
const epsilon = 1e-6

export function layoutArc(input: ArcLayoutInput): ArcItem[] {
  const count = Math.max(0, Math.floor(input.count))
  if (count === 0) return []

  const { anchor, bounds, itemRadius } = input
  const spacing = 2 * itemRadius + (input.gap ?? 0)
  const span = input.endAngle - input.startAngle
  const direction = span < 0 ? -1 : 1
  const middle = (input.startAngle + input.endAngle) / 2
  const preferredStep = Math.abs(span) / count
  const inner = insetRect(bounds, itemRadius)

  // Start at the radius that keeps the preferred spacing, so a crowded arc
  // keeps its shape and moves out a little instead of spreading.
  const startRadius = Math.max(input.radius, radiusForStep(preferredStep, spacing, count))
  const maxRadius = farthestCorner(anchor, inner)
  const radiusStep = Math.max(1, itemRadius / 4)

  if (inner.width >= 0 && inner.height >= 0) {
    for (let r = startRadius; r <= maxRadius + epsilon; r += radiusStep) {
      const smallest = smallestStep(r, spacing, count)
      if (smallest === Infinity) continue
      const widest = Math.max(preferredStep, smallest)
      for (let level = 0; level <= tightenLevels; level++) {
        const step = widest + ((smallest - widest) * level) / tightenLevels
        const found = turnToFit(count, middle, step * direction, r, anchor, inner)
        if (found) return found
        if (widest === smallest) break
      }
    }
  }

  // Bounds too small for these icons: keep them visible, even if they overlap.
  return arcAngles(count, middle, preferredStep * direction).map((angle) => ({
    x: clampInto(anchor.x + startRadius * Math.cos(angle), inner.x, inner.width),
    y: clampInto(anchor.y + startRadius * Math.sin(angle), inner.y, inner.height),
    angle: normalizeAngle(angle),
  }))
}

// The area where icons may go: the work area, in window coordinates, clipped
// to the window. Both rects are in screen coordinates.
export function arcBounds(window: Rect, workArea: Rect): Rect {
  const left = Math.max(window.x, workArea.x)
  const top = Math.max(window.y, workArea.y)
  const right = Math.min(window.x + window.width, workArea.x + workArea.width)
  const bottom = Math.min(window.y + window.height, workArea.y + workArea.height)
  const empty = right <= left || bottom <= top
  return {
    x: left - window.x,
    y: top - window.y,
    width: empty ? 0 : right - left,
    height: empty ? 0 : bottom - top,
  }
}

// Tries the arc turned by 0, 1, -1, 2, -2... degrees up to a quarter turn,
// and at each turn also flipped (opening the other way, same order).
function turnToFit(
  count: number,
  middle: number,
  step: number,
  radius: number,
  anchor: Vec,
  inner: Rect,
): ArcItem[] | null {
  const base = arcAngles(count, middle, step)
  const flipped = base.map((angle) => 2 * middle + Math.PI - angle)
  for (let turn = 0; turn <= maxTurn + epsilon; turn += turnStep) {
    for (const angles of [base, flipped]) {
      for (const signedTurn of turn === 0 ? [0] : [turn, -turn]) {
        const items = place(angles, signedTurn, radius, anchor, inner)
        if (items) return items
      }
    }
  }
  return null
}

function place(
  angles: number[],
  turn: number,
  radius: number,
  anchor: Vec,
  inner: Rect,
): ArcItem[] | null {
  const items: ArcItem[] = []
  for (const base of angles) {
    const angle = base + turn
    const x = anchor.x + radius * Math.cos(angle)
    const y = anchor.y + radius * Math.sin(angle)
    if (
      x < inner.x - epsilon ||
      x > inner.x + inner.width + epsilon ||
      y < inner.y - epsilon ||
      y > inner.y + inner.height + epsilon
    ) {
      return null
    }
    items.push({ x, y, angle: normalizeAngle(angle) })
  }
  return items
}

function arcAngles(count: number, middle: number, step: number): number[] {
  return Array.from({ length: count }, (_, i) => middle + (i - (count - 1) / 2) * step)
}

// Smallest angle between neighbours so their centres are `spacing` apart.
// Infinity when the circle is too small to hold the icons at all.
function smallestStep(radius: number, spacing: number, count: number): number {
  if (count < 2 || spacing <= 0) return 0
  if (spacing > 2 * radius) return Infinity
  const step = 2 * Math.asin(spacing / (2 * radius))
  // Past a full turn the first and last icons would meet.
  return step * count <= 2 * Math.PI + epsilon ? step : Infinity
}

function radiusForStep(step: number, spacing: number, count: number): number {
  if (count < 2 || spacing <= 0 || step <= 0) return 0
  return spacing / (2 * Math.sin(Math.min(step, Math.PI) / 2))
}

function insetRect(rect: Rect, by: number): Rect {
  return {
    x: rect.x + by,
    y: rect.y + by,
    width: rect.width - 2 * by,
    height: rect.height - 2 * by,
  }
}

function farthestCorner(point: Vec, rect: Rect): number {
  const dx = Math.max(Math.abs(point.x - rect.x), Math.abs(point.x - rect.x - rect.width))
  const dy = Math.max(Math.abs(point.y - rect.y), Math.abs(point.y - rect.y - rect.height))
  return Math.hypot(dx, dy)
}

// Clamps into [start, start + length], or returns the middle when the range is empty.
function clampInto(value: number, start: number, length: number): number {
  if (length < 0) return start + length / 2
  return Math.min(start + length, Math.max(start, value))
}

function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}
