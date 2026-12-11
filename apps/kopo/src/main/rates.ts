// How often the core looks at the cursor and steps the engine, per mode.
// Low while asleep to save power, high while held or falling so motion is smooth.

import type { Mode } from '../shared/behaviour'

export function cursorRate(mode: Mode): number {
  if (mode === 'sleep') return 5
  if (mode === 'drag') return 60
  return 30
}

export function frameRate(mode: Mode): number {
  if (mode === 'sleep') return 5
  if (mode === 'drag' || mode === 'fall') return 60
  return 30
}
