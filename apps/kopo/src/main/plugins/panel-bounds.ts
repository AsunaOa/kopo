// Where a plugin panel opens: beside Kopo, on the side with more room, its
// bottom level with Kopo's feet, and always inside the work area.

import type { Rect, Size } from '../../shared/geometry'

export const panelSizeLimits = {
  default: { width: 320, height: 400 },
  min: { width: 200, height: 150 },
  max: { width: 800, height: 800 },
} as const

export function panelSize(requested: { width?: number; height?: number } = {}): Size {
  const clamp = (value: number | undefined, axis: 'width' | 'height') =>
    Math.round(
      Math.min(
        panelSizeLimits.max[axis],
        Math.max(panelSizeLimits.min[axis], value ?? panelSizeLimits.default[axis]),
      ),
    )
  return { width: clamp(requested.width, 'width'), height: clamp(requested.height, 'height') }
}

// `kopo` is Kopo's body on screen.
export function panelBounds(kopo: Rect, size: Size, workArea: Rect, gap = 12): Rect {
  const width = Math.min(size.width, workArea.width)
  const height = Math.min(size.height, workArea.height)
  const roomRight = workArea.x + workArea.width - (kopo.x + kopo.width + gap)
  const roomLeft = kopo.x - gap - workArea.x
  const right = roomRight >= width || roomRight >= roomLeft
  let x = right ? kopo.x + kopo.width + gap : kopo.x - gap - width
  let y = kopo.y + kopo.height - height
  x = Math.min(Math.max(x, workArea.x), workArea.x + workArea.width - width)
  y = Math.min(Math.max(y, workArea.y), workArea.y + workArea.height - height)
  return { x: Math.round(x), y: Math.round(y), width, height }
}
