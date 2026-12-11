// Polls the cursor position and reports it only when it moved. No Electron
// here: the caller passes the function that reads the position.

import type { Vec } from '../../shared/geometry'

export interface CursorPollerOptions {
  read(): Vec
  onMove(point: Vec, at: number): void
  // Polls per second.
  rate: number
  now?: () => number
}

export interface CursorPoller {
  setRate(rate: number): void
  // Last position read, moved or not.
  current(): Vec
  stop(): void
}

export function createCursorPoller(options: CursorPollerOptions): CursorPoller {
  const now = options.now ?? Date.now
  let rate = options.rate
  let last = options.read()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function poll(): void {
    const point = options.read()
    if (point.x !== last.x || point.y !== last.y) {
      last = point
      options.onMove(point, now())
    }
    schedule()
  }

  function schedule(): void {
    if (stopped) return
    timer = setTimeout(poll, 1000 / rate)
  }

  schedule()

  return {
    setRate(next) {
      if (next === rate || stopped) return
      rate = next
      clearTimeout(timer)
      schedule()
    },
    current: () => last,
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
