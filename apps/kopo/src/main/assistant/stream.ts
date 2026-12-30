// Sends one request and reads the streamed reply, passing text on as it
// comes. The fetch function is given, so tests use simulated answers and the
// app uses the assistant's guarded session (guarded-fetch.ts).

import type { AssistantError, TestResult } from '../../shared/assistant/chat'
import { errorFromFailure, errorFromResponse } from './errors'
import type {
  Provider,
  ProviderConfig,
  ProviderRequest,
  ToolCallRequest,
  ToolSpec,
  Turn,
} from './providers'
import { createSseParser } from './sse'

export type FetchFn = (
  url: string,
  init: {
    method: string
    headers: Record<string, string>
    body?: string | Uint8Array<ArrayBuffer>
    signal?: AbortSignal
  },
) => Promise<Response>

export type ReplyResult =
  // `calls`: the tools the model asked for, to run before it goes on; `raw`
  // is the provider's record of this reply, sent back with their results.
  | { ok: true; cut: boolean; text: string; calls: ToolCallRequest[]; raw: unknown }
  // `stopped`: the signal was aborted (the user stopped it).
  | { ok: false; stopped: true }
  | { ok: false; stopped: false; error: AssistantError }

// Error bodies are read up to this many characters.
const maxErrorText = 20_000
// A stream that sends nothing for this long is given up.
export const idleTimeoutMs = 60_000

async function send(
  fetch: FetchFn,
  request: ProviderRequest,
  signal: AbortSignal,
): Promise<Response> {
  return fetch(request.url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal,
  })
}

async function errorText(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, maxErrorText)
  } catch {
    return ''
  }
}

export interface ReplyOptions {
  fetch: FetchFn
  provider: Provider
  config: ProviderConfig
  system: string
  turns: readonly Turn[]
  tools?: readonly ToolSpec[]
  signal: AbortSignal
  onText(text: string): void
  // The model does not take `config.effort`: the reply came without it.
  onEffortRefused?(): void
  idleMs?: number
}

// Whether a refused request is worth sending again without the effort: the
// answer names it, or is a refusal that nothing else explains.
function maybeEffort(status: number, text: string): boolean {
  if (status !== 400 && status !== 422) return false
  if (/reasoning|effort|thinking/i.test(text)) return true
  const { kind } = errorFromResponse(status, text)
  return kind !== 'invalidKey' && kind !== 'quota' && kind !== 'model'
}

export async function streamReply(options: ReplyOptions): Promise<ReplyResult> {
  const { provider, signal } = options
  // Aborted by the user, or by the idle timer below.
  const inner = new AbortController()
  let idle = false
  const abort = () => inner.abort()
  signal.addEventListener('abort', abort)
  let timer: ReturnType<typeof setTimeout> | undefined
  const wait = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      idle = true
      inner.abort()
    }, options.idleMs ?? idleTimeoutMs)
  }
  const stopped = (): ReplyResult =>
    idle
      ? { ok: false, stopped: false, error: { kind: 'network', detail: 'timeout' } }
      : { ok: false, stopped: true }

  try {
    wait()
    const ask = (config: ProviderConfig) =>
      send(
        options.fetch,
        provider.chat(config, options.system, options.turns, options.tools),
        inner.signal,
      )
    let response: Response
    try {
      response = await ask(options.config)
      if (!response.ok) {
        const refusal = await errorText(response)
        const failed = errorFromResponse(response.status, refusal)
        if (!options.config.effort || !maybeEffort(response.status, refusal)) {
          return { ok: false, stopped: false, error: failed }
        }
        wait()
        response = await ask({ ...options.config, effort: undefined })
        if (!response.ok) return { ok: false, stopped: false, error: failed }
        options.onEffortRefused?.()
      }
    } catch (error) {
      if (inner.signal.aborted) return stopped()
      return { ok: false, stopped: false, error: errorFromFailure(error) }
    }
    if (!response.body) return { ok: false, stopped: false, error: { kind: 'unknown' } }

    const parser = createSseParser()
    const decoder = new TextDecoder()
    const reader = response.body.getReader()
    const read = provider.reader()
    let cut = false
    let text = ''
    let raw: unknown
    const calls: ToolCallRequest[] = []
    let done = false
    const handle = (events: ReturnType<typeof parser.push>): ReplyResult | undefined => {
      for (const event of events) {
        for (const step of read(event)) {
          if (step.type === 'text' && step.text) {
            text += step.text
            options.onText(step.text)
          } else if (step.type === 'toolCall') calls.push(step.call)
          else if (step.type === 'raw') raw = step.value
          else if (step.type === 'cut') cut = true
          else if (step.type === 'done') done = true
          else if (step.type === 'error') return { ok: false, stopped: false, error: step.error }
        }
      }
      return undefined
    }
    try {
      while (!done) {
        wait()
        const chunk = await reader.read()
        if (chunk.done) break
        const failed = handle(parser.push(decoder.decode(chunk.value, { stream: true })))
        if (failed) return failed
      }
      if (!done) {
        const failed = handle(parser.push(decoder.decode()).concat(parser.end()))
        if (failed) return failed
      }
    } catch (error) {
      if (inner.signal.aborted) return stopped()
      return { ok: false, stopped: false, error: errorFromFailure(error) }
    } finally {
      reader.cancel().catch(() => undefined)
    }
    // A stream that ended without a word is an error, not an empty reply.
    if (!text && calls.length === 0)
      return { ok: false, stopped: false, error: { kind: 'unknown', detail: 'empty reply' } }
    return { ok: true, cut, text, calls, raw }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

// Lists the provider's models: checks the address and the key without
// spending anything, and says whether the chosen model is there. Servers
// that do not list models answer `modelFound: null` when the key is fine.
export async function testConnection(
  fetch: FetchFn,
  provider: Provider,
  config: ProviderConfig,
  timeoutMs = 15_000,
): Promise<TestResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await send(fetch, provider.models(config), controller.signal)
    if (!response.ok) {
      const error = errorFromResponse(response.status, await errorText(response))
      // Some local servers have no models list: the address answers, which is enough.
      if (response.status === 404 && error.kind === 'model') return { ok: true, modelFound: null }
      return { ok: false, error }
    }
    let body: unknown
    try {
      body = await response.json()
    } catch {
      return { ok: true, modelFound: null }
    }
    const ids = provider.modelIds(body)
    if (ids.length === 0) return { ok: true, modelFound: null }
    return { ok: true, modelFound: ids.includes(config.model.replace(/^models\//, '')) }
  } catch (error) {
    if (controller.signal.aborted)
      return { ok: false, error: { kind: 'network', detail: 'timeout' } }
    return { ok: false, error: errorFromFailure(error) }
  } finally {
    clearTimeout(timer)
  }
}
