// The three kinds of provider behind one interface: how to ask for a
// streamed reply (with the tools Kopo may use), how to read the stream, and
// how to list models (used to test the connection without spending
// anything). Pure: requests are built as plain objects and sent elsewhere.
//
// - Anthropic: Messages API, POST /messages, API version 2026-10-21.
// - OpenAI: Responses API, POST /responses, with store off.
// - OpenAI-compatible: Chat Completions, POST /chat/completions, which
//   Mistral, Gemini and local servers (Ollama, LM Studio, llama.cpp) speak.
//
// A reply that calls tools comes back with `raw`: the provider's own record
// of that reply (thinking blocks, reasoning items, tool call objects with
// their signatures), which goes back unchanged in the next request, as the
// providers ask.

import type { AssistantError } from '../../shared/assistant/chat'
import type { ProviderKind } from '../../shared/assistant/settings'
import type { Effort } from './effort'
import { errorFrom } from './errors'
import type { SseEvent } from './sse'

export interface ProviderConfig {
  // Without a trailing slash.
  baseUrl: string
  apiKey: string
  model: string
  // How much the model may think first (effort.ts). Left out when it does not
  // take the setting.
  effort?: Effort
}

// A tool as the model sees it.
export interface ToolSpec {
  // Letters, digits, "_" and "-", 64 at most.
  name: string
  description: string
  // A JSON schema of an object.
  parameters: Record<string, unknown>
}

// A tool call the model asked for. `arguments` is the JSON text it wrote.
export interface ToolCallRequest {
  id: string
  name: string
  arguments: string
}

export interface ToolResult {
  id: string
  name: string
  content: string
  isError: boolean
}

export type Turn =
  | { role: 'user'; text: string }
  // `raw` is the provider's own record of this reply, replayed as it is.
  | { role: 'assistant'; text: string; raw?: unknown }
  | { role: 'tool'; results: ToolResult[] }

export interface ProviderRequest {
  url: string
  method: 'GET' | 'POST'
  headers: Record<string, string>
  // Bytes for a recording, text for everything else.
  body?: string | Uint8Array<ArrayBuffer>
}

// What the stream says, step by step.
export type StreamStep =
  | { type: 'text'; text: string }
  | { type: 'toolCall'; call: ToolCallRequest }
  // The provider's record of the whole reply, before `done`.
  | { type: 'raw'; value: unknown }
  // The reply stops before its end (length limit, refusal).
  | { type: 'cut' }
  | { type: 'done' }
  | { type: 'error'; error: AssistantError }
  | { type: 'skip' }

// Reads one reply's events in order; it keeps what it needs between them.
export type StreamReader = (event: SseEvent) => StreamStep[]

