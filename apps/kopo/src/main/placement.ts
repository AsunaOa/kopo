// Where the companion window goes. Pure, so it can be tested without Electron.

import type { Rect, Size, Vec } from '../shared/geometry'

// Bottom right of the work area (above the taskbar), kept inside it when the
// work area is smaller than the window.
export function companionBounds(workArea: Rect, size: Size, rightMargin = 24): Rect {
  const x = workArea.x + workArea.width - size.width - rightMargin
  const y = workArea.y + workArea.height - size.height
  return {
    x: Math.round(Math.max(workArea.x, x)),
    y: Math.round(Math.max(workArea.y, y)),
    width: size.width,
    height: size.height,
  }
}

// The window's bottom centre is Kopo's feet. Rounded, since window bounds are
// whole DIPs.
export function windowBoundsForFeet(feet: Vec, size: Size): Rect {
  return {
    x: Math.round(feet.x - size.width / 2),
    y: Math.round(feet.y - size.height),
    width: size.width,
    height: size.height,
  }
}

export function feetOfWindow(bounds: Rect): Vec {
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height }
}

export function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

export function isInsideRect(rect: Rect, point: Vec): boolean {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  )
}
