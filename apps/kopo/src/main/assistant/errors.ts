// Turns what providers answer when something goes wrong into a few kinds the
// chat can explain. Providers word their errors differently, so this looks
// at the HTTP status first, then at the error's type or code, then at its
// message. Pure.

import type { AssistantError, AssistantErrorKind } from '../../shared/assistant/chat'

// Provider messages are shown small under the error, so they stay short.
const maxDetail = 300

function detail(message: string | undefined): string | undefined {
  const text = message?.replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  return text.length > maxDetail ? `${text.slice(0, maxDetail - 1)}…` : text
}

// Error type or code names, as Anthropic, OpenAI, Mistral, Gemini and the
// usual local servers write them.
export function kindFromCode(code: string): AssistantErrorKind | undefined {
  const name = code.toLowerCase()
  if (/auth|api_key|apikey|permission|unauthenticated|invalid_key|forbidden/.test(name)) {
    return 'invalidKey'
  }
  if (/quota|rate_limit|billing|credit|insufficient|exhausted|too_many/.test(name)) return 'quota'
  if (/not_found|model_not|no_such_model|unknown_model/.test(name)) return 'model'
  if (/overload|server_error|api_error|unavailable|internal|timeout/.test(name)) return 'server'
  return undefined
}

function kindFromMessage(message: string): AssistantErrorKind | undefined {
  const text = message.toLowerCase()
  if (/api key|api_key|apikey|unauthori[sz]ed|authentication/.test(text)) return 'invalidKey'
  if (/quota|rate limit|credit|billing/.test(text)) return 'quota'
  if (/model/.test(text) && /not found|does not exist|unknown|not exist|invalid model/.test(text)) {
    return 'model'
  }
  return undefined
}

// The fields providers put their error in: `{ error: { type, code, status,
// message } }`, `{ error: "text" }`, `{ message }`, or a list of those
// (Gemini sometimes answers with an array).
export function readErrorBody(body: unknown): { codes: string[]; message?: string } {
  const value = Array.isArray(body) ? (body[0] as unknown) : body
  if (typeof value !== 'object' || value === null) return { codes: [] }
  const record = value as Record<string, unknown>
  const inner = record['error']
  if (typeof inner === 'string') return { codes: [], message: inner }
  const source =
    typeof inner === 'object' && inner !== null ? (inner as Record<string, unknown>) : record
  const codes = ['type', 'code', 'status']
    .map((field) => source[field])
    .filter((code): code is string => typeof code === 'string')
  const message = source['message']
  return { codes, message: typeof message === 'string' ? message : undefined }
}

// An error found in the stream or in a parsed body.
export function errorFrom(body: unknown, status?: number): AssistantError {
  const { codes, message } = readErrorBody(body)
  let kind: AssistantErrorKind | undefined
  // A quota or key problem named in the body says more than the status: some
  // providers answer 400 for a bad key, or 403 when the credit is gone.
  for (const code of codes) kind ??= kindFromCode(code)
  if (message) kind ??= kindFromMessage(message)
  if (status !== undefined) kind ??= kindFromStatus(status)
  return { kind: kind ?? 'unknown', detail: detail(message) }
}

export function kindFromStatus(status: number): AssistantErrorKind | undefined {
  if (status === 401 || status === 403) return 'invalidKey'
  if (status === 402 || status === 429) return 'quota'
  if (status === 404) return 'model'
  if (status >= 500) return 'server'
  return undefined
}

// An HTTP answer that was not a success, from its status and body text.
export function errorFromResponse(status: number, text: string): AssistantError {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    body = undefined
  }
  if (body !== undefined) return errorFrom(body, status)
  return { kind: kindFromStatus(status) ?? 'unknown', detail: detail(text.slice(0, maxDetail)) }
}

// A request that never got an answer. Electron's network errors are named
// like "net::ERR_INTERNET_DISCONNECTED"; Node's like "ECONNREFUSED".
export function errorFromFailure(error: unknown): AssistantError {
  const message =
    error instanceof Error ? `${error.message} ${String(error.cause ?? '')}` : String(error)
  if (/ERR_BLOCKED_BY_CLIENT|redirect/i.test(message)) return { kind: 'blocked' }
  return { kind: 'network', detail: detail(message.match(/(net::)?ERR_[A-Z_]+|E[A-Z]{4,}/)?.[0]) }
}