export interface Provider {
  chat(
    config: ProviderConfig,
    system: string,
    turns: readonly Turn[],
    tools?: readonly ToolSpec[],
  ): ProviderRequest
  reader(): StreamReader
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

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

function ids(body: unknown): string[] {
  const data = record(body)['data'] ?? record(body)['models']
  if (!Array.isArray(data)) return []
  return data
    .map((item) => record(item)['id'] ?? record(item)['name'])
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.replace(/^models\//, ''))
}

const skip: StreamStep[] = [{ type: 'skip' }]

function parseArguments(raw: string): unknown {
  const value = parse(raw || '{}')
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
}

// Anthropic

function anthropicMessage(turn: Turn): Record<string, unknown> {
  if (turn.role === 'user') return { role: 'user', content: turn.text }
  if (turn.role === 'tool') {
    return {
      role: 'user',
      content: turn.results.map((result) => ({
        type: 'tool_result',
        tool_use_id: result.id,
        content: result.content,
        ...(result.isError ? { is_error: true } : {}),
      })),
    }
  }
  if (Array.isArray(turn.raw)) return { role: 'assistant', content: turn.raw }
  return { role: 'assistant', content: turn.text }
}

export const anthropic: Provider = {
  chat(config, system, turns, tools = []) {
    return {
      url: `${config.baseUrl}/messages`,
      method: 'POST',
      headers: { ...json, 'x-api-key': config.apiKey, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxOutputTokens,
        system,
        messages: turns.map(anthropicMessage),
        ...(tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                input_schema: tool.parameters,
              })),
            }
          : {}),
        stream: true,
        ...(config.effort ? { output_config: { effort: config.effort } } : {}),
      }),
    }
  },
  reader() {
    // The reply's content blocks, by index, as they will be replayed.
    const blocks: Record<string, unknown>[] = []
    const inputs: string[] = []
    return ({ data }) => {
      const value = record(parse(data))
      const at = typeof value['index'] === 'number' ? value['index'] : -1
      switch (value['type']) {
        case 'content_block_start': {
          const block = { ...record(value['content_block']) }
          if (block['type'] === 'tool_use') inputs[at] = ''
          if (block['type'] === 'text') block['text'] = text(block['text'])
          if (block['type'] === 'thinking') block['thinking'] = text(block['thinking'])
          blocks[at] = block
          return skip
        }
        case 'content_block_delta': {
          const delta = record(value['delta'])
          const block = blocks[at]
          switch (delta['type']) {
            case 'text_delta':
              if (block) block['text'] = text(block['text']) + text(delta['text'])
              return delta['text'] ? [{ type: 'text', text: text(delta['text']) }] : skip
            case 'input_json_delta':
              inputs[at] = (inputs[at] ?? '') + text(delta['partial_json'])
              return skip
            case 'thinking_delta':
              if (block) block['thinking'] = text(block['thinking']) + text(delta['thinking'])
              return skip
            case 'signature_delta':
              if (block) block['signature'] = text(block['signature']) + text(delta['signature'])
              return skip
            default:
              return skip
          }
        }
        case 'content_block_stop': {
          const block = blocks[at]
          if (block?.['type'] !== 'tool_use') return skip
          const args = inputs[at] || '{}'
          block['input'] = parseArguments(args)
          return [
            {
              type: 'toolCall',
              call: { id: text(block['id']), name: text(block['name']), arguments: args },
            },
          ]
        }
        case 'message_delta': {
          const reason = record(value['delta'])['stop_reason']
          return reason === 'max_tokens' || reason === 'refusal' ? [{ type: 'cut' }] : skip
        }
        case 'message_stop': {
          // Empty text blocks are refused when sent back.
          const raw = blocks.filter(
            (block) => block && !(block['type'] === 'text' && !text(block['text'])),
          )
          return [{ type: 'raw', value: raw }, { type: 'done' }]
        }
        case 'error':
          return [{ type: 'error', error: errorFrom(value) }]
        default:
          return skip
      }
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

// OpenAI

const bearer = (config: ProviderConfig) => ({ authorization: `Bearer ${config.apiKey}` })

function openaiInput(turn: Turn): unknown[] {
  if (turn.role === 'user') return [{ role: 'user', content: turn.text }]
  if (turn.role === 'tool') {
    return turn.results.map((result) => ({
      type: 'function_call_output',
      call_id: result.id,
      output: result.content,
    }))
  }
  if (Array.isArray(turn.raw)) return turn.raw as unknown[]
  return [{ role: 'assistant', content: turn.text }]
}

export const openai: Provider = {
  chat(config, system, turns, tools = []) {
    return {
      url: `${config.baseUrl}/responses`,
      method: 'POST',
      headers: { ...json, ...bearer(config) },
      body: JSON.stringify({
        model: config.model,
        instructions: system,
        input: turns.flatMap(openaiInput),
        max_output_tokens: maxOutputTokens,
        // Conversations stay on this computer, not on OpenAI's side.
        store: false,
        ...(config.effort ? { reasoning: { effort: config.effort } } : {}),
        ...(tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                type: 'function',
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              })),
              // Without storage, reasoning goes back encrypted with the tool results.
              include: ['reasoning.encrypted_content'],
            }
          : {}),
        stream: true,
      }),
    }
  },
  reader() {
    const items: unknown[] = []
    return ({ data }) => {
      const value = record(parse(data))
      switch (value['type']) {
        case 'response.output_text.delta':
          return value['delta'] ? [{ type: 'text', text: text(value['delta']) }] : skip
        case 'response.output_item.done': {
          const item = record(value['item'])
          items.push(item)
          if (item['type'] !== 'function_call') return skip
          return [
            {
              type: 'toolCall',
              call: {
                id: text(item['call_id']),
                name: text(item['name']),
                arguments: text(item['arguments']) || '{}',
              },
            },
          ]
        }
        case 'response.completed':
          return [{ type: 'raw', value: items }, { type: 'done' }]
        case 'response.incomplete':
          return [{ type: 'cut' }, { type: 'raw', value: items }, { type: 'done' }]
        case 'response.failed':
          return [{ type: 'error', error: errorFrom(record(value['response'])) }]
        case 'error':
          return [{ type: 'error', error: errorFrom({ error: value }) }]
        default:
          return skip
      }
    }
  },
  models(config) {
    return { url: `${config.baseUrl}/models`, method: 'GET', headers: bearer(config) }
  },
  modelIds: ids,
}

