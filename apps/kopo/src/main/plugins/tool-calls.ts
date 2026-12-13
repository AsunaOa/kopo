// Tool calls on their way to a plugin's runtime: each gets an id, waits for
// the answer from that plugin only, and fails after a while or when the
// plugin stops. Pure, so it can be tested.

import { isJson } from './api/args'

export type ToolOutcome = { ok: true; value: unknown } | { ok: false; error: string }

// The longest answer a tool may give, once stringified.
export const maxToolResult = 20_000
export const toolTimeoutMs = 30_000

interface Pending {
  pluginId: string
  settle(outcome: ToolOutcome): void
  timer: ReturnType<typeof setTimeout>
}

export interface ToolCalls {
  start(pluginId: string, timeoutMs?: number): { callId: string; result: Promise<ToolOutcome> }
  // An answer from a plugin page. Only the plugin the call went to can
  // answer it; returns false otherwise.
  answer(pluginId: string, callId: unknown, ok: unknown, value: unknown): boolean
  // The plugin stopped: its calls fail.
  failAll(pluginId: string, error: string): void
}

export function createToolCalls(newId: () => string = () => crypto.randomUUID()): ToolCalls {
  const pending = new Map<string, Pending>()

  function finish(callId: string, outcome: ToolOutcome): void {
    const call = pending.get(callId)
    if (!call) return
    pending.delete(callId)
    clearTimeout(call.timer)
    call.settle(outcome)
  }

  return {
    start(pluginId, timeoutMs = toolTimeoutMs) {
      const callId = newId()
      const result = new Promise<ToolOutcome>((settle) => {
        const timer = setTimeout(
          () => finish(callId, { ok: false, error: 'The plugin did not answer in time.' }),
          timeoutMs,
        )
        pending.set(callId, { pluginId, settle, timer })
      })
      return { callId, result }
    },
    answer(pluginId, callId, ok, value) {
      if (typeof callId !== 'string') return false
      const call = pending.get(callId)
      if (!call || call.pluginId !== pluginId) return false
      if (ok !== true) {
        const message =
          typeof value === 'string' && value ? value.slice(0, 500) : 'The tool failed.'
        finish(callId, { ok: false, error: message })
        return true
      }
      const answer = value === undefined ? null : value
      if (!isJson(answer)) {
        finish(callId, { ok: false, error: 'The tool did not answer with JSON.' })
      } else if (JSON.stringify(answer).length > maxToolResult) {
        finish(callId, { ok: false, error: 'The tool answered with too much data.' })
      } else {
        finish(callId, { ok: true, value: answer })
      }
      return true
    },
    failAll(pluginId, error) {
      for (const [callId, call] of [...pending]) {
        if (call.pluginId === pluginId) finish(callId, { ok: false, error })
      }
    },
  }
}
