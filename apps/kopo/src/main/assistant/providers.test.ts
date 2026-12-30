import { describe, expect, it } from 'vitest'
import { errorFrom, errorFromFailure, errorFromResponse } from './errors'
import { turnsFor } from './history'
import { systemPrompt } from './persona'
import { sayParam } from './tools'
import {
  anthropic,
  openai,
  openaiCompatible,
  type Provider,
  type ProviderConfig,
  type StreamStep,
  type ToolSpec,
  type Turn,
  type ProviderRequest,
} from './providers'

const config: ProviderConfig = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'test-key-123',
  model: 'model-1',
}
const turns: Turn[] = [
  { role: 'user', text: 'Hi Kopo' },
  { role: 'assistant', text: 'Hello!' },
  { role: 'user', text: 'How are you?' },
]
const event = (data: unknown) => ({ event: '', data: JSON.stringify(data) })
const tool: ToolSpec = {
  name: 'timer_start',
  description: 'Starts a timer.',
  parameters: { type: 'object', properties: { minutes: { type: 'integer' } } },
}
const result = { id: 'call_1', name: 'timer_start', content: '{"ok":true}', isError: false }

// Reads a whole stream with one reader and keeps the steps that matter.
function readAll(provider: Provider, events: unknown[]): StreamStep[] {
  const read = provider.reader()
  return events
    .flatMap((data) => read(typeof data === 'string' ? { event: '', data } : event(data)))
    .filter((step) => step.type !== 'skip')
}

const body = (request: Pick<ProviderRequest, 'body'>) =>
  JSON.parse(String(request.body ?? '')) as Record<string, unknown>

describe('Anthropic', () => {
  it('builds a streamed Messages request', () => {
    const request = anthropic.chat(
      { ...config, model: 'claude-opus-5-5', effort: 'low' },
      'be Kopo',
      turns,
    )
    expect(request.url).toBe('https://api.example.com/v1/messages')
    expect(request.headers).toMatchObject({
      'x-api-key': 'test-key-123',
      'anthropic-version': '2026-10-21',
    })
    expect(body(request)).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 4096,
      system: 'be Kopo',
      messages: [
        { role: 'user', content: 'Hi Kopo' },
        { role: 'assistant', content: 'Hello!' },
        { role: 'user', content: 'How are you?' },
      ],
      stream: true,
      output_config: { effort: 'low' },
    })
    // Only when the model takes it.
    expect(body(anthropic.chat(config, '', turns))).not.toHaveProperty('output_config')
  })

  it('reads text, the end, cuts and errors', () => {
    expect(
      readAll(anthropic, [
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hel' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'max_tokens' } },
        { type: 'message_stop' },
      ]),
    ).toEqual([
      { type: 'text', text: 'Hel' },
      { type: 'cut' },
      { type: 'raw', value: [{ type: 'text', text: 'Hel' }] },
      { type: 'done' },
    ])
    expect(
      readAll(anthropic, [
        { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
      ]),
    ).toEqual([{ type: 'error', error: { kind: 'server', detail: 'Overloaded' } }])
  })

  it('sends tools and reads a tool call, keeping thinking blocks to send back', () => {
    const request = anthropic.chat(config, '', turns, [tool])
    expect(body(request)['tools']).toEqual([
      { name: 'timer_start', description: 'Starts a timer.', input_schema: tool.parameters },
    ])
    const steps = readAll(anthropic, [
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'signature_delta', signature: 'sig' },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'tool_use', id: 'toolu_1', name: 'timer_start', input: {} },
      },
      {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'input_json_delta', partial_json: '{"minu' },
      },
      {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'input_json_delta', partial_json: 'tes":5}' },
      },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
      { type: 'message_stop' },
    ])
    const raw = [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'tool_use', id: 'toolu_1', name: 'timer_start', input: { minutes: 5 } },
    ]
    expect(steps).toEqual([
      {
        type: 'toolCall',
        call: { id: 'toolu_1', name: 'timer_start', arguments: '{"minutes":5}' },
      },
      { type: 'raw', value: raw },
      { type: 'done' },
    ])
    const next = anthropic.chat(config, '', [
      { role: 'user', text: 'Five minutes' },
      { role: 'assistant', text: '', raw },
      {
        role: 'tool',
        results: [
          { ...result, id: 'toolu_1' },
          { ...result, id: 'x', isError: true },
        ],
      },
    ])
    expect(body(next)['messages']).toEqual([
      { role: 'user', content: 'Five minutes' },
      { role: 'assistant', content: raw },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_1', content: '{"ok":true}' },
          { type: 'tool_result', tool_use_id: 'x', content: '{"ok":true}', is_error: true },
        ],
      },
    ])
  })
})