// OpenAI-compatible

// Some servers send content as a list of parts instead of a string.
function deltaText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((part) => text(record(part)['text'])).join('')
}

function compatibleMessages(turn: Turn): unknown[] {
  if (turn.role === 'user') return [{ role: 'user', content: turn.text }]
  if (turn.role === 'tool') {
    return turn.results.map((result) => ({
      role: 'tool',
      tool_call_id: result.id,
      name: result.name,
      content: result.content,
    }))
  }
  if (Array.isArray(turn.raw) && turn.raw.length > 0) {
    return [{ role: 'assistant', content: turn.text || null, tool_calls: turn.raw }]
  }
  return [{ role: 'assistant', content: turn.text }]
}

export const openaiCompatible: Provider = {
  chat(config, system, turns, tools = []) {
    return {
      url: `${config.baseUrl}/chat/completions`,
      method: 'POST',
      headers: { ...json, ...bearer(config) },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'system', content: system }, ...turns.flatMap(compatibleMessages)],
        ...(tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
            }
          : {}),
        max_tokens: maxOutputTokens,
        ...(config.effort ? { reasoning_effort: config.effort } : {}),
        stream: true,
      }),
    }
  },
  reader() {
    // Tool calls arrive in pieces, by index. Every field is kept (Gemini adds
    // a signature that must come back), the arguments are joined.
    const calls: Record<string, unknown>[] = []
    let ended = false
    const finish = (): StreamStep[] => {
      if (ended) return []
      ended = true
      const steps: StreamStep[] = calls.filter(Boolean).map((call) => {
        const fn = record(call['function'])
        return {
          type: 'toolCall',
          call: {
            id: text(call['id']),
            name: text(fn['name']),
            arguments: text(fn['arguments']) || '{}',
          },
        }
      })
      return [...steps, { type: 'raw', value: calls.filter(Boolean) }]
    }
    return ({ data }) => {
      if (data.trim() === '[DONE]') return [...finish(), { type: 'done' }]
      const value = parse(data)
      if (value === undefined) return skip
      if (record(value)['error'] !== undefined) return [{ type: 'error', error: errorFrom(value) }]
      const choices = record(value)['choices']
      const choice = record(Array.isArray(choices) ? choices[0] : undefined)
      const delta = record(choice['delta'])
      const steps: StreamStep[] = []
      const words = deltaText(delta['content'])
      if (words) steps.push({ type: 'text', text: words })
      const pieces = delta['tool_calls']
      if (Array.isArray(pieces)) {
        pieces.forEach((raw, position) => {
          const piece = record(raw)
          const at = typeof piece['index'] === 'number' ? piece['index'] : position
          const call = (calls[at] ??= { type: 'function', function: { name: '', arguments: '' } })
          const fn = record(call['function'])
          const pieceFn = record(piece['function'])
          for (const [key, field] of Object.entries(piece)) {
            if (key !== 'function' && key !== 'index' && field !== undefined && field !== null) {
              call[key] = field
            }
          }
          call['function'] = {
            ...fn,
            ...pieceFn,
            name: text(fn['name']) || text(pieceFn['name']),
            arguments: text(fn['arguments']) + text(pieceFn['arguments']),
          }
        })
      }
      const reason = choice['finish_reason']
      if (reason === 'length' || reason === 'content_filter') steps.push({ type: 'cut' })
      if (typeof reason === 'string') steps.push(...finish())
      return steps.length > 0 ? steps : skip
    }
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
