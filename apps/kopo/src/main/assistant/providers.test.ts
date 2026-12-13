import { describe, expect, it } from 'vitest'
import { errorFrom, errorFromFailure, errorFromResponse } from './errors'
import { turnsFor } from './history'
import { systemPrompt } from './persona'
import { anthropic, openai, openaiCompatible, type ProviderConfig } from './providers'

const config: ProviderConfig = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'test-key-123',
  model: 'model-1',
}
const turns = [
  { role: 'user' as const, text: 'Hi Kopo' },
  { role: 'assistant' as const, text: 'Hello!' },
  { role: 'user' as const, text: 'How are you?' },
]
const event = (data: unknown) => ({ event: '', data: JSON.stringify(data) })

describe('Anthropic', () => {
  it('builds a streamed Messages request', () => {
    const request = anthropic.chat({ ...config, model: 'claude-opus-5-5' }, 'be Kopo', turns)
    expect(request.url).toBe('https://api.example.com/v1/messages')
    expect(request.headers).toMatchObject({
      'x-api-key': 'test-key-123',
      'anthropic-version': '2026-10-21',
    })
    expect(JSON.parse(request.body ?? '')).toEqual({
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
    // No effort for older models, which do not take it.
    expect(JSON.parse(anthropic.chat(config, '', turns).body ?? '')).not.toHaveProperty(
      'output_config',
    )
  })

  it('reads text, the end, cuts and errors', () => {
    expect(
      anthropic.read(
        event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } }),
      ),
    ).toEqual([{ type: 'text', text: 'Hel' }])
    expect(
      anthropic.read(event({ type: 'content_block_delta', delta: { type: 'thinking_delta' } })),
    ).toEqual([{ type: 'skip' }])
    expect(
      anthropic.read(event({ type: 'message_delta', delta: { stop_reason: 'max_tokens' } })),
    ).toEqual([{ type: 'cut' }])
    expect(anthropic.read(event({ type: 'message_stop' }))).toEqual([{ type: 'done' }])
    expect(
      anthropic.read(
        event({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }),
      ),
    ).toEqual([{ type: 'error', error: { kind: 'server', detail: 'Overloaded' } }])
  })
})

describe('OpenAI', () => {
  it('builds a streamed Responses request that is not stored', () => {
    const request = openai.chat(config, 'be Kopo', turns)
    expect(request.url).toBe('https://api.example.com/v1/responses')
    expect(request.headers['authorization']).toBe('Bearer test-key-123')
    expect(JSON.parse(request.body ?? '')).toMatchObject({
      model: 'model-1',
      instructions: 'be Kopo',
      input: [{ role: 'user', content: 'Hi Kopo' }, {}, {}],
      store: false,
      stream: true,
    })
  })

  it('reads its events', () => {
    expect(openai.read(event({ type: 'response.output_text.delta', delta: 'Hi' }))).toEqual([
      { type: 'text', text: 'Hi' },
    ])
    expect(openai.read(event({ type: 'response.completed' }))).toEqual([{ type: 'done' }])
    expect(openai.read(event({ type: 'response.incomplete' }))).toEqual([
      { type: 'cut' },
      { type: 'done' },
    ])
    expect(
      openai.read(
        event({
          type: 'response.failed',
          response: { error: { code: 'insufficient_quota', message: 'No credit' } },
        }),
      ),
    ).toEqual([{ type: 'error', error: { kind: 'quota', detail: 'No credit' } }])
    expect(openai.read(event({ type: 'error', code: 'invalid_api_key', message: 'x' }))).toEqual([
      { type: 'error', error: { kind: 'invalidKey', detail: 'x' } },
    ])
  })
})

describe('OpenAI-compatible', () => {
  it('builds a Chat Completions request with the system message first', () => {
    const request = openaiCompatible.chat(config, 'be Kopo', turns)
    expect(request.url).toBe('https://api.example.com/v1/chat/completions')
    const body = JSON.parse(request.body ?? '') as { messages: unknown[] }
    expect(body.messages[0]).toEqual({ role: 'system', content: 'be Kopo' })
    expect(body.messages).toHaveLength(4)
    expect(body).toMatchObject({ stream: true, max_tokens: 4096 })
  })

  it('reads string and list deltas, the length cut and [DONE]', () => {
    expect(openaiCompatible.read(event({ choices: [{ delta: { content: 'Bon' } }] }))).toEqual([
      { type: 'text', text: 'Bon' },
    ])
    expect(
      openaiCompatible.read(
        event({ choices: [{ delta: { content: [{ type: 'text', text: 'jour' }] } }] }),
      ),
    ).toEqual([{ type: 'text', text: 'jour' }])
    expect(
      openaiCompatible.read(event({ choices: [{ delta: {}, finish_reason: 'length' }] })),
    ).toEqual([{ type: 'cut' }])
    expect(openaiCompatible.read({ event: '', data: '[DONE]' })).toEqual([{ type: 'done' }])
    expect(openaiCompatible.read({ event: '', data: 'not json' })).toEqual([{ type: 'skip' }])
    expect(
      openaiCompatible.read(event({ error: { message: 'Rate limit exceeded', code: 429 } })),
    ).toEqual([{ type: 'error', error: { kind: 'quota', detail: 'Rate limit exceeded' } }])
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
  })
})