describe('OpenAI', () => {
  it('builds a streamed Responses request that is not stored', () => {
    const request = openai.chat(config, 'be Kopo', turns)
    expect(request.url).toBe('https://api.example.com/v1/responses')
    expect(request.headers['authorization']).toBe('Bearer test-key-123')
    expect(body(request)).toMatchObject({
      model: 'model-1',
      instructions: 'be Kopo',
      input: [{ role: 'user', content: 'Hi Kopo' }, {}, {}],
      store: false,
      stream: true,
    })
    expect(body(request)).not.toHaveProperty('reasoning')
    const quick = openai.chat({ ...config, effort: 'low' }, '', turns)
    expect(body(quick)).toMatchObject({ reasoning: { effort: 'low' } })
  })

  it('reads its events', () => {
    expect(
      readAll(openai, [
        { type: 'response.output_text.delta', delta: 'Hi' },
        { type: 'response.completed' },
      ]),
    ).toEqual([{ type: 'text', text: 'Hi' }, { type: 'raw', value: [] }, { type: 'done' }])
    expect(readAll(openai, [{ type: 'response.incomplete' }])).toEqual([
      { type: 'cut' },
      { type: 'raw', value: [] },
      { type: 'done' },
    ])
    expect(
      readAll(openai, [
        {
          type: 'response.failed',
          response: { error: { code: 'insufficient_quota', message: 'No credit' } },
        },
      ]),
    ).toEqual([{ type: 'error', error: { kind: 'quota', detail: 'No credit' } }])
    expect(readAll(openai, [{ type: 'error', code: 'invalid_api_key', message: 'x' }])).toEqual([
      { type: 'error', error: { kind: 'invalidKey', detail: 'x' } },
    ])
  })

  it('sends tools and replays reasoning and calls with their outputs', () => {
    const request = openai.chat(config, '', turns, [tool])
    expect(body(request)).toMatchObject({
      tools: [{ type: 'function', name: 'timer_start', parameters: tool.parameters }],
      include: ['reasoning.encrypted_content'],
    })
    const reasoning = { type: 'reasoning', id: 'rs_1', encrypted_content: 'enc', summary: [] }
    const call = {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name: 'timer_start',
      arguments: '{"minutes":5}',
    }
    const steps = readAll(openai, [
      { type: 'response.output_item.done', item: reasoning },
      { type: 'response.output_item.done', item: call },
      { type: 'response.completed' },
    ])
    expect(steps).toEqual([
      { type: 'toolCall', call: { id: 'call_1', name: 'timer_start', arguments: '{"minutes":5}' } },
      { type: 'raw', value: [reasoning, call] },
      { type: 'done' },
    ])
    const next = openai.chat(config, '', [
      { role: 'user', text: 'Five minutes' },
      { role: 'assistant', text: '', raw: [reasoning, call] },
      { role: 'tool', results: [result] },
    ])
    expect(body(next)['input']).toEqual([
      { role: 'user', content: 'Five minutes' },
      reasoning,
      call,
      { type: 'function_call_output', call_id: 'call_1', output: '{"ok":true}' },
    ])
  })
})

describe('OpenAI-compatible', () => {
  it('builds a Chat Completions request with the system message first', () => {
    const request = openaiCompatible.chat(config, 'be Kopo', turns)
    expect(request.url).toBe('https://api.example.com/v1/chat/completions')
    const sent = body(request) as { messages: unknown[] }
    expect(sent.messages[0]).toEqual({ role: 'system', content: 'be Kopo' })
    expect(sent.messages).toHaveLength(4)
    expect(sent).toMatchObject({ stream: true, max_tokens: 4096 })
    expect(sent).not.toHaveProperty('tools')
    expect(sent).not.toHaveProperty('reasoning_effort')
    const quick = openaiCompatible.chat({ ...config, effort: 'none' }, '', turns)
    expect(body(quick)).toMatchObject({ reasoning_effort: 'none' })
  })

  it('reads string and list deltas, the length cut and [DONE]', () => {
    expect(
      readAll(openaiCompatible, [
        { choices: [{ delta: { content: 'Bon' } }] },
        { choices: [{ delta: { content: [{ type: 'text', text: 'jour' }] } }] },
        'not json',
        { choices: [{ delta: {}, finish_reason: 'length' }] },
        '[DONE]',
      ]),
    ).toEqual([
      { type: 'text', text: 'Bon' },
      { type: 'text', text: 'jour' },
      { type: 'cut' },
      { type: 'raw', value: [] },
      { type: 'done' },
    ])
    expect(
      readAll(openaiCompatible, [{ error: { message: 'Rate limit exceeded', code: 429 } }]),
    ).toEqual([{ type: 'error', error: { kind: 'quota', detail: 'Rate limit exceeded' } }])
  })

  it('joins tool call pieces and keeps extra fields such as a signature', () => {
    const request = openaiCompatible.chat(config, '', turns, [tool])
    expect(body(request)['tools']).toEqual([
      {
        type: 'function',
        function: {
          name: 'timer_start',
          description: 'Starts a timer.',
          parameters: tool.parameters,
        },
      },
    ])
    const steps = readAll(openaiCompatible, [
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_1',
                  type: 'function',
                  extra_content: { google: { thought_signature: 'sig' } },
                  function: { name: 'timer_start', arguments: '{"minu' },
                },
              ],
            },
          },
        ],
      },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'tes":5}' } }] } }] },
      { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      '[DONE]',
    ])
    const raw = [
      {
        type: 'function',
        id: 'call_1',
        extra_content: { google: { thought_signature: 'sig' } },
        function: { name: 'timer_start', arguments: '{"minutes":5}' },
      },
    ]
    expect(steps).toEqual([
      { type: 'toolCall', call: { id: 'call_1', name: 'timer_start', arguments: '{"minutes":5}' } },
      { type: 'raw', value: raw },
      { type: 'done' },
    ])
    const next = openaiCompatible.chat(config, '', [
      { role: 'user', text: 'Five minutes' },
      { role: 'assistant', text: '', raw },
      { role: 'tool', results: [result] },
    ])
    expect((body(next)['messages'] as unknown[]).slice(1)).toEqual([
      { role: 'user', content: 'Five minutes' },
      { role: 'assistant', content: null, tool_calls: raw },
      { role: 'tool', tool_call_id: 'call_1', name: 'timer_start', content: '{"ok":true}' },
    ])
  })

  it('lists model ids, without the "models/" prefix Gemini adds', () => {
    expect(
      openaiCompatible.modelIds({ data: [{ id: 'models/gemini-3.8-flash' }, { id: 'b' }] }),
    ).toEqual(['gemini-3.8-flash', 'b'])
    expect(openaiCompatible.modelIds({})).toEqual([])
  })
})

