import type { Vec } from './geometry'

// How far the pointer must move while pressed before a press becomes a drag,
// so a plain click (petting, later) does not pick Kopo up.
export const dragThreshold = 4

export function isDrag(pressedAt: Vec, now: Vec, threshold = dragThreshold): boolean {
  const dx = now.x - pressedAt.x
  const dy = now.y - pressedAt.y
  return dx * dx + dy * dy > threshold * threshold
}
