// Optional global keyboard activity, through `uiohook-napi`. The listener never
// looks at the native event: only the time of the key press leaves this file.
// If the module is missing or fails to start, keyboard activity is simply off.

export interface KeyHook {
  on(event: 'keydown', listener: () => void): unknown
  removeListener(event: 'keydown', listener: () => void): unknown
  start(): void
  stop(): void
}

export type LoadKeyHook = () => Promise<KeyHook>

const loadUiohook: LoadKeyHook = async () => (await import('uiohook-napi')).uIOhook

// Resolves to a stop function, or undefined when the hook is not available.
export async function startKeyboardActivity(
  onKey: (at: number) => void,
  load: LoadKeyHook = loadUiohook,
  now: () => number = Date.now,
): Promise<(() => void) | undefined> {
  let hook: KeyHook
  try {
    hook = await load()
  } catch {
    return undefined
  }

  // No parameter on purpose: the key code is never read.
  const listener = (): void => onKey(now())
  try {
    hook.on('keydown', listener)
    hook.start()
  } catch {
    hook.removeListener('keydown', listener)
    return undefined
  }

  return () => {
    hook.removeListener('keydown', listener)
    try {
      hook.stop()
    } catch {
      // Already stopped, nothing to do.
    }
  }
}
