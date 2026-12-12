// The events plugins can listen to with kopo.events.on, made from what the
// core already knows: system idle time, Kopo being petted, and the clock.

import type { KopoEventMap } from '@kopo/plugin-api/api'
import type { CoreBus } from './core-events'

// The user counts as away after this long without mouse or keyboard input.
export const idleAfterSeconds = 120

export interface IdleState {
  idle: boolean
}

// Feeds the system idle time; tells when the user went away or came back.
export function stepIdle(
  state: IdleState,
  idleSeconds: number,
  threshold = idleAfterSeconds,
): { state: IdleState; event?: 'idle.started' | 'idle.ended' } {
  const idle = idleSeconds >= threshold
  if (idle === state.idle) return { state }
  return { state: { idle }, event: idle ? 'idle.started' : 'idle.ended' }
}

// Time until the next whole minute of the clock, never 0.
export function msToNextMinute(now: number): number {
  return 60000 - (now % 60000) || 60000
}

export interface PluginEventsOptions {
  bus: CoreBus
  // Seconds since the last mouse or keyboard input (powerMonitor).
  systemIdleSeconds(): number
  send<E extends keyof KopoEventMap>(name: E, payload: KopoEventMap[E]): void
  now?: () => number
}

export function startPluginEvents(options: PluginEventsOptions): () => void {
  const now = options.now ?? Date.now
  let idle: IdleState = { idle: false }
  const idleTimer = setInterval(() => {
    const result = stepIdle(idle, options.systemIdleSeconds())
    idle = result.state
    if (result.event) options.send(result.event, { at: now() })
  }, 5000)

  let minuteTimer: ReturnType<typeof setTimeout>
  function scheduleMinute(): void {
    minuteTimer = setTimeout(() => {
      options.send('time.minute', { at: now() })
      scheduleMinute()
    }, msToNextMinute(now()))
  }
  scheduleMinute()

  const offPetted = options.bus.on('kopo.petted', ({ at }) => options.send('kopo.petted', { at }))

  return () => {
    clearInterval(idleTimer)
    clearTimeout(minuteTimer)
    offPetted()
  }
}