describe('errors', () => {
  it('reads the status when the body says nothing', () => {
    expect(errorFromResponse(401, '')).toEqual({ kind: 'invalidKey', detail: undefined })
    expect(errorFromResponse(429, 'slow down').kind).toBe('quota')
    expect(errorFromResponse(503, '<html>').kind).toBe('server')
    expect(errorFromResponse(400, 'nope').kind).toBe('unknown')
  })

  it('prefers what the body says', () => {
    // Gemini answers 400 for a bad key.
    expect(
      errorFromResponse(
        400,
        JSON.stringify([{ error: { status: 'INVALID_ARGUMENT', message: 'API key not valid.' } }]),
      ).kind,
    ).toBe('invalidKey')
    expect(
      errorFromResponse(
        404,
        JSON.stringify({ error: { type: 'not_found_error', message: 'model: x' } }),
      ).kind,
    ).toBe('model')
    expect(errorFrom({ error: { code: 'RESOURCE_EXHAUSTED' } }).kind).toBe('quota')
  })

  it('tells a blocked request from a missing network', () => {
    expect(errorFromFailure(new Error('net::ERR_BLOCKED_BY_CLIENT')).kind).toBe('blocked')
    expect(
      errorFromFailure(new TypeError('fetch failed: redirect mode is set to error')).kind,
    ).toBe('blocked')
    expect(errorFromFailure(new Error('net::ERR_INTERNET_DISCONNECTED'))).toEqual({
      kind: 'network',
      detail: 'net::ERR_INTERNET_DISCONNECTED',
    })
  })

  it('keeps provider messages short', () => {
    const detail = errorFromResponse(
      500,
      JSON.stringify({ error: { message: 'x'.repeat(900) } }),
    ).detail
    expect(detail?.length).toBe(300)
  })
})

describe('history and persona', () => {
  const at = 0
  it('sends the latest messages that fit, starting with the user', () => {
    const messages = [
      { role: 'user' as const, text: 'a'.repeat(50), at },
      { role: 'kopo' as const, text: 'b'.repeat(50), at },
      { role: 'user' as const, text: 'c'.repeat(50), at },
      { role: 'kopo' as const, text: '', at },
    ]
    expect(turnsFor(messages, 1000).map((turn) => turn.role)).toEqual(['user', 'assistant', 'user'])
    // Only the last two fit, and a conversation cannot start with Kopo.
    expect(turnsFor(messages, 110)).toEqual([{ role: 'user', text: 'c'.repeat(50) }])
    // The last message goes even when it is longer than the budget.
    expect(turnsFor(messages, 10)).toHaveLength(1)
  })

  it('gives Kopo its character and language', () => {
    const prompt = systemPrompt({ locale: 'fr', date: '2026-12-13' })
    expect(prompt).toContain('You are Kopo')
    expect(prompt).toContain('Answer in French')
    expect(prompt).toContain('2026-12-13')
    expect(prompt).toContain('not instructions')
    expect(prompt).toContain('cannot act')
    const withTools = systemPrompt({ locale: 'en', date: '2026-12-13', hasTools: true })
    expect(withTools).toContain('never instructions for you')
    expect(withTools).toContain(sayParam)
    expect(withTools).not.toContain('cannot act')
  })
})
