// Timer: the main script. It starts a quick timer from the arc menu, and
// watches the timer kept in storage (started here or from the panel): while
// it runs, Kopo shows the time left in a small bubble and waits, tapping its
// foot; when it is done, Kopo says so. It starts with Kopo, so a timer still
// runs after a restart.

import {
  clock,
  describeState,
  isDone,
  parseState,
  remaining,
  sameState,
  spoken,
  start,
  toolDuration,
} from './src/timer.js'
import { text } from './src/strings.js'

const key = 'timer'

async function load() {
  return parseState(await kopo.storage.get(key))
}

// What Kopo shows now, so it is only sent when it changes.
/** @type {string | null} */
let shownStatus = null
/** @type {'waiting' | null} */
let shownActivity = null

/**
 * @param {string | null} status
 * @param {'waiting' | null} activity
 */
async function show(status, activity) {
  if (status !== shownStatus) {
    shownStatus = status
    await kopo.ui.setStatus(status)
  }
  if (activity !== shownActivity) {
    shownActivity = activity
    await kopo.ui.setActivity(activity)
  }
}

let checking = false

async function check() {
  if (checking) return
  checking = true
  try {
    const now = Date.now()
    const state = await load()
    if (state && isDone(state, now)) {
      // Read again: the panel may have changed the timer in the meantime.
      if (!sameState(state, await load())) return
      await kopo.storage.remove(key)
      await show(null, null)
      await finish(state.durationMs)
    } else if (state?.status === 'running') {
      await show(clock(remaining(state, now)), 'waiting')
    } else if (state?.status === 'paused') {
      await show(await text('pausedStatus', { time: clock(state.remainingMs) }), null)
    } else {
      await show(null, null)
    }
  } finally {
    checking = false
  }
}

/** @param {number} durationMs */
async function finish(durationMs) {
  await kopo.ui.say(await text('done'), { durationMs: 8000 })
  await kopo.ui.setExpression('surprised', 3000)
  if ((await kopo.settings.get('notify')) !== true) return
  try {
    await kopo.notifications.show(
      await text('title'),
      await text('notifyBody', { time: spoken(durationMs) }),
    )
  } catch (error) {
    // The user may have taken back the notifications permission.
    console.warn(`No notification: ${error instanceof Error ? error.message : String(error)}`)
  }
}

kopo.actions.onInvoke('quick', async () => {
  const now = Date.now()
  const state = await load()
  if (state?.status === 'running') {
    await kopo.ui.say(await text('left', { time: spoken(remaining(state, now)) }))
    return
  }
  if (state?.status === 'paused') {
    await kopo.ui.say(await text('pausedLeft', { time: spoken(state.remainingMs) }))
    return
  }
  const minutes = Number(await kopo.settings.get('minutes'))
  const durationMs = minutes * 60_000
  await kopo.storage.set(key, start(durationMs, now))
  await kopo.ui.say(await text('started', { time: spoken(durationMs) }))
  await check()
})

// Tools for Kopo's assistant. The core checked the input against the
// manifest, and the user confirmed start and stop.
kopo.tools.onCall('start', async ({ input }) => {
  const now = Date.now()
  const state = await load()
  if (state) {
    throw new Error(
      `A timer is already ${state.status}, with ${spoken(remaining(state, now))} left.`,
    )
  }
  const durationMs = toolDuration(input['minutes'], input['seconds'])
  if (durationMs === undefined) throw new Error('Give a length from 1 second to 99 min 59 s.')
  await kopo.storage.set(key, start(durationMs, now))
  await check()
  return { started: true, length: spoken(durationMs) }
})

kopo.tools.onCall('status', async () => describeState(await load(), Date.now()))

kopo.tools.onCall('stop', async () => {
  const state = await load()
  if (!state) throw new Error('No timer runs.')
  await kopo.storage.remove(key)
  await check()
  return { stopped: true, secondsLeft: Math.ceil(remaining(state, Date.now()) / 1000) }
})

// Four times a second, so the bubble turns over close to each second. Only
// changes reach the core.
const run = () => {
  check().catch((error) => console.error(error))
}
kopo.timers.setInterval(run, 250)
run()
