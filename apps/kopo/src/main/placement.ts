// Where the companion window goes. Pure, so it can be tested without Electron.

import type { Rect, Size } from '../shared/geometry'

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
