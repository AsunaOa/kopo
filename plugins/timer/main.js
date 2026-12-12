// Timer: the main script. It starts a quick timer from the arc menu, and
// watches the timer kept in storage (started here or from the panel) to say
// when it is done. It starts with Kopo, so a timer still runs after a restart.

import { isDone, parseState, remaining, sameState, spoken, start } from './src/timer.js'
import { text } from './src/strings.js'

const key = 'timer'

async function load() {
  return parseState(await kopo.storage.get(key))
}

let checking = false

async function check() {
  if (checking) return
  checking = true
  try {
    const state = await load()
    if (!state || !isDone(state, Date.now())) return
    // Read again: the panel may have changed the timer in the meantime.
    if (!sameState(state, await load())) return
    await kopo.storage.remove(key)
    await finish(state.durationMs)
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
  await kopo.ui.setExpression('focused', 2000)
})

const run = () => {
  check().catch((error) => console.error(error))
}
kopo.timers.setInterval(run, 1000)
run()
