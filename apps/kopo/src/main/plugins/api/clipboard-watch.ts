// kopo.clipboard.onChange: the core reads the clipboard text once a second,
// only while at least one page listens, and tells the listeners when it
// changed. Pages are known by their webContents id.

export interface ClipboardWatch {
  watch(owner: number, send: (text: string) => void): Promise<void>
  unwatch(owner: number): void
  stop(): void
}

export interface ClipboardWatchOptions {
  readText(): Promise<string>
  intervalMs?: number
  timers?: { setInterval: typeof setInterval; clearInterval: typeof clearInterval }
}

export function createClipboardWatch(options: ClipboardWatchOptions): ClipboardWatch {
  const timers = options.timers ?? globalThis
  const listeners = new Map<number, (text: string) => void>()
  let timer: ReturnType<typeof setInterval> | undefined
  let last = ''
  let reading = false

  async function poll(): Promise<void> {
    // A slow read must not pile up.
    if (reading) return
    reading = true
    try {
      const text = await options.readText()
      if (text === last || listeners.size === 0) return
      last = text
      for (const send of listeners.values()) send(text)
    } catch {
      // The clipboard can be busy with another app; try again next time.
    } finally {
      reading = false
    }
  }

  function stopTimer(): void {
    if (timer === undefined) return
    timers.clearInterval(timer)
    timer = undefined
  }

  return {
    async watch(owner, send) {
      const first = listeners.size === 0
      listeners.set(owner, send)
      if (!first || timer !== undefined) return
      // Only changes from now on count.
      last = await options.readText().catch(() => '')
      if (listeners.size > 0 && timer === undefined) {
        timer = timers.setInterval(() => void poll(), options.intervalMs ?? 1000)
      }
    },
    unwatch(owner) {
      listeners.delete(owner)
      if (listeners.size === 0) stopTimer()
    },
    stop() {
      listeners.clear()
      stopTimer()
    },
  }
}
