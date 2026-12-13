// The timer itself, as plain data and pure functions, so it can be tested
// without Kopo. The state is kept in kopo.storage under "timer"; the main
// script and the panel both read and write it.

/**
 * @typedef {{ status: 'running', endsAt: number, durationMs: number }} Running
 * @typedef {{ status: 'paused', remainingMs: number, durationMs: number }} Paused
 * @typedef {Running | Paused | null} TimerState
 */

export const maxMinutes = 99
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

// The panel shows and edits minutes and seconds as four digits, so a
// timer is at most 99:59 there.
export const maxPanelMs = (99 * 60 + 59) * 1000
const digitLimits = [9, 9, 5, 9]

/**
 * The four digits of mm:ss for a duration, seconds rounded up, capped at
 * 99:59.
 * @param {number} ms
 * @returns {[number, number, number, number]}
 */
export function digitsOf(ms) {
  const total = Math.ceil(Math.min(Math.max(0, ms), maxPanelMs) / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return [Math.floor(minutes / 10), minutes % 10, Math.floor(seconds / 10), seconds % 10]
}

/**
 * The duration with one digit turned up or down by one. A digit goes round
 * (9 then 0, 5 then 0 for the tens of seconds) without touching the others,
 * like the wheels of a kitchen timer.
 * @param {number} ms
 * @param {number} index 0 to 3, left to right
 * @param {1 | -1} step
 */
export function stepDigit(ms, index, step) {
  const digits = digitsOf(ms)
  const limit = digitLimits[index]
  const digit = digits[index]
  if (limit === undefined || digit === undefined) return ms
  digits[index] = (digit + step + limit + 1) % (limit + 1)
  const [m1, m2, s1, s2] = digits
  return ((m1 * 10 + m2) * 60 + s1 * 10 + s2) * 1000
}

/**
 * The timer as Kopo's assistant reads it (the "status" tool).
 * @param {TimerState} state
 * @param {number} now
 * @returns {Record<string, string | number>}
 */
export function describeState(state, now) {
  if (!state) return { timer: 'none' }
  return {
    timer: state.status,
    secondsLeft: Math.ceil(remaining(state, now) / 1000),
    lengthMinutes: Math.round(state.durationMs / 6000) / 10,
  }
}

/**
 * The length the assistant asked for, in milliseconds: minutes and seconds,
 * either may be left out. Undefined when it is 0 or longer than the panel
 * allows (99:59).
 * @param {unknown} minutes
 * @param {unknown} seconds
 */
export function toolDuration(minutes, seconds) {
  const whole = (/** @type {unknown} */ value) =>
    value === undefined
      ? 0
      : typeof value === 'number' && Number.isInteger(value) && value >= 0
        ? value
        : NaN
  const ms = (whole(minutes) * 60 + whole(seconds)) * 1000
  return Number.isFinite(ms) && ms > 0 && ms <= maxPanelMs ? ms : undefined
}
