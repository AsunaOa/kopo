// Optional global input activity, through `uiohook-napi`: key presses and
// mouse button presses. The listeners never look at the native event: only
// the time of each press leaves this file, never the key, the button or where.
// If the module is missing or fails to start, this activity is simply off.

export type HookEvent = 'keydown' | 'mousedown'

export interface ActivityHook {
  on(event: 'keydown', listener: () => void): unknown
  on(event: 'mousedown', listener: () => void): unknown
  removeListener(event: 'keydown', listener: () => void): unknown
  removeListener(event: 'mousedown', listener: () => void): unknown
  start(): void
  stop(): void
}

export type LoadActivityHook = () => Promise<ActivityHook>

export interface ActivityListeners {
  onKey(at: number): void
  // Used to close the arc menu on a click elsewhere.
  onMousePress(at: number): void
}

const loadUiohook: LoadActivityHook = async () => (await import('uiohook-napi')).uIOhook

// Resolves to a stop function, or undefined when the hook is not available.
export async function startActivityHook(
  listeners: ActivityListeners,
  load: LoadActivityHook = loadUiohook,
  now: () => number = Date.now,
): Promise<(() => void) | undefined> {
  let hook: ActivityHook
  try {
    hook = await load()
  } catch {
    return undefined
  }

  // No parameters on purpose: the native event is never read.
  const onKey = (): void => listeners.onKey(now())
  const onMouse = (): void => listeners.onMousePress(now())
  const remove = (): void => {
    hook.removeListener('keydown', onKey)
    hook.removeListener('mousedown', onMouse)
  }
  try {
    hook.on('keydown', onKey)
    hook.on('mousedown', onMouse)
    hook.start()
  } catch {
    remove()
    return undefined
  }

  return () => {
    remove()
    try {
      hook.stop()
    } catch {
      // Already stopped, nothing to do.
    }
  }
}
