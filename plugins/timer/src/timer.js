// The timer itself, as plain data and pure functions, so it can be tested
// without Kopo. The state is kept in kopo.storage under "timer"; the main
// script and the panel both read and write it.

/**
 * @typedef {{ status: 'running', endsAt: number, durationMs: number }} Running
 * @typedef {{ status: 'paused', remainingMs: number, durationMs: number }} Paused
 * @typedef {Running | Paused | null} TimerState
 */

export const minMinutes = 1
export const maxMinutes = 600
const maxMs = maxMinutes * 60_000

/**
 * @param {unknown} value
 * @returns {value is number}
 */
const isMs = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0

/**
 * The state read back from storage. Anything that is not a timer counts as
 * no timer, so a broken value never sticks.
 * @param {unknown} raw
 * @returns {TimerState}
 */
export function parseState(raw) {
  if (typeof raw !== 'object' || raw === null) return null
  const value = /** @type {Record<string, unknown>} */ (raw)
  const durationMs = value['durationMs']
  if (!isMs(durationMs) || durationMs === 0 || durationMs > maxMs) return null
  const endsAt = value['endsAt']
  if (value['status'] === 'running' && isMs(endsAt)) {
    return { status: 'running', endsAt, durationMs }
  }
  const remainingMs = value['remainingMs']
  if (value['status'] === 'paused' && isMs(remainingMs) && remainingMs <= durationMs) {
    return { status: 'paused', remainingMs, durationMs }
  }
  return null
}

/**
 * @param {number} durationMs
 * @param {number} now
 * @returns {Running}
 */
export function start(durationMs, now) {
  return { status: 'running', endsAt: now + durationMs, durationMs }
}

/**
 * @param {TimerState} state
 * @param {number} now
 * @returns {TimerState}
 */
export function pause(state, now) {
  if (state?.status !== 'running') return state
  return { status: 'paused', remainingMs: remaining(state, now), durationMs: state.durationMs }
}

/**
 * @param {TimerState} state
 * @param {number} now
 * @returns {TimerState}
 */
export function resume(state, now) {
  if (state?.status !== 'paused') return state
  return { status: 'running', endsAt: now + state.remainingMs, durationMs: state.durationMs }
}

/**
 * Milliseconds left, never below 0. No timer: 0.
 * @param {TimerState} state
 * @param {number} now
 */
export function remaining(state, now) {
  if (!state) return 0
  if (state.status === 'paused') return state.remainingMs
  return Math.max(0, state.endsAt - now)
}

/**
 * Whether a running timer has reached its end.
 * @param {TimerState} state
 * @param {number} now
 */
export function isDone(state, now) {
  return state?.status === 'running' && state.endsAt <= now
}

/**
 * Whether two states are the same timer at the same point, so the main
 * script only clears the timer it saw finish, not one started meanwhile.
 * @param {TimerState} a
 * @param {TimerState} b
 */
export function sameState(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Time left as a clock: "4:05", "25:00", "1:02:03". Seconds are rounded up,
 * so the clock shows 0:00 only at the end.
 * @param {number} ms
 */
export function clock(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`
}

/**
 * A duration the way Kopo says it: "45 s", "25 min", "1 h", "1 h 30 min".
 * Rounded up to the minute from one minute on.
 * @param {number} ms
 */
export function spoken(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.ceil(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${minutes} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/**
 * Minutes typed by the user, as milliseconds, or undefined when the text is
 * not a number of minutes between 1 and 600. Accepts "2,5" and "2.5".
 * @param {string} text
 * @returns {number | undefined}
 */
export function minutesFromInput(text) {
  const trimmed = text.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return undefined
  const minutes = Number(trimmed)
  if (minutes < minMinutes || minutes > maxMinutes) return undefined
  return Math.round(minutes * 60) * 1000
}
