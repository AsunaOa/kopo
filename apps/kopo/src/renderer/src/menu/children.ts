// Where a group's actions go in the arc menu (API 1.3): small bubbles just
// outside the group's icon, away from Kopo, side by side. Pure, so it can be
// tested without a canvas.

import type { Rect, Vec } from '../../../shared/geometry'

export interface ChildLayoutInput {
  // Centre of Kopo, where the arc fans out from.
  anchor: Vec
  // The group's icon.
  parent: Vec
  count: number
  // How far the group's icon reaches when it is hovered (grown).
  parentRadius: number
  childRadius: number
  gap: number
  // Where the bubbles must stay.
  bounds: Rect
}

export function layoutChildren(input: ChildLayoutInput): Vec[] {
  const { anchor, parent, count, parentRadius, childRadius, gap, bounds } = input
  const dx = parent.x - anchor.x
  const dy = parent.y - anchor.y
  const length = Math.hypot(dx, dy)
  // Straight up when the group sits on Kopo's centre.
  const out = length > 0.001 ? { x: dx / length, y: dy / length } : { x: 0, y: -1 }
  // Across: left to right for a group above Kopo.
  const across = { x: -out.y, y: out.x }
  const sign = across.x < 0 || (across.x === 0 && across.y < 0) ? -1 : 1
  const distance = parentRadius + gap + childRadius
  const centre = { x: parent.x + out.x * distance, y: parent.y + out.y * distance }
  const step = 2 * childRadius + gap
  const keep = (value: number, min: number, max: number) =>
    max < min ? (min + max) / 2 : Math.min(max, Math.max(min, value))
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * step * sign
    return {
      x: keep(
        centre.x + across.x * offset,
        bounds.x + childRadius,
        bounds.x + bounds.width - childRadius,
      ),
      y: keep(
        centre.y + across.y * offset,
        bounds.y + childRadius,
        bounds.y + bounds.height - childRadius,
      ),
    }
  })
}
