// Moving between the arc menu's icons with the arrow keys. Pure.
//
// Left and Right follow the order of the icons, which always reads from left
// to right (the arc layout keeps that order when it turns or flips), and wrap
// around. Up and Down go to the neighbour that is above or below, which
// matters when the arc is turned near a wall; they stop at the ends.

import type { Vec } from '../../../shared/geometry'

export type FocusKey = 'left' | 'right' | 'up' | 'down'

// A neighbour must lie at least this much in the direction of Up or Down
// (cosine of the angle), or the focus stays.
const minAlignment = 0.2

export function moveFocus(
  places: readonly Vec[],
  current: number | undefined,
  key: FocusKey,
): number | undefined {
  const count = places.length
  if (count === 0) return undefined
  if (current === undefined || current < 0 || current >= count) return 0
  if (key === 'left') return (current - 1 + count) % count
  if (key === 'right') return (current + 1) % count

  const from = places[current]
  if (!from) return current
  const direction = key === 'up' ? -1 : 1
  let best = current
  let bestScore = minAlignment
  for (const index of [current - 1, current + 1]) {
    const to = places[index]
    if (!to) continue
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    if (length === 0) continue
    const score = ((to.y - from.y) * direction) / length
    if (score > bestScore) {
      best = index
      bestScore = score
    }
  }
  return best
}
