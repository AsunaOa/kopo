// The three kinds of provider behind one interface: how to ask for a
// streamed reply, how to read each streamed event, and how to list models
// (used to test the connection without spending anything). Pure: requests
// are built as plain objects and sent elsewhere.
//
// - Anthropic: Messages API, POST /messages, API version 2026-10-21.
// - OpenAI: Responses API, POST /responses, with store off.
// - OpenAI-compatible: Chat Completions, POST /chat/completions, which
//   Mistral, Gemini and local servers (Ollama, LM Studio, llama.cpp) speak.

import type { AssistantError } from '../../shared/assistant/chat'
import type { ProviderKind } from '../../shared/assistant/settings'
import { errorFrom } from './errors'
import type { SseEvent } from './sse'

export interface ProviderConfig {
  // Without a trailing slash.
  baseUrl: string
  apiKey: string
  model: string
}

export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

export interface ProviderRequest {
  url: string
  method: 'GET' | 'POST'
  headers: Record<string, string>
  body?: string
}

// What one streamed event means.
export type StreamStep =
  | { type: 'text'; text: string }
  // The reply stops before its end (length limit, refusal).
  | { type: 'cut' }
  | { type: 'done' }
  | { type: 'error'; error: AssistantError }
  | { type: 'skip' }

export interface Provider {
  chat(config: ProviderConfig, system: string, turns: readonly Turn[]): ProviderRequest
  read(event: SseEvent): StreamStep[]
  models(config: ProviderConfig): ProviderRequest
  // The model ids in a models list answer.
  modelIds(body: unknown): string[]
}

// Enough for a few paragraphs, and for the thinking newer models do first.
export const maxOutputTokens = 4096

const json = { 'content-type': 'application/json' }

function parse(data: string): unknown {
  try {
    return JSON.parse(data)
  } catch {
    return undefined
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function ids(body: unknown): string[] {
  const data = record(body)['data'] ?? record(body)['models']
  if (!Array.isArray(data)) return []
  return data
    .map((item) => record(item)['id'] ?? record(item)['name'])
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.replace(/^models\//, ''))
}

const skip: StreamStep[] = [{ type: 'skip' }]

// Claude 5 models think before they answer; a low effort keeps chat replies quick.
function anthropicEffort(model: string): { output_config?: { effort: 'low' } } {
  return /^claude-(fable|mythos|opus|sonnet|haiku)-5/.test(model)
    ? { output_config: { effort: 'low' } }
    : {}
}

export const anthropic: Provider = {
  chat(config, system, turns) {
    return {
      url: `${config.baseUrl}/messages`,
      method: 'POST',
      headers: { ...json, 'x-api-key': config.apiKey, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxOutputTokens,
        system,
        messages: turns.map((turn) => ({ role: turn.role, content: turn.text })),
        stream: true,
        ...anthropicEffort(config.model),
      }),
    }
  },
  read({ data }) {
    const value = record(parse(data))
    switch (value['type']) {
      case 'content_block_delta': {
        const delta = record(value['delta'])
        return delta['type'] === 'text_delta' && typeof delta['text'] === 'string'
          ? [{ type: 'text', text: delta['text'] }]
          : skip
      }
      case 'message_delta': {
        const reason = record(value['delta'])['stop_reason']
        return reason === 'max_tokens' || reason === 'refusal' ? [{ type: 'cut' }] : skip
      }
      case 'message_stop':
        return [{ type: 'done' }]
      case 'error':
        return [{ type: 'error', error: errorFrom(value) }]
      default:
        return skip
    }
  },
  models(config) {
    return {
      url: `${config.baseUrl}/models?limit=1000`,
      method: 'GET',
      headers: { 'x-api-key': config.apiKey, 'anthropic-version': '2026-10-21' },
    }
  },
  modelIds: ids,
}

const bearer = (config: ProviderConfig) => ({ authorization: `Bearer ${config.apiKey}` })

export const openai: Provider = {
  chat(config, system, turns) {
    return {
      url: `${config.baseUrl}/responses`,
      method: 'POST',
      headers: { ...json, ...bearer(config) },
      body: JSON.stringify({
        model: config.model,
        instructions: system,
        input: turns.map((turn) => ({ role: turn.role, content: turn.text })),
        max_output_tokens: maxOutputTokens,
        // Conversations stay on this computer, not on OpenAI's side.
        store: false,
        stream: true,
      }),
    }
  },
  read({ data }) {
    const value = record(parse(data))
    switch (value['type']) {
      case 'response.output_text.delta':
        return typeof value['delta'] === 'string' ? [{ type: 'text', text: value['delta'] }] : skip
      case 'response.completed':
        return [{ type: 'done' }]
      case 'response.incomplete':
        return [{ type: 'cut' }, { type: 'done' }]
      case 'response.failed':
        return [{ type: 'error', error: errorFrom(record(value['response'])) }]
      case 'error':
        return [{ type: 'error', error: errorFrom({ error: value }) }]
      default:
        return skip
    }
  },
  models(config) {
    return { url: `${config.baseUrl}/models`, method: 'GET', headers: bearer(config) }
  },
  modelIds: ids,
}

// Some servers send content as a list of parts instead of a string.
function deltaText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((part) => {
      const text = record(part)['text']
      return typeof text === 'string' ? text : ''
    })
    .join('')
}

export const openaiCompatible: Provider = {
  chat(config, system, turns) {
    return {
      url: `${config.baseUrl}/chat/completions`,
      method: 'POST',
      headers: { ...json, ...bearer(config) },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: system },
          ...turns.map((turn) => ({ role: turn.role, content: turn.text })),
        ],
        max_tokens: maxOutputTokens,
        stream: true,
      }),
    }
  },
  read({ data }) {
    if (data.trim() === '[DONE]') return [{ type: 'done' }]
    const value = parse(data)
    if (value === undefined) return skip
    if (record(value)['error'] !== undefined) return [{ type: 'error', error: errorFrom(value) }]
    const choices = record(value)['choices']
    const choice = record(Array.isArray(choices) ? choices[0] : undefined)
    const steps: StreamStep[] = []
    const text = deltaText(record(choice['delta'])['content'])
    if (text) steps.push({ type: 'text', text })
    const reason = choice['finish_reason']
    if (reason === 'length' || reason === 'content_filter') steps.push({ type: 'cut' })
    return steps.length > 0 ? steps : skip
  },
  models(config) {
    return { url: `${config.baseUrl}/models`, method: 'GET', headers: bearer(config) }
  },
  modelIds: ids,
}

export const providers: Readonly<Record<ProviderKind, Provider>> = {
  anthropic,
  openai,
  'openai-compatible': openaiCompatible,
}
